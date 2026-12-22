import { mkdirSync, writeFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { basename, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

/**
 * Convert a V8 `.cpuprofile` object into folded stack lines (`frame1;frame2 count`).
 */
export function cpuProfileToFolded(profile) {
  const nodes = new Map();
  const parentMap = new Map();

  for (const node of profile?.nodes ?? []) {
    nodes.set(node.id, node);
    for (const childId of node.children ?? []) {
      parentMap.set(childId, node.id);
    }
  }

  function formatFrame(node) {
    const fn = node.callFrame?.functionName || '(anonymous)';
    const url = node.callFrame?.url ? basename(node.callFrame.url) : '';
    const line = typeof node.callFrame?.lineNumber === 'number' ? node.callFrame.lineNumber + 1 : 0;
    return url ? `${fn} (${url}:${line})` : fn;
  }

  const stackCounts = new Map();
  for (const sampleId of profile?.samples ?? []) {
    const frames = [];
    let currentId = sampleId;
    const seen = new Set();
    while (currentId !== undefined && !seen.has(currentId)) {
      seen.add(currentId);
      const node = nodes.get(currentId);
      if (!node) break;
      const name = node.callFrame?.functionName;
      if (name && name !== '(root)' && name !== '(program)' && name !== '(idle)') {
        frames.push(formatFrame(node));
      }
      currentId = parentMap.get(currentId);
    }
    if (frames.length === 0) continue;
    frames.reverse();
    const key = frames.join(';');
    stackCounts.set(key, (stackCounts.get(key) ?? 0) + 1);
  }

  return [...stackCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([stack, count]) => `${stack} ${count}`);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hashColor(label) {
  let hash = 0;
  for (let i = 0; i < label.length; i += 1) {
    hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  }
  const hue = 15 + (hash % 35);
  const sat = 65 + (hash % 20);
  const light = 46 + (hash % 18);
  return `hsl(${hue}, ${sat}%, ${light}%)`;
}

/**
 * Render a self-contained static HTML/SVG flamegraph from folded stack lines.
 */
export function renderFlamegraphHtml(foldedLines, meta = {}) {
  const parsed = foldedLines
    .map((line) => {
      const lastSpace = line.lastIndexOf(' ');
      if (lastSpace <= 0) return null;
      const stack = line.slice(0, lastSpace).split(';');
      const count = Number(line.slice(lastSpace + 1));
      if (!Number.isFinite(count) || count <= 0) return null;
      return { stack, count };
    })
    .filter(Boolean);

  const totalSamples = parsed.reduce((sum, item) => sum + item.count, 0) || 1;
  const maxDepth = parsed.reduce((max, item) => Math.max(max, item.stack.length), 1);
  const width = 1200;
  const rowHeight = 20;
  const padding = 24;
  const height = maxDepth * rowHeight + padding * 2;

  // Build hierarchical merged spans per depth for a clean flamegraph layout
  const rects = [];
  let cursor = 0;
  for (const item of parsed) {
    const x = padding + (cursor / totalSamples) * (width - padding * 2);
    const w = Math.max(1, (item.count / totalSamples) * (width - padding * 2));
    for (let depth = 0; depth < item.stack.length; depth += 1) {
      const frame = item.stack[depth];
      const y = height - padding - (depth + 1) * rowHeight;
      const pct = ((item.count / totalSamples) * 100).toFixed(1);
      rects.push(
        `<g><title>${escapeHtml(frame)} (${item.count} samples, ${pct}%)</title>` +
          `<rect x="${x.toFixed(2)}" y="${y}" width="${w.toFixed(2)}" height="${rowHeight - 1}" rx="2" fill="${hashColor(frame)}" stroke="#0d1117" stroke-width="0.5"/>` +
          (w > 48
            ? `<text x="${(x + 4).toFixed(2)}" y="${y + 14}" font-size="11" fill="#0d1117" font-family="ui-monospace, monospace">${escapeHtml(frame.slice(0, Math.floor(w / 7)))}</text>`
            : '') +
          '</g>',
      );
    }
    cursor += item.count;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>TGWrapper CPU Flamegraph</title>
<style>
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0d1117; color: #e6edf3; padding: 24px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  .meta { color: #8b949e; font-size: 13px; margin-bottom: 16px; }
  .wrap { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 12px; overflow-x: auto; }
  svg { display: block; width: 100%; height: auto; }
</style>
</head>
<body>
  <h1>TGWrapper CPU Flamegraph</h1>
  <div class="meta">Updates: ${escapeHtml(meta.updates ?? 'N/A')} &middot; Duration: ${escapeHtml(meta.durationMs ?? 'N/A')} ms &middot; Total Samples: ${totalSamples}</div>
  <div class="wrap">
    <svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      ${rects.join('\n      ')}
    </svg>
  </div>
</body>
</html>`;
}

async function runCli() {
  const args = process.argv.slice(2);
  const updates = Number(args.find((a) => a.startsWith('--updates='))?.split('=')[1] ?? 25_000);
  const outDir = resolve(process.cwd(), '.artifacts/profiles');
  mkdirSync(outDir, { recursive: true });

  const { ApiClient, BotKernel, MemorySessionStorage, SessionManager, TreeRouter } = await import(
    '../dist/index.js'
  );

  const apiClient = new ApiClient({ token: 'PROFILE_TEST', mockResponder: async () => ({ ok: true }) });
  const storage = new MemorySessionStorage();
  const sessionManager = new SessionManager({
    storage,
    initialData: () => ({ count: 0 }),
    conflictRetries: 5,
  });
  const router = new TreeRouter();
  router.use(async (ctx) => {
    ctx.session.data.count = Number(ctx.session.data.count ?? 0) + 1;
  });
  const kernel = new BotKernel({
    apiClient,
    sessionManager,
    router,
    resolveSessionKey: (u) => String(u.message?.from?.id ?? '0'),
  });

  const session = new Session();
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.setSamplingInterval', { interval: 100 });
  await session.post('Profiler.start');

  const started = performance.now();
  const baseUpdate = {
    update_id: 1,
    message: {
      message_id: 1,
      date: Math.floor(Date.now() / 1000),
      chat: { id: 1, type: 'private' },
      from: { id: 1, is_bot: false, first_name: 'profile' },
      text: '/bench',
    },
  };
  for (let i = 0; i < updates; i += 1) {
    baseUpdate.update_id = i;
    await kernel.handleUpdate(baseUpdate);
  }
  const durationMs = Math.round(performance.now() - started);

  const { profile } = await session.post('Profiler.stop');
  session.disconnect();

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const cpuprofilePath = resolve(outDir, `tgwrapper-${stamp}.cpuprofile`);
  const foldedPath = resolve(outDir, `tgwrapper-${stamp}.folded`);
  const htmlPath = resolve(outDir, `tgwrapper-${stamp}-flamegraph.html`);

  const folded = cpuProfileToFolded(profile);
  const html = renderFlamegraphHtml(folded, { updates, durationMs });

  writeFileSync(cpuprofilePath, JSON.stringify(profile, null, 2));
  writeFileSync(foldedPath, `${folded.join('\n')}\n`);
  writeFileSync(htmlPath, html);

  console.log(
    JSON.stringify(
      {
        updates,
        durationMs,
        samples: profile?.samples?.length ?? 0,
        cpuprofilePath,
        foldedPath,
        htmlPath,
      },
      null,
      2,
    ),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
