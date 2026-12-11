import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const repoRoot = resolve(process.cwd());
const targets = [
  {
    currentPath: resolve(repoRoot, 'dist/index.d.ts'),
    snapshotPath: resolve(repoRoot, 'docs/api-snapshots/tgwrapper-index.d.ts'),
  },
  {
    currentPath: resolve(repoRoot, 'dist/tma/index.d.ts'),
    snapshotPath: resolve(repoRoot, 'docs/api-snapshots/tgwrapper-tma.d.ts'),
  },
  {
    currentPath: resolve(repoRoot, 'dist/payments/index.d.ts'),
    snapshotPath: resolve(repoRoot, 'docs/api-snapshots/tgwrapper-payments.d.ts'),
  },
];

function normalize(content) {
  return content.replace(/\r\n/g, '\n').trim();
}

if (targets.some((t) => !existsSync(t.currentPath))) {
  const build = spawnSync('pnpm', ['build:esm'], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: process.env,
  });

  if (build.status !== 0 || targets.some((t) => !existsSync(t.currentPath))) {
    console.error('Failed to generate declaration files before snapshot check.');
    process.exit(build.status ?? 1);
  }
}

let mismatch = false;
for (const target of targets) {
  if (!existsSync(target.snapshotPath)) {
    console.error(`Missing API snapshot file: ${target.snapshotPath}`);
    mismatch = true;
    continue;
  }
  const current = normalize(readFileSync(target.currentPath, 'utf8'));
  const snapshot = normalize(readFileSync(target.snapshotPath, 'utf8'));
  if (current !== snapshot) {
    console.error('API snapshot mismatch detected.');
    console.error(`Current:  ${target.currentPath}`);
    console.error(`Snapshot: ${target.snapshotPath}`);
    mismatch = true;
  }
}

if (mismatch) {
  console.error('If the change is intended, update snapshots with: pnpm api:snapshot:update');
  process.exit(1);
}

console.log('API snapshot is up to date.');
