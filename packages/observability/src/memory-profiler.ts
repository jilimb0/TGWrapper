import type { Logger, MetricsCollector } from './types.js';

export interface MemorySample {
  timestamp: number;
  rssBytes: number;
  heapUsedBytes: number;
  heapTotalBytes: number;
  externalBytes: number;
  arrayBuffersBytes: number;
}

export interface MemoryLeakReport {
  detectedAt: number;
  consecutiveGrowthSamples: number;
  totalGrowthBytes: number;
  firstSample: MemorySample;
  latestSample: MemorySample;
  snapshotPath?: string | null;
}

export interface MemoryProfilerOptions {
  /** Sample memory every N updates via `recordUpdate()`. Default: 100. */
  sampleEveryUpdates?: number;
  /** Optional background interval (ms) for periodic sampling. */
  intervalMs?: number;
  /** Sliding window length of retained samples. Default: 12. */
  windowSize?: number;
  /** Number of consecutive growing steps required to trigger leak detection. Default: 5. */
  consecutiveGrowthSamples?: number;
  /** Minimum total heap growth across consecutive steps (bytes). Default: 16 MiB. */
  leakThresholdBytes?: number;
  /** Minimum per-step heap growth to count as a growth step (bytes). Default: 1 MiB. */
  minStepGrowthBytes?: number;
  /** Directory to write `.heapsnapshot` files when a leak is detected. */
  heapSnapshotDir?: string;
  metrics?: MetricsCollector;
  logger?: Logger;
  onLeakDetected?: (report: MemoryLeakReport) => void | Promise<void>;
  sampleFn?: () => MemorySample;
  captureSnapshotFn?: (outputDir?: string) => Promise<string | null>;
}

export interface MemoryProfiler {
  sample: () => Promise<MemorySample | null>;
  recordUpdate: () => Promise<void>;
  start: () => void;
  stop: () => void;
  getSamples: () => readonly MemorySample[];
  captureHeapSnapshot: (outputDir?: string) => Promise<string | null>;
}

const DEFAULT_SAMPLE_EVERY_UPDATES = 100;
const DEFAULT_WINDOW_SIZE = 12;
const DEFAULT_CONSECUTIVE_GROWTH_SAMPLES = 5;
const DEFAULT_LEAK_THRESHOLD_BYTES = 16 * 1024 * 1024;
const DEFAULT_MIN_STEP_GROWTH_BYTES = 1024 * 1024;

function defaultSampleMemory(): MemorySample | null {
  if (typeof process === 'undefined' || typeof process.memoryUsage !== 'function') {
    return null;
  }
  const usage = process.memoryUsage();
  return {
    timestamp: Date.now(),
    rssBytes: usage.rss,
    heapUsedBytes: usage.heapUsed,
    heapTotalBytes: usage.heapTotal,
    externalBytes: usage.external,
    arrayBuffersBytes: usage.arrayBuffers ?? 0,
  };
}

export async function captureHeapSnapshot(outputDir?: string): Promise<string | null> {
  if (typeof process === 'undefined' || !process.versions?.node) {
    return null;
  }
  try {
    const v8 = await import('node:v8');
    if (typeof v8.writeHeapSnapshot !== 'function') {
      return null;
    }
    if (outputDir) {
      const { mkdir } = await import('node:fs/promises');
      const { join } = await import('node:path');
      await mkdir(outputDir, { recursive: true });
      const filePath = join(outputDir, `heap-${Date.now()}-${process.pid}.heapsnapshot`);
      return v8.writeHeapSnapshot(filePath);
    }
    return v8.writeHeapSnapshot();
  } catch {
    return null;
  }
}

export function createMemoryProfiler(options: MemoryProfilerOptions = {}): MemoryProfiler {
  const sampleEveryUpdates = Math.max(
    1,
    options.sampleEveryUpdates ?? DEFAULT_SAMPLE_EVERY_UPDATES,
  );
  const windowSize = Math.max(2, options.windowSize ?? DEFAULT_WINDOW_SIZE);
  const consecutiveRequired = Math.max(
    2,
    options.consecutiveGrowthSamples ?? DEFAULT_CONSECUTIVE_GROWTH_SAMPLES,
  );
  const leakThresholdBytes = options.leakThresholdBytes ?? DEFAULT_LEAK_THRESHOLD_BYTES;
  const minStepGrowthBytes = options.minStepGrowthBytes ?? DEFAULT_MIN_STEP_GROWTH_BYTES;

  const samples: MemorySample[] = [];
  let updateCounter = 0;
  let growthStreak = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let leakAlerted = false;

  const takeSnapshot = options.captureSnapshotFn ?? captureHeapSnapshot;

  async function sample(): Promise<MemorySample | null> {
    const current = options.sampleFn ? options.sampleFn() : defaultSampleMemory();
    if (!current) {
      return null;
    }

    const previous = samples[samples.length - 1];
    samples.push(current);
    while (samples.length > windowSize) {
      samples.shift();
    }

    if (options.metrics) {
      options.metrics.increment('memory_samples_total', 1);
      options.metrics.observe('memory_heap_used_bytes', current.heapUsedBytes);
      options.metrics.observe('memory_rss_bytes', current.rssBytes);
    }

    if (previous) {
      const delta = current.heapUsedBytes - previous.heapUsedBytes;
      if (delta >= minStepGrowthBytes) {
        growthStreak += 1;
      } else {
        growthStreak = 0;
        leakAlerted = false;
      }
    }

    if (!leakAlerted && growthStreak >= consecutiveRequired && samples.length >= 2) {
      const firstIndex = Math.max(0, samples.length - 1 - growthStreak);
      const firstSample = samples[firstIndex] ?? samples[0];
      if (firstSample) {
        const totalGrowthBytes = current.heapUsedBytes - firstSample.heapUsedBytes;
        if (totalGrowthBytes >= leakThresholdBytes) {
          leakAlerted = true;
          options.metrics?.increment('memory_leak_detected_total', 1);
          options.logger?.log({
            timestamp: new Date(current.timestamp).toISOString(),
            level: 'warn',
            event: 'memory_leak_suspected',
            data: {
              consecutiveGrowthSamples: growthStreak,
              totalGrowthBytes,
              heapUsedBytes: current.heapUsedBytes,
            },
          });
          const snapshotPath = options.heapSnapshotDir
            ? await takeSnapshot(options.heapSnapshotDir)
            : undefined;
          const report: MemoryLeakReport = {
            detectedAt: current.timestamp,
            consecutiveGrowthSamples: growthStreak,
            totalGrowthBytes,
            firstSample,
            latestSample: current,
            ...(snapshotPath !== undefined ? { snapshotPath } : {}),
          };
          await options.onLeakDetected?.(report);
        }
      }
    }

    return current;
  }

  async function recordUpdate(): Promise<void> {
    updateCounter += 1;
    if (updateCounter % sampleEveryUpdates === 0) {
      await sample();
    }
  }

  function start(): void {
    if (timer || !options.intervalMs || options.intervalMs <= 0) {
      return;
    }
    timer = setInterval(() => {
      void sample();
    }, options.intervalMs);
    if (typeof (timer as { unref?: () => void }).unref === 'function') {
      (timer as { unref: () => void }).unref();
    }
  }

  function stop(): void {
    if (timer) {
      clearInterval(timer);
      timer = undefined;
    }
  }

  return {
    sample,
    recordUpdate,
    start,
    stop,
    getSamples: () => [...samples],
    captureHeapSnapshot: takeSnapshot,
  };
}

export interface MemoryProfilingHooks {
  profiler: MemoryProfiler;
  onUpdate: (update: unknown) => void;
  onError: (error: unknown) => void;
  stop: () => void;
}

export function createMemoryProfilingHooks(
  options: MemoryProfilerOptions = {},
): MemoryProfilingHooks {
  const profiler = createMemoryProfiler(options);
  profiler.start();

  return {
    profiler,
    onUpdate: () => {
      void profiler.recordUpdate();
    },
    onError: () => {
      void profiler.sample();
    },
    stop: () => {
      profiler.stop();
    },
  };
}
