import { describe, expect, it, vi } from 'vitest';
import { createMemoryProfiler, createMemoryProfilingHooks } from './memory-profiler.js';
import type { MemoryLeakReport, MemorySample } from './memory-profiler.js';
import { InMemoryMetrics } from './metrics.js';

function makeSample(heapUsedBytes: number, timestamp = Date.now()): MemorySample {
  return {
    timestamp,
    rssBytes: heapUsedBytes + 20_000_000,
    heapUsedBytes,
    heapTotalBytes: heapUsedBytes + 10_000_000,
    externalBytes: 1_000_000,
    arrayBuffersBytes: 500_000,
  };
}

describe('memory-profiler', () => {
  it('samples memory every N updates and records metrics', async () => {
    const metrics = new InMemoryMetrics();
    const heap = 50_000_000;
    const profiler = createMemoryProfiler({
      sampleEveryUpdates: 3,
      metrics,
      sampleFn: () => makeSample(heap),
    });

    await profiler.recordUpdate();
    await profiler.recordUpdate();
    expect(profiler.getSamples()).toHaveLength(0);

    await profiler.recordUpdate();
    expect(profiler.getSamples()).toHaveLength(1);

    const snapshot = metrics.snapshot();
    expect(snapshot.counters.memory_samples_total).toBe(1);
    expect(snapshot.histograms.memory_heap_used_bytes?.max).toBe(50_000_000);
  });

  it('triggers onLeakDetected and captures snapshot on sustained monotonic heap growth', async () => {
    const leaks: MemoryLeakReport[] = [];
    const metrics = new InMemoryMetrics();
    const captureSnapshotFn = vi.fn(async () => '/tmp/mock-heap.heapsnapshot');
    let step = 0;

    const profiler = createMemoryProfiler({
      sampleEveryUpdates: 1,
      consecutiveGrowthSamples: 4,
      minStepGrowthBytes: 1_000_000,
      leakThresholdBytes: 4_000_000,
      heapSnapshotDir: '/tmp',
      metrics,
      captureSnapshotFn,
      sampleFn: () => {
        step += 1;
        return makeSample(10_000_000 + step * 2_000_000, 1000 + step * 100);
      },
      onLeakDetected: (report) => {
        leaks.push(report);
      },
    });

    for (let i = 0; i < 5; i += 1) {
      await profiler.sample();
    }

    expect(leaks.length).toBeGreaterThanOrEqual(1);
    expect(leaks[0]?.consecutiveGrowthSamples).toBeGreaterThanOrEqual(4);
    expect(leaks[0]?.totalGrowthBytes).toBeGreaterThanOrEqual(8_000_000);
    expect(leaks[0]?.snapshotPath).toBe('/tmp/mock-heap.heapsnapshot');
    expect(captureSnapshotFn).toHaveBeenCalledWith('/tmp');
    expect(metrics.snapshot().counters.memory_leak_detected_total).toBeGreaterThanOrEqual(1);
  });

  it('does not trigger leak detection when heap is stable or oscillating', async () => {
    const leaks: MemoryLeakReport[] = [];
    const values = [20_000_000, 22_000_000, 19_500_000, 21_500_000, 19_000_000, 21_000_000];
    let idx = 0;

    const profiler = createMemoryProfiler({
      consecutiveGrowthSamples: 4,
      minStepGrowthBytes: 1_000_000,
      leakThresholdBytes: 3_000_000,
      sampleFn: () => makeSample(values[idx++ % values.length] ?? 20_000_000),
      onLeakDetected: (report) => {
        leaks.push(report);
      },
    });

    for (let i = 0; i < values.length; i += 1) {
      await profiler.sample();
    }

    expect(leaks).toHaveLength(0);
  });

  it('provides RuntimeHooks-compatible wrapper via createMemoryProfilingHooks', async () => {
    const { profiler, onUpdate, onError, stop } = createMemoryProfilingHooks({
      sampleEveryUpdates: 2,
      sampleFn: () => makeSample(30_000_000),
    });

    onUpdate({});
    onUpdate({});
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(profiler.getSamples()).toHaveLength(1);
    onError(new Error('test'));
    stop();
  });

  it('handles edge-safe fallback when captureSnapshotFn returns null', async () => {
    const profiler = createMemoryProfiler({
      captureSnapshotFn: async () => null,
    });
    const path = await profiler.captureHeapSnapshot();
    expect(path).toBeNull();
  });
});
