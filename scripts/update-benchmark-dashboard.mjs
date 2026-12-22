import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const siteUrl = 'https://jilimb0.github.io/TGWrapper';
const docsUrl = `${siteUrl}/`;
const benchmarksUrl = `${docsUrl}benchmarks/`;

/**
 * Append a benchmark report entry to history, deduplicating by timestamp.
 */
export function updateBenchmarkHistory(history, latest, maxEntries = 50) {
  const list = Array.isArray(history) ? [...history] : [];
  if (!latest || typeof latest !== 'object') {
    return list;
  }
  const existingIdx = list.findIndex((item) => item.timestamp === latest.timestamp);
  if (existingIdx >= 0) {
    list[existingIdx] = latest;
  } else {
    list.push(latest);
  }
  list.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
  return list.slice(-maxEntries);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildLineChartSvg(values, color, label, unitFormatter) {
  const width = 540;
  const height = 160;
  const pad = 20;
  if (values.length === 0) {
    return `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg"><text x="20" y="80" fill="#8b949e">No data</text></svg>`;
  }
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = maxVal - minVal || 1;
  const points = values.map((val, idx) => {
    const x =
      values.length === 1
        ? width / 2
        : pad + (idx / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((val - minVal) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const latestVal = values[values.length - 1] ?? 0;
  return `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="${width}" height="${height}" rx="8" fill="#0d1117"/>
    <polyline fill="none" stroke="${color}" stroke-width="2.5" points="${points.join(' ')}"/>
    <text x="${pad}" y="18" fill="#8b949e" font-size="11">${escapeHtml(label)} (latest: ${escapeHtml(unitFormatter(latestVal))})</text>
  </svg>`;
}

/**
 * Render a self-contained static HTML/SVG benchmark trend dashboard.
 */
export function renderBenchmarkDashboardHtml(history) {
  const entries = Array.isArray(history) ? history : [];
  const upsSeries = entries.map((e) => Number(e.updates_per_sec ?? 0));
  const heapSeries = entries
    .map((e) => Number(e.memory?.heap_used_bytes ?? 0))
    .filter((v) => v > 0);

  const upsChart = buildLineChartSvg(upsSeries, '#3fb950', 'Throughput (UPS)', (v) =>
    `${Math.round(v).toLocaleString('en-US')} UPS`,
  );
  const memChart = buildLineChartSvg(heapSeries, '#58a6ff', 'Heap Used (MB)', (v) =>
    `${(v / (1024 * 1024)).toFixed(2)} MB`,
  );

  const rows = [...entries]
    .reverse()
    .map((entry) => {
      const heapMb = entry.memory?.heap_used_bytes
        ? `${(entry.memory.heap_used_bytes / (1024 * 1024)).toFixed(2)} MB`
        : '—';
      const rssMb = entry.memory?.rss_bytes
        ? `${(entry.memory.rss_bytes / (1024 * 1024)).toFixed(2)} MB`
        : '—';
      return `<tr>
        <td>${escapeHtml(entry.timestamp)}</td>
        <td>${Number(entry.updates ?? 0).toLocaleString('en-US')}</td>
        <td>${Number(entry.elapsed_ms ?? 0)} ms</td>
        <td><strong>${Number(entry.updates_per_sec ?? 0).toLocaleString('en-US')}</strong></td>
        <td>${heapMb}</td>
        <td>${rssMb}</td>
      </tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>TGWrapper Benchmark Trend Dashboard</title>
<meta name="description" content="TGWrapper benchmark trend dashboard for updates-per-second and memory footprint across runs.">
<link rel="canonical" href="${benchmarksUrl}">
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "${docsUrl}#organization",
      "name": "TGWrapper",
      "url": "${docsUrl}",
      "sameAs": [
        "https://github.com/jilimb0/TGWrapper",
        "https://www.npmjs.com/package/@tgwrapper/core"
      ]
    },
    {
      "@type": "WebSite",
      "@id": "${docsUrl}#website",
      "name": "TGWrapper Docs",
      "url": "${docsUrl}",
      "publisher": {
        "@id": "${docsUrl}#organization"
      }
    },
    {
      "@type": "SoftwareApplication",
      "@id": "${docsUrl}#application",
      "name": "TGWrapper",
      "url": "${docsUrl}",
      "applicationCategory": "DeveloperApplication",
      "applicationSubCategory": "Telegram Bot Framework & SDK",
      "operatingSystem": "Node.js, AWS Lambda, Cloudflare Workers",
      "sameAs": [
        "https://github.com/jilimb0/TGWrapper",
        "https://www.npmjs.com/package/@tgwrapper/core"
      ],
      "author": {
        "@id": "${docsUrl}#organization"
      }
    },
    {
      "@type": "WebPage",
      "@id": "${benchmarksUrl}#webpage",
      "name": "TGWrapper Benchmark Trend Dashboard",
      "url": "${benchmarksUrl}",
      "description": "Benchmark history for TGWrapper updates-per-second and memory footprint.",
      "isPartOf": {
        "@id": "${docsUrl}#website"
      },
      "about": {
        "@id": "${docsUrl}#application"
      },
      "publisher": {
        "@id": "${docsUrl}#organization"
      }
    }
  ]
}
</script>
<style>
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0d1117; color: #e6edf3; padding: 24px; }
  .container { max-width: 1120px; margin: 0 auto; }
  h1 { margin: 0 0 8px; font-size: 24px; }
  p { color: #8b949e; margin: 0 0 24px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; margin-bottom: 24px; }
  .card { background: #161b22; border: 1px solid #30363d; border-radius: 10px; padding: 16px; }
  table { width: 100%; border-collapse: collapse; background: #161b22; border: 1px solid #30363d; border-radius: 10px; overflow: hidden; }
  th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid #21262d; font-size: 13px; }
  th { color: #8b949e; background: #1c2128; }
</style>
</head>
<body>
  <div class="container">
    <h1>TGWrapper Benchmark Trend Dashboard</h1>
    <p>Automated updates-per-second (UPS) and memory footprint history across runs.</p>
    <div class="grid">
      <div class="card">${upsChart}</div>
      <div class="card">${memChart}</div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Timestamp</th>
          <th>Updates</th>
          <th>Elapsed</th>
          <th>UPS</th>
          <th>Heap Used</th>
          <th>RSS</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  </div>
</body>
</html>`;
}

function runCli() {
  const root = process.cwd();
  const baselinePath = resolve(root, 'benchmark/reports/baseline.json');
  const latestPath = resolve(root, 'benchmark/reports/latest.json');
  const historyPath = resolve(root, 'benchmark/reports/history.json');
  const dashboardPath = resolve(root, 'docs/benchmarks/index.html');

  let history = [];
  if (existsSync(historyPath)) {
    history = JSON.parse(readFileSync(historyPath, 'utf8'));
  } else if (existsSync(baselinePath)) {
    history = [JSON.parse(readFileSync(baselinePath, 'utf8'))];
  }

  if (existsSync(latestPath)) {
    const latest = JSON.parse(readFileSync(latestPath, 'utf8'));
    history = updateBenchmarkHistory(history, latest);
  }

  mkdirSync(dirname(historyPath), { recursive: true });
  mkdirSync(dirname(dashboardPath), { recursive: true });
  writeFileSync(historyPath, `${JSON.stringify(history, null, 2)}\n`);
  writeFileSync(dashboardPath, renderBenchmarkDashboardHtml(history));
  console.log(`Updated benchmark trend dashboard: ${dashboardPath} (${history.length} entries)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
