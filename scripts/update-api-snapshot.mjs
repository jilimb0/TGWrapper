import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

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

for (const target of targets) {
  mkdirSync(dirname(target.snapshotPath), { recursive: true });
  copyFileSync(target.currentPath, target.snapshotPath);
  console.log(`Updated API snapshot: ${target.snapshotPath}`);
}
