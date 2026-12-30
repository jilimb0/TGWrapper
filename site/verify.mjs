import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const SITE_ORIGIN = 'https://tgwrapper.ofmaos.com';

const EXPECTED_FILES = [
  'index.html',
  'quick-start/index.html',
  'guides/webhook-serverless/index.html',
  'guides/redis/index.html',
  'guides/observability/index.html',
  'guides/migration/index.html',
  'guides/tma-stars/index.html',
  'api/index.html',
  '404.html',
  'llms.txt',
  'sitemap.xml',
  'robots.txt',
  '_headers',
  'assets/site.css',
  'assets/site.js',
];

function collectHtmlFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectHtmlFiles(full));
    } else if (entry.name.endsWith('.html')) {
      out.push(full);
    }
  }
  return out;
}

function resolveInternalHref(href) {
  const clean = href.split('#')[0].split('?')[0];
  if (!clean || clean === '/') return path.join(DIST_DIR, 'index.html');
  const trimmed = clean.replace(/^\/+/, '');
  const direct = path.join(DIST_DIR, trimmed);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  const asIndex = path.join(DIST_DIR, trimmed, 'index.html');
  return asIndex;
}

function main() {
  const errors = [];

  for (const rel of EXPECTED_FILES) {
    const full = path.join(DIST_DIR, rel);
    if (!fs.existsSync(full)) {
      errors.push(`Missing expected output file: ${rel}`);
    }
  }

  const htmlFiles = fs.existsSync(DIST_DIR) ? collectHtmlFiles(DIST_DIR) : [];
  for (const file of htmlFiles) {
    const rel = path.relative(DIST_DIR, file);
    const html = fs.readFileSync(file, 'utf8');

    if (html.includes('@jilimb0/tgwrapper')) {
      errors.push(`${rel}: contains legacy @jilimb0/tgwrapper reference`);
    }

    if (rel !== '404.html') {
      const expectedRoute = rel === 'index.html' ? '/' : `/${rel.replace(/index\.html$/, '')}`;
      const expectedCanonical = `<link rel="canonical" href="${SITE_ORIGIN}${expectedRoute}">`;
      if (!html.includes(expectedCanonical)) {
        errors.push(`${rel}: missing or mismatched canonical tag (expected ${expectedCanonical})`);
      }
    }

    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    if (!ldMatch) {
      errors.push(`${rel}: missing JSON-LD script`);
    } else {
      try {
        const parsed = JSON.parse(ldMatch[1]);
        if (!Array.isArray(parsed['@graph']) || parsed['@graph'].length === 0) {
          errors.push(`${rel}: JSON-LD missing non-empty @graph`);
        }
      } catch (err) {
        errors.push(`${rel}: invalid JSON-LD (${err.message})`);
      }
    }

    // Ensure zero external scripts, stylesheets, or images (ignore rel="canonical")
    const externalAssetMatches = [
      ...html.matchAll(/<(?:script|link|img)\b[^>]+(?:src|href)=["']https?:\/\/[^>]+>/gi),
    ]
      .map((m) => m[0])
      .filter((tag) => !/^<link\s+rel=["']canonical["']/i.test(tag));
    if (externalAssetMatches.length > 0) {
      errors.push(`${rel}: external asset/CDN detected: ${externalAssetMatches.join(', ')}`);
    }

    // Check internal links
    const hrefMatches = [...html.matchAll(/href="(\/[^"]*)"/g)];
    for (const m of hrefMatches) {
      const target = resolveInternalHref(m[1]);
      if (!fs.existsSync(target)) {
        errors.push(`${rel}: broken internal link "${m[1]}" -> ${path.relative(DIST_DIR, target)}`);
      }
    }
  }

  // Verify _headers
  const headersPath = path.join(DIST_DIR, '_headers');
  if (fs.existsSync(headersPath)) {
    const headers = fs.readFileSync(headersPath, 'utf8');
    for (const required of [
      "frame-ancestors 'none'",
      'X-Content-Type-Options: nosniff',
      'Referrer-Policy: no-referrer',
    ]) {
      if (!headers.includes(required)) {
        errors.push(`_headers missing required directive: ${required}`);
      }
    }
  }

  // Verify llms.txt
  const llmsPath = path.join(DIST_DIR, 'llms.txt');
  if (fs.existsSync(llmsPath)) {
    const llms = fs.readFileSync(llmsPath, 'utf8');
    if (llms.includes('@jilimb0/tgwrapper')) {
      errors.push('llms.txt contains legacy @jilimb0/tgwrapper reference');
    }
    for (const required of [
      SITE_ORIGIN,
      '@tgwrapper/core',
      '@tgwrapper/create',
      '@tgwrapper/adapter-redis',
      '@tgwrapper/observability',
      '@tgwrapper/starter-migration',
      '@tgwrapper/core/tma',
      '@tgwrapper/core/payments',
    ]) {
      if (!llms.includes(required)) {
        errors.push(`llms.txt missing required token: ${required}`);
      }
    }
  }

  if (errors.length > 0) {
    console.error('Site verification failed:');
    for (const e of errors) console.error(` - ${e}`);
    process.exit(1);
  }

  console.log(`Site verification passed (${htmlFiles.length} HTML files, _headers, llms.txt, sitemap.xml, robots.txt).`);
}

main();
