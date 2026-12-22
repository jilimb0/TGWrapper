import { describe, expect, it } from 'vitest';
import { cpuProfileToFolded, renderFlamegraphHtml } from '../scripts/profile-cpu.mjs';
import {
  renderBenchmarkDashboardHtml,
  updateBenchmarkHistory,
} from '../scripts/update-benchmark-dashboard.mjs';
import { buildSyntheticUpdate, runFuzz, runReplay } from '../scripts/webhook-simulator.mjs';
import { WebhookDebugger, WebhookHandler } from '../src/index.js';

const externalResourceUrlPattern =
  /(?:\bsrc\s*=\s*["']?\s*|<link\b(?=[^>]*\brel=["'](?:stylesheet|preload|modulepreload|preconnect|dns-prefetch)["'])(?=[^>]*\bhref=["']?\s*)[^>]*?\bhref\s*=\s*["']?\s*|\burl\(\s*["']?\s*|@import\s+(?:url\(\s*)?["']?\s*)(?:[a-z][a-z\d+.-]*:)?\/\//i;

describe('flamegraph profiling tooling', () => {
  it('converts a V8 .cpuprofile into folded stacks and self-contained HTML', () => {
    const sampleProfile = {
      nodes: [
        { id: 1, callFrame: { functionName: '(root)', url: '', lineNumber: 0 }, children: [2] },
        {
          id: 2,
          callFrame: { functionName: 'handleUpdate', url: 'bot-kernel.js', lineNumber: 42 },
          children: [3],
        },
        {
          id: 3,
          callFrame: { functionName: 'matchRoute', url: 'tree-router.js', lineNumber: 18 },
          children: [],
        },
      ],
      samples: [3, 3, 2],
    };

    const folded = cpuProfileToFolded(sampleProfile);
    expect(folded).toContain('handleUpdate (bot-kernel.js:43);matchRoute (tree-router.js:19) 2');
    expect(folded).toContain('handleUpdate (bot-kernel.js:43) 1');

    const html = renderFlamegraphHtml(folded, { updates: 1000, durationMs: 25 });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<svg');
    expect(html).toContain('matchRoute');
    expect(html).not.toMatch(externalResourceUrlPattern);
  });
});

describe('benchmark trend dashboard', () => {
  it('appends history entries and renders self-contained SVG trend dashboard', () => {
    const initial = [
      {
        timestamp: '2026-02-13T11:17:54.317Z',
        updates: 20000,
        elapsed_ms: 30,
        updates_per_sec: 673630,
      },
    ];
    const latest = {
      timestamp: '2026-12-11T12:00:00.000Z',
      updates: 20000,
      elapsed_ms: 32,
      updates_per_sec: 625000,
      memory: {
        rss_bytes: 60_000_000,
        heap_used_bytes: 24_000_000,
        heap_total_bytes: 36_000_000,
        external_bytes: 1_500_000,
        heap_delta_bytes: 2_000_000,
      },
    };

    const updated = updateBenchmarkHistory(initial, latest);
    expect(updated).toHaveLength(2);
    // Deduplicates same timestamp
    const deduped = updateBenchmarkHistory(updated, latest);
    expect(deduped).toHaveLength(2);

    const html = renderBenchmarkDashboardHtml(updated);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<svg');
    expect(html).toContain('625,000');
    expect(html).not.toMatch(externalResourceUrlPattern);

    const structuredData = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    if (!structuredData) {
      throw new Error('Expected JSON-LD structured data in the benchmark dashboard');
    }

    expect(JSON.parse(structuredData[1])).toMatchObject({
      '@context': 'https://schema.org',
      '@graph': expect.arrayContaining([
        expect.objectContaining({
          '@type': 'Organization',
          '@id': 'https://jilimb0.github.io/TGWrapper/#organization',
        }),
        expect.objectContaining({
          '@type': 'WebSite',
          '@id': 'https://jilimb0.github.io/TGWrapper/#website',
          publisher: { '@id': 'https://jilimb0.github.io/TGWrapper/#organization' },
        }),
        expect.objectContaining({
          '@type': 'SoftwareApplication',
          '@id': 'https://jilimb0.github.io/TGWrapper/#application',
          author: { '@id': 'https://jilimb0.github.io/TGWrapper/#organization' },
        }),
        expect.objectContaining({
          '@type': 'WebPage',
          '@id': 'https://jilimb0.github.io/TGWrapper/benchmarks/#webpage',
          isPartOf: { '@id': 'https://jilimb0.github.io/TGWrapper/#website' },
          about: { '@id': 'https://jilimb0.github.io/TGWrapper/#application' },
        }),
      ]),
    });
  });
});

describe('local webhook simulator CLI', () => {
  it('replays synthetic updates and fuzzes a WebhookHandler + WebhookDebugger', async () => {
    const secret = 'test-webhook-secret';
    const debuggerInstance = new WebhookDebugger({ enabled: true, maxEntries: 50 });
    const handler = new WebhookHandler(
      {
        handleUpdate: async (update) => {
          debuggerInstance.capture(update);
        },
      },
      { secretToken: secret },
    );

    const transport = async (
      _url: string,
      init: { headers: Record<string, string>; body: string },
    ) => {
      const result = await handler.handle({
        method: 'POST',
        headers: init.headers,
        rawBody: init.body,
      });
      return { status: result.status };
    };

    const url = 'http://127.0.0.1:3000/webhook';
    const replayUpdates = [
      buildSyntheticUpdate('message', 101),
      buildSyntheticUpdate('callback', 102),
      buildSyntheticUpdate('widget_query', 103),
    ];
    const replayStats = await runReplay({
      url,
      updates: replayUpdates,
      secret,
      concurrency: 2,
      transport,
    });
    expect(replayStats.total).toBe(3);
    expect(replayStats.statusCounts[200]).toBe(3);
    expect(debuggerInstance.size).toBe(3);

    const fuzzStats = await runFuzz({
      url,
      count: 10,
      concurrency: 3,
      secret,
      transport,
    });
    expect(fuzzStats.total).toBe(10);
    expect(fuzzStats.statusCounts[200]).toBeGreaterThanOrEqual(1);
    expect(fuzzStats.statusCounts[400]).toBeGreaterThanOrEqual(1);
    expect(fuzzStats.statusCounts[401]).toBeGreaterThanOrEqual(1);
  });
});
