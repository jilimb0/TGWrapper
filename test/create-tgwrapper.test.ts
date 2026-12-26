import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

interface Manifest {
  version: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}

const repoRoot = resolve(import.meta.dirname, '..');
const binDir = join(repoRoot, 'examples/create-tgwrapper/bin');

const readManifest = (file: string): Manifest =>
  JSON.parse(readFileSync(file, 'utf8')) as Manifest;

describe('create-tgwrapper', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'create-tgwrapper-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    ['standard', 'standard-bot'],
    ['support', 'support-bot'],
    ['migration', 'migration-starter'],
  ])('gives a %s project the versions of its starter', (template, source) => {
    execFileSync(process.execPath, [join(binDir, 'create-tgwrapper.mjs'), 'app', '-t', template], {
      cwd: dir,
    });

    const created = readManifest(join(dir, 'app/package.json'));
    const starter = readManifest(join(repoRoot, 'examples', source, 'package.json'));
    const core = readManifest(join(repoRoot, 'package.json')).version;

    expect(Object.keys(created.dependencies)).toEqual(Object.keys(starter.dependencies));
    expect(created.dependencies['@tgwrapper/core']).toBe(`^${core}`);
    expect(created.dependencies.ioredis).toBe(starter.dependencies.ioredis);
    expect(created.devDependencies).toEqual(starter.devDependencies);
    expect(JSON.stringify(created)).not.toContain('workspace:');
  });

  it('uses the ranges of an installed starter as they are', () => {
    const scope = join(dir, 'node_modules/@tgwrapper');
    const starter = join(scope, 'starter-standard-bot');
    cpSync(binDir, join(scope, 'create/bin'), { recursive: true });
    mkdirSync(join(starter, 'src'), { recursive: true });
    writeFileSync(
      join(starter, 'package.json'),
      JSON.stringify({
        dependencies: { '@tgwrapper/core': '^9.8.7' },
        devDependencies: { tsx: '^4.0.0' },
      }),
    );

    execFileSync(
      process.execPath,
      [join(scope, 'create/bin/create-tgwrapper.mjs'), 'app', '-t', 'standard'],
      { cwd: dir },
    );

    const created = readManifest(join(dir, 'app/package.json'));
    expect(created.dependencies).toEqual({ '@tgwrapper/core': '^9.8.7' });
    expect(created.devDependencies).toEqual({ tsx: '^4.0.0' });
  });
});
