import fs from 'node:fs';
import path from 'node:path';

const REPO_BASE = 'https://github.com/jilimb0/TGWrapper/tree/main';

const FEATURED_PACKAGES = new Set([
  '@tgwrapper/core',
  '@tgwrapper/adapter-redis',
  '@tgwrapper/observability',
  '@tgwrapper/starter-standard-bot',
  '@tgwrapper/starter-support-bot',
  '@tgwrapper/starter-migration',
  '@tgwrapper/create',
]);

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function loadPackages(rootDir) {
  const packages = [];

  // 1. Core package (root)
  const rootPkg = readJson(path.join(rootDir, 'package.json'));
  packages.push({
    name: rootPkg.name,
    version: rootPkg.version,
    description: rootPkg.description,
    layer: 'library',
    featured: true,
    dir: '.',
    npmUrl: `https://www.npmjs.com/package/${rootPkg.name}`,
    githubUrl: 'https://github.com/jilimb0/TGWrapper',
    docsPath: '/api/',
  });

  // 2. Packages/*
  const packagesDir = path.join(rootDir, 'packages');
  for (const entry of fs.readdirSync(packagesDir).sort()) {
    const pkgPath = path.join(packagesDir, entry, 'package.json');
    if (!fs.existsSync(pkgPath)) continue;
    const pkg = readJson(pkgPath);
    if (pkg.private) continue;

    let docsPath = `https://github.com/jilimb0/TGWrapper/tree/main/packages/${entry}`;
    if (pkg.name === '@tgwrapper/adapter-redis') docsPath = '/guides/redis/';
    if (pkg.name === '@tgwrapper/observability') docsPath = '/guides/observability/';

    packages.push({
      name: pkg.name,
      version: pkg.version,
      description: pkg.description,
      layer: 'library',
      featured: FEATURED_PACKAGES.has(pkg.name),
      dir: `packages/${entry}`,
      npmUrl: `https://www.npmjs.com/package/${pkg.name}`,
      githubUrl: `${REPO_BASE}/packages/${entry}`,
      docsPath,
    });
  }

  // 3. Public starters & scaffolder in examples/*
  const examplesDir = path.join(rootDir, 'examples');
  for (const entry of fs.readdirSync(examplesDir).sort()) {
    const pkgPath = path.join(examplesDir, entry, 'package.json');
    if (!fs.existsSync(pkgPath)) continue;
    const pkg = readJson(pkgPath);
    if (pkg.private || !pkg.name?.startsWith('@tgwrapper/')) continue;

    const isScaffolder = pkg.name === '@tgwrapper/create';
    let docsPath = '/quick-start/';
    if (pkg.name === '@tgwrapper/starter-migration') docsPath = '/guides/migration/';

    packages.push({
      name: pkg.name,
      version: pkg.version,
      description: pkg.description,
      layer: isScaffolder ? 'scaffolder' : 'starter',
      featured: FEATURED_PACKAGES.has(pkg.name),
      dir: `examples/${entry}`,
      npmUrl: `https://www.npmjs.com/package/${pkg.name}`,
      githubUrl: `${REPO_BASE}/examples/${entry}`,
      docsPath,
    });
  }

  return packages;
}

function parseDtsExports(content) {
  const groups = new Map();
  const lines = content
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('export '));

  for (const line of lines) {
    // Handle `export * from './tma/index.js';`
    const starMatch = line.match(/^export\s+\*\s+from\s+['"]([^'"]+)['"];?$/);
    if (starMatch) {
      continue;
    }

    const match = line.match(/^export\s+(type\s+)?\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?$/);
    if (!match) continue;

    const isAllType = Boolean(match[1]);
    const rawSymbols = match[2]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const fromPath = match[3];
    const moduleKey = fromPath.replace(/^\.\//, '').replace(/\.js$/, '');

    if (!groups.has(moduleKey)) {
      groups.set(moduleKey, { module: moduleKey, values: [], types: [] });
    }
    const bucket = groups.get(moduleKey);

    for (const sym of rawSymbols) {
      if (isAllType || sym.startsWith('type ')) {
        bucket.types.push(sym.replace(/^type\s+/, '').trim());
      } else {
        bucket.values.push(sym);
      }
    }
  }

  return Array.from(groups.values());
}

export function loadApiSnapshots(rootDir) {
  const snapshotDir = path.join(rootDir, 'docs', 'api-snapshots');
  const entrypoints = [
    {
      importPath: '@tgwrapper/core',
      file: 'tgwrapper-index.d.ts',
      summary: 'Core client, router, FSM sessions, polling/webhook adapters, resilience guards, and testkit.',
    },
    {
      importPath: '@tgwrapper/core/tma',
      file: 'tgwrapper-tma.d.ts',
      summary: 'Telegram Mini Apps initData HMAC-SHA256 validation, framework middlewares (Hono, Express, Next.js), HTMLBubbles, and Widgets.',
    },
    {
      importPath: '@tgwrapper/core/payments',
      file: 'tgwrapper-payments.d.ts',
      summary: 'Telegram Stars (XTR) invoice links, pre-checkout middleware, gifts, and TON Connect signData verification.',
    },
  ];

  return entrypoints.map((ep) => {
    const raw = fs.readFileSync(path.join(snapshotDir, ep.file), 'utf8');
    return {
      ...ep,
      groups: parseDtsExports(raw),
    };
  });
}
