import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadApiSnapshots, loadPackages } from './lib/api-parser.mjs';
import { escapeHtml, renderCodeBlock, renderMarkdown } from './lib/markdown.mjs';
import { REPO_URL, SITE_ORIGIN, renderPage } from './lib/template.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(__dirname, 'dist');

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function writeOut(relPath, content) {
  const fullPath = path.join(DIST_DIR, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

function renderPackageCards(packages) {
  return `<div class="card-grid">${packages
    .map((pkg) => {
      const badgeClass = pkg.featured ? 'badge badge-primary' : 'badge';
      const docsLink = pkg.docsPath.startsWith('http')
        ? `<a href="${escapeHtml(pkg.docsPath)}" target="_blank" rel="noopener noreferrer">Docs</a>`
        : `<a href="${escapeHtml(pkg.docsPath)}">Docs</a>`;
      return [
        '<div class="card">',
        '  <div class="card-header">',
        `    <span class="card-title">${escapeHtml(pkg.name)}</span>`,
        `    <span class="${badgeClass}">v${escapeHtml(pkg.version)}</span>`,
        '  </div>',
        `  <p class="card-desc">${escapeHtml(pkg.description || '')}</p>`,
        '  <div class="card-links">',
        `    ${docsLink}`,
        `    <a href="${escapeHtml(pkg.npmUrl)}" target="_blank" rel="noopener noreferrer">npm</a>`,
        `    <a href="${escapeHtml(pkg.githubUrl)}" target="_blank" rel="noopener noreferrer">Source</a>`,
        '  </div>',
        '</div>',
      ].join('\n');
    })
    .join('\n')}</div>`;
}

function buildHomePage(packages) {
  const libraries = packages.filter((p) => p.layer === 'library');
  const starters = packages.filter((p) => p.layer === 'starter');
  const scaffolders = packages.filter((p) => p.layer === 'scaffolder');

  const contentHtml = `
<div class="hero-actions">
  <a class="btn btn-primary" href="/quick-start/">Get Started in 5 Minutes</a>
  <a class="btn btn-secondary" href="/api/">API Reference</a>
  <a class="btn btn-secondary" href="/llms.txt">llms.txt for AI Agents</a>
</div>

${renderCodeBlock('pnpm create @tgwrapper my-bot --template standard', 'bash')}

<h2 id="why-tgwrapper">Why @tgwrapper</h2>
<p><code>@tgwrapper/core</code> is a zero-dependency, serverless-first TypeScript framework for Telegram Bot API 10.x. It is built for production teams who need deterministic state, explicit concurrency control, and built-in resilience rather than implicit context magic.</p>
<ul>
  <li><strong>Atomic CAS sessions:</strong> Compare-and-Swap versioning prevents silent concurrent state overwrites across instances.</li>
  <li><strong>Built-in outbound resilience:</strong> Token-bucket rate limiting, <code>429 retry_after</code> handling with Full Jitter, and tri-state <code>CircuitBreaker</code>.</li>
  <li><strong>Serverless-ready webhooks:</strong> Timing-safe <code>X-Telegram-Bot-Api-Secret-Token</code> validation with adapters for Cloudflare Workers, AWS Lambda, and Node.js HTTP.</li>
  <li><strong>TMA &amp; Telegram Stars:</strong> First-class <code>@tgwrapper/core/tma</code> (<code>initData</code> HMAC-SHA256) and <code>@tgwrapper/core/payments</code> (Stars invoices &amp; TON <code>signData</code>).</li>
</ul>

<h2 id="polling-vs-webhook">Polling vs Webhook / Serverless</h2>
<div class="table-wrap">
  <table>
    <thead>
      <tr>
        <th>Dimension</th>
        <th>Long Polling (<code>PollingSource</code>)</th>
        <th>Webhook / Serverless (<code>WebhookHandler</code>)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Best for</strong></td>
        <td>Local development, single-VPS bots, private networks</td>
        <td>Cloudflare Workers, AWS Lambda, Kubernetes replicas</td>
      </tr>
      <tr>
        <td><strong>Execution model</strong></td>
        <td>Persistent background loop fetching <code>getUpdates</code></td>
        <td>Passive HTTP <code>POST</code> handler invoked per update</td>
      </tr>
      <tr>
        <td><strong>Cold start / idle cost</strong></td>
        <td>Always-on process required</td>
        <td>Zero idle compute; module-scope client reuse</td>
      </tr>
      <tr>
        <td><strong>Security boundary</strong></td>
        <td>Outbound HTTPS with bot token</td>
        <td>Inbound <code>X-Telegram-Bot-Api-Secret-Token</code> via <code>timingSafeEqual</code></td>
      </tr>
      <tr>
        <td><strong>Multi-instance scaling</strong></td>
        <td>Single poller per token; scale workers via queue</td>
        <td>Horizontal auto-scaling behind load balancer + <code>@tgwrapper/adapter-redis</code></td>
      </tr>
    </tbody>
  </table>
</div>

<h2 id="ecosystem-map">Ecosystem Map</h2>
<p>The ecosystem is organized into three layers: <strong>Libraries → Starters → Scaffolder</strong>. Seven core packages form the primary production path, backed by additional storage and testing adapters.</p>
<div class="tier-flow">
  <span>1. Libraries (${libraries.length})</span>
  <span class="tier-arrow" aria-hidden="true">-&gt;</span>
  <span>2. Starters (${starters.length})</span>
  <span class="tier-arrow" aria-hidden="true">-&gt;</span>
  <span>3. Scaffolder (${scaffolders.length})</span>
</div>

<h3 id="tier-libraries">Libraries</h3>
${renderPackageCards(libraries)}

<h3 id="tier-starters">Starters</h3>
${renderPackageCards(starters)}

<h3 id="tier-scaffolder">Scaffolder</h3>
${renderPackageCards(scaffolders)}

<h2 id="production-guides">Production Guides</h2>
<ul>
  <li><a href="/guides/webhook-serverless/">Webhook &amp; Serverless Deployment</a> — Secret token validation, 429 rate-limit/retry, and edge handlers.</li>
  <li><a href="/guides/redis/">Redis Adapter</a> — Distributed CAS sessions and sliding-window rate limits via <code>@tgwrapper/adapter-redis</code>.</li>
  <li><a href="/guides/observability/">Observability</a> — Structured JSON logs, metrics, and OpenTelemetry traces via <code>@tgwrapper/observability</code>.</li>
  <li><a href="/guides/migration/">Migration Guide</a> — Side-by-side transition from Telegraf, grammY, and Python via <code>@tgwrapper/starter-migration</code>.</li>
  <li><a href="/guides/tma-stars/">Telegram Mini Apps &amp; Stars</a> — <code>initData</code> validation and Stars (<code>XTR</code>) checkout.</li>
</ul>
`;

  return contentHtml;
}

function buildQuickStartPage() {
  const createReadme = readText('examples/create-tgwrapper/README.md');
  const fiveMin = readText('docs/5_MINUTE_QUICK_START.md');

  return `
<div class="callout">
  <p><strong>Fastest path:</strong> Scaffold a full TypeScript project with <code>@tgwrapper/create</code> in under 5 minutes, or install <code>@tgwrapper/core</code> directly for a single-file bot.</p>
</div>

<h2 id="scaffolder">Option A: Scaffold with @tgwrapper/create</h2>
${renderMarkdown(createReadme, { sourceDir: 'examples/create-tgwrapper', skipFirstH1: true })}

<h2 id="starter-comparison">Choosing a Starter</h2>
<div class="table-wrap">
  <table>
    <thead>
      <tr>
        <th>Template</th>
        <th>Package</th>
        <th>Use Case</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><code>standard</code></td>
        <td><code>@tgwrapper/starter-standard-bot</code></td>
        <td>Recommended production baseline with core client, Redis wiring, and observability.</td>
      </tr>
      <tr>
        <td><code>support</code></td>
        <td><code>@tgwrapper/starter-support-bot</code></td>
        <td>Ticket/support workflow bot with structured routing and session state.</td>
      </tr>
      <tr>
        <td><code>migration</code></td>
        <td><code>@tgwrapper/starter-migration</code></td>
        <td>Side-by-side before/after blueprint for migrating from Telegraf-style handlers.</td>
      </tr>
    </tbody>
  </table>
</div>

<h2 id="single-file">Option B: Minimal Single-File Bot</h2>
${renderMarkdown(fiveMin, { sourceDir: 'docs', skipFirstH1: true })}
`;
}

function buildWebhookServerlessPage() {
  const starterReadme = readText('examples/serverless-webhook-starter/README.md');

  return `
<div class="callout">
  <p><strong>Production essentials:</strong> Always verify <code>X-Telegram-Bot-Api-Secret-Token</code> with constant-time comparison and bound outbound calls with <code>retry_after</code>, Full Jitter, and <code>CircuitBreaker</code>.</p>
</div>

<h2 id="secret-token-validation">1. Secret Token Validation (timing-safe)</h2>
<p><code>WebhookHandler</code> validates incoming <code>POST</code> requests against <code>X-Telegram-Bot-Api-Secret-Token</code> using <code>crypto.timingSafeEqual</code> before parsing or dispatching updates, rejecting forged requests with <code>401</code>/<code>403</code>.</p>
${renderCodeBlock(
  `import { createBotClient, WebhookHandler, CloudflareWorkerHandler } from '@tgwrapper/core';

const bot = createBotClient({
  token: process.env.BOT_TOKEN!,
  mode: 'webhook',
});

const webhook = new WebhookHandler(bot, {
  secretToken: process.env.WEBHOOK_SECRET!,
});

// Cloudflare Worker fetch() entrypoint
const worker = new CloudflareWorkerHandler(webhook);
export default {
  fetch: (request: Request) => worker.handle(request),
};`,
  'typescript',
)}

<h2 id="rate-limit-and-retry">2. 429 Rate-Limit, Full Jitter &amp; Circuit Breaker</h2>
<p>Outbound Telegram Bot API calls use <code>TokenBucketRateLimiter</code> to smooth bursts, respect Telegram's <code>429 Too Many Requests</code> (<code>parameters.retry_after</code>) with exponential backoff + Full Jitter, and trip <code>CircuitBreaker</code> (<code>CLOSED</code> → <code>OPEN</code> → <code>HALF_OPEN</code>) when upstream errors spike.</p>
${renderCodeBlock(
  `import { ApiClient, CircuitBreaker, TokenBucketRateLimiter } from '@tgwrapper/core';

const api = new ApiClient({
  token: process.env.BOT_TOKEN!,
  rateLimiter: new TokenBucketRateLimiter({ capacity: 30, refillPerSecond: 30 }),
  circuitBreaker: new CircuitBreaker({ failureThreshold: 5, resetTimeoutMs: 15_000 }),
  retry: { maxRetries: 3, baseDelayMs: 250, maxDelayMs: 10_000 },
});`,
  'typescript',
)}

<h2 id="serverless-starter">3. Serverless Webhook Starter Reference</h2>
${renderMarkdown(starterReadme, { sourceDir: 'examples/serverless-webhook-starter', skipFirstH1: true })}
`;
}

function buildRedisPage() {
  const redisReadme = readText('packages/adapter-redis/README.md');
  return `
<div class="callout">
  <p><strong>Zero in-memory state:</strong> <code>@tgwrapper/adapter-redis</code> backs FSM sessions with Lua Compare-and-Swap (CAS) and enforces shared sliding-window rate limits across all bot replicas.</p>
</div>
${renderMarkdown(redisReadme, { sourceDir: 'packages/adapter-redis', skipFirstH1: true })}
`;
}

function buildObservabilityPage() {
  const obsReadme = readText('packages/observability/README.md');
  return `
<div class="callout">
  <p><strong>Full request correlation:</strong> Attach <code>@tgwrapper/observability</code> once to emit structured JSON events, in-process metrics, <code>AsyncLocalStorage</code> trace IDs, and OpenTelemetry-compatible spans.</p>
</div>
${renderMarkdown(obsReadme, { sourceDir: 'packages/observability', skipFirstH1: true })}
`;
}

function buildMigrationPage() {
  const migReadme = readText('examples/migration-starter/README.md');
  return `
<div class="callout">
  <p><strong>Incremental migration:</strong> Run your legacy bot alongside TGWrapper using <code>@tgwrapper/starter-migration</code> (<code>src/bot-before.ts</code> vs <code>src/bot-after.ts</code>) and move handlers over route by route.</p>
</div>

<h2 id="framework-guides">Framework Migration Guides</h2>
<ul>
  <li><a href="${REPO_URL}/blob/main/docs/MIGRATION_FROM_TELEGRAF.md" target="_blank" rel="noopener noreferrer">Migrating from Telegraf</a></li>
  <li><a href="${REPO_URL}/blob/main/docs/MIGRATION_FROM_GRMMY.md" target="_blank" rel="noopener noreferrer">Migrating from grammY</a></li>
  <li><a href="${REPO_URL}/blob/main/docs/MIGRATION_FROM_NODE_TELEGRAM_BOT_API.md" target="_blank" rel="noopener noreferrer">Migrating from node-telegram-bot-api</a></li>
  <li><a href="${REPO_URL}/blob/main/docs/MIGRATION_FROM_PYTHON.md" target="_blank" rel="noopener noreferrer">Migrating from python-telegram-bot</a></li>
</ul>

${renderMarkdown(migReadme, { sourceDir: 'examples/migration-starter', skipFirstH1: true })}
`;
}

function buildTmaStarsPage() {
  const tmaReadme = readText('examples/tma-stars-starter/README.md');
  const tmaSource = readText('examples/tma-stars-starter/src/index.ts');

  return `
<div class="callout">
  <p><strong>Subpath exports:</strong> Import Telegram Mini Apps helpers from <code>@tgwrapper/core/tma</code> and Telegram Stars / TON helpers from <code>@tgwrapper/core/payments</code>.</p>
</div>

${renderMarkdown(tmaReadme, { sourceDir: 'examples/tma-stars-starter', skipFirstH1: true })}

<h2 id="example-implementation">Complete Hono + TMA + Stars Example</h2>
<p>From <code>examples/tma-stars-starter/src/index.ts</code>:</p>
${renderCodeBlock(tmaSource.trim(), 'typescript')}

<h2 id="available-helpers">Key TMA &amp; Payment Exports</h2>
<ul>
  <li><strong><code>@tgwrapper/core/tma</code>:</strong> <code>validateInitData</code>, <code>parseAndValidateInitData</code>, <code>tmaHonoMiddleware</code>, <code>tmaExpressMiddleware</code>, <code>validateNextJsTmaRequest</code>, <code>TmaSessionBridge</code>, <code>createHtmlBubblePayload</code>, <code>createWidgetPayload</code>.</li>
  <li><strong><code>@tgwrapper/core/payments</code>:</strong> <code>createStarsInvoiceLink</code>, <code>answerPreCheckoutQuery</code>, <code>createPaymentMiddleware</code>, <code>createStarSubscriptionLink</code>, <code>getBotStarBalance</code>, <code>sendSignedGift</code>, <code>verifyTonWalletSignData</code>.</li>
</ul>
`;
}

function buildApiReferencePage(packages, snapshots) {
  const packageRows = packages
    .map(
      (p) => `<tr>
  <td><code>${escapeHtml(p.name)}</code></td>
  <td><span class="badge">v${escapeHtml(p.version)}</span></td>
  <td>${escapeHtml(p.layer)}</td>
  <td>${escapeHtml(p.description || '')}</td>
  <td><a href="${escapeHtml(p.npmUrl)}" target="_blank" rel="noopener noreferrer">npm</a> · <a href="${escapeHtml(p.githubUrl)}" target="_blank" rel="noopener noreferrer">GitHub</a></td>
</tr>`,
    )
    .join('\n');

  const snapshotSections = snapshots
    .map((ep) => {
      const groupsHtml = ep.groups
        .map((g) => {
          const valueBadges = g.values
            .map((v) => `<span class="badge badge-primary">${escapeHtml(v)}</span>`)
            .join('');
          const typeBadges = g.types
            .map((t) => `<span class="badge">${escapeHtml(t)}</span>`)
            .join('');
          return `
<h3 id="${escapeHtml(`${ep.importPath}-${g.module}`.replace(/[^a-z0-9-]/gi, '-'))}"><code>${escapeHtml(g.module)}</code></h3>
${valueBadges ? `<div class="symbol-list">${valueBadges}</div>` : ''}
${typeBadges ? `<div class="symbol-list">${typeBadges}</div>` : ''}
`;
        })
        .join('\n');

      return `
<h2 id="${escapeHtml(ep.importPath.replace(/[^a-z0-9-]/gi, '-'))}"><code>${escapeHtml(ep.importPath)}</code></h2>
<p>${escapeHtml(ep.summary)}</p>
${groupsHtml}
`;
    })
    .join('\n');

  return `
<div class="callout">
  <p><strong>Synchronized with release gates:</strong> Symbol lists below are generated directly from <code>docs/api-snapshots/*.d.ts</code> and workspace <code>package.json</code> manifests. Blue badges are runtime exports; gray badges are TypeScript types.</p>
</div>

<h2 id="packages">Ecosystem Packages (${packages.length})</h2>
<div class="table-wrap">
  <table>
    <thead>
      <tr>
        <th>Package</th>
        <th>Version</th>
        <th>Layer</th>
        <th>Description</th>
        <th>Links</th>
      </tr>
    </thead>
    <tbody>
      ${packageRows}
    </tbody>
  </table>
</div>

${snapshotSections}
`;
}

function buildLlmsTxt(packages, snapshots) {
  const pkgLines = packages
    .map((p) => `- ${p.name} (v${p.version}, ${p.layer}): ${p.description}`)
    .join('\n');

  const snapshotLines = snapshots
    .map((ep) => {
      const allSymbols = ep.groups.flatMap((g) => [...g.values, ...g.types.map((t) => `type ${t}`)]);
      return `### ${ep.importPath}\n${ep.summary}\nExports: ${allSymbols.join(', ')}`;
    })
    .join('\n\n');

  return `# TGWrapper (@tgwrapper/core)

> Serverless-first TypeScript Telegram Bot API 10.x framework with atomic CAS sessions, distributed rate limiting, observability, Telegram Mini Apps (./tma), and Telegram Stars (./payments).
> Canonical docs: ${SITE_ORIGIN}/
> Repository: ${REPO_URL}
> Runtime: Node.js >= 24.0, Cloudflare Workers, AWS Lambda (Dual ESM/CJS)

## Package Naming
Always use \`@tgwrapper/core\` and \`@tgwrapper/*\` scoped packages.

## Ecosystem Packages (${packages.length})
${pkgLines}

## Quick Start (Scaffolder)
\`\`\`bash
pnpm create @tgwrapper my-bot --template standard
# Templates: standard (@tgwrapper/starter-standard-bot), support (@tgwrapper/starter-support-bot), migration (@tgwrapper/starter-migration)
\`\`\`

## Minimal Bot Example (@tgwrapper/core)
\`\`\`typescript
import { createBotClient } from '@tgwrapper/core';

const bot = createBotClient({
  token: process.env.BOT_TOKEN!,
  mode: 'polling',
});

bot.on('message', async (ctx) => {
  await ctx.reply(\`Echo: \${ctx.text}\`);
});

await bot.start();
\`\`\`

## Webhook + Secret Token Validation (Cloudflare Workers)
\`\`\`typescript
import { createBotClient, WebhookHandler, CloudflareWorkerHandler } from '@tgwrapper/core';

const bot = createBotClient({ token: process.env.BOT_TOKEN!, mode: 'webhook' });
const webhook = new WebhookHandler(bot, { secretToken: process.env.WEBHOOK_SECRET! });
const worker = new CloudflareWorkerHandler(webhook);

export default {
  fetch: (request: Request) => worker.handle(request),
};
\`\`\`

## Redis CAS Sessions (@tgwrapper/adapter-redis)
\`\`\`typescript
import { RedisSessionAdapter } from '@tgwrapper/adapter-redis';
// Uses Lua Compare-and-Swap (CAS) and sliding-window ZSET rate limiting.
\`\`\`

## Observability (@tgwrapper/observability)
\`\`\`typescript
import { attachBotObservability, MetricsRegistry } from '@tgwrapper/observability';
// Emits structured JSON logs, in-process metrics, AsyncLocalStorage traceId, and OpenTelemetry spans.
\`\`\`

## Telegram Mini Apps & Stars (@tgwrapper/core/tma, @tgwrapper/core/payments)
\`\`\`typescript
import { tmaHonoMiddleware } from '@tgwrapper/core/tma';
import { createStarsInvoiceLink } from '@tgwrapper/core/payments';
\`\`\`

## Exported API Surface
${snapshotLines}

## Documentation Routes
- Overview: ${SITE_ORIGIN}/
- Quick Start: ${SITE_ORIGIN}/quick-start/
- Webhook & Serverless: ${SITE_ORIGIN}/guides/webhook-serverless/
- Redis Adapter: ${SITE_ORIGIN}/guides/redis/
- Observability: ${SITE_ORIGIN}/guides/observability/
- Migration: ${SITE_ORIGIN}/guides/migration/
- Mini Apps & Stars: ${SITE_ORIGIN}/guides/tma-stars/
- API Reference: ${SITE_ORIGIN}/api/
`;
}

function buildHeadersFile() {
  return `/*
  Content-Security-Policy: default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
`;
}

function buildSitemap(routes) {
  const urls = routes
    .map(
      (route) => `  <url>
    <loc>${SITE_ORIGIN}${route}</loc>
    <changefreq>weekly</changefreq>
  </url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

function buildRobotsTxt() {
  return `User-agent: *
Allow: /

Sitemap: ${SITE_ORIGIN}/sitemap.xml
`;
}

function main() {
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIST_DIR, 'assets'), { recursive: true });

  // Copy static assets
  fs.copyFileSync(path.join(__dirname, 'assets', 'site.css'), path.join(DIST_DIR, 'assets', 'site.css'));
  fs.copyFileSync(path.join(__dirname, 'assets', 'site.js'), path.join(DIST_DIR, 'assets', 'site.js'));

  const packages = loadPackages(ROOT_DIR);
  const snapshots = loadApiSnapshots(ROOT_DIR);
  const coreVersion = packages.find((p) => p.name === '@tgwrapper/core')?.version ?? '0.22.0';

  const pages = [
    {
      outFile: 'index.html',
      route: '/',
      eyebrow: 'Serverless-First Telegram Bot Framework',
      title: 'Production Telegram Bots in TypeScript',
      description:
        'Zero-dependency Telegram Bot API 10.x framework with atomic CAS sessions, distributed rate limiting, observability, TMA, and Telegram Stars.',
      breadcrumbs: [{ label: 'Overview', href: '/' }],
      isHome: true,
      contentHtml: buildHomePage(packages),
    },
    {
      outFile: 'quick-start/index.html',
      route: '/quick-start/',
      eyebrow: 'Getting Started',
      title: 'Quick Start (5 Minutes)',
      description:
        'Bootstrap a new bot with @tgwrapper/create and choose standard-bot, support-bot, or migration starters.',
      breadcrumbs: [
        { label: 'Overview', href: '/' },
        { label: 'Quick Start', href: '/quick-start/' },
      ],
      contentHtml: buildQuickStartPage(),
    },
    {
      outFile: 'guides/webhook-serverless/index.html',
      route: '/guides/webhook-serverless/',
      eyebrow: 'Production Guide',
      title: 'Webhook Mode & Serverless Deployment',
      description:
        'Deploy stateless bots to Cloudflare Workers, AWS Lambda, and Node.js with timing-safe secret_token validation and 429 retry/backoff.',
      breadcrumbs: [
        { label: 'Overview', href: '/' },
        { label: 'Webhook & Serverless', href: '/guides/webhook-serverless/' },
      ],
      contentHtml: buildWebhookServerlessPage(),
    },
    {
      outFile: 'guides/redis/index.html',
      route: '/guides/redis/',
      eyebrow: 'Production Guide',
      title: 'Redis Adapter (@tgwrapper/adapter-redis)',
      description:
        'Distributed Compare-and-Swap (CAS) session storage and sliding-window rate limiting without in-memory state.',
      breadcrumbs: [
        { label: 'Overview', href: '/' },
        { label: 'Redis Adapter', href: '/guides/redis/' },
      ],
      contentHtml: buildRedisPage(),
    },
    {
      outFile: 'guides/observability/index.html',
      route: '/guides/observability/',
      eyebrow: 'Production Guide',
      title: 'Observability (@tgwrapper/observability)',
      description:
        'Structured JSON logs, in-process metrics, AsyncLocalStorage trace correlation, and OpenTelemetry spans.',
      breadcrumbs: [
        { label: 'Overview', href: '/' },
        { label: 'Observability', href: '/guides/observability/' },
      ],
      contentHtml: buildObservabilityPage(),
    },
    {
      outFile: 'guides/migration/index.html',
      route: '/guides/migration/',
      eyebrow: 'Production Guide',
      title: 'Migration Guide (@tgwrapper/starter-migration)',
      description:
        'Migrate incrementally from Telegraf, grammY, node-telegram-bot-api, or python-telegram-bot with side-by-side blueprints.',
      breadcrumbs: [
        { label: 'Overview', href: '/' },
        { label: 'Migration', href: '/guides/migration/' },
      ],
      contentHtml: buildMigrationPage(),
    },
    {
      outFile: 'guides/tma-stars/index.html',
      route: '/guides/tma-stars/',
      eyebrow: 'Production Guide',
      title: 'Telegram Mini Apps & Telegram Stars',
      description:
        'Authenticate TMA initData with HMAC-SHA256 and issue native Telegram Stars (XTR) invoices using @tgwrapper/core/tma and @tgwrapper/core/payments.',
      breadcrumbs: [
        { label: 'Overview', href: '/' },
        { label: 'Mini Apps & Stars', href: '/guides/tma-stars/' },
      ],
      contentHtml: buildTmaStarsPage(),
    },
    {
      outFile: 'api/index.html',
      route: '/api/',
      eyebrow: 'Reference',
      title: 'API Reference',
      description:
        'Exported runtime symbols and TypeScript types synchronized from @tgwrapper/core, @tgwrapper/core/tma, and @tgwrapper/core/payments.',
      breadcrumbs: [
        { label: 'Overview', href: '/' },
        { label: 'API Reference', href: '/api/' },
      ],
      contentHtml: buildApiReferencePage(packages, snapshots),
    },
  ];

  for (const page of pages) {
    const html = renderPage({ ...page, coreVersion });
    writeOut(page.outFile, html);
  }

  // 404.html
  writeOut(
    '404.html',
    renderPage({
      route: '/404.html',
      eyebrow: '404',
      title: 'Page Not Found',
      description: 'The requested documentation page does not exist.',
      contentHtml:
        '<p>Return to the <a href="/">TGWrapper Overview</a>, jump to the <a href="/quick-start/">5-Minute Quick Start</a>, or browse the <a href="/api/">API Reference</a>.</p>',
      breadcrumbs: [],
      coreVersion,
      isNotFound: true,
    }),
  );

  writeOut('llms.txt', buildLlmsTxt(packages, snapshots));
  writeOut('_headers', buildHeadersFile());
  writeOut('sitemap.xml', buildSitemap(pages.map((p) => p.route)));
  writeOut('robots.txt', buildRobotsTxt());

  console.log(`Built ${pages.length} pages + 404.html, llms.txt, _headers, sitemap.xml, robots.txt -> ${DIST_DIR}`);
}

main();
