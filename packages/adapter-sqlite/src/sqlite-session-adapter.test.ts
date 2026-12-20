import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SqliteSessionAdapter } from './sqlite-session-adapter.js';

interface DemoSession {
  step: string;
  version: number;
}

describe('SqliteSessionAdapter', () => {
  it('supports set, get, getWithVersion, compareAndSet, and delete', async () => {
    const adapter = new SqliteSessionAdapter<DemoSession>({
      dbPath: ':memory:',
      tenantId: 't1',
      botId: 'b1',
    });

    expect(await adapter.get('chat-1')).toBeNull();

    const casCreate = await adapter.compareAndSet('chat-1', 0, { step: 'start', version: 1 });
    expect(casCreate.ok).toBe(true);
    expect(await adapter.getWithVersion('chat-1')).toEqual({
      value: { step: 'start', version: 1 },
      version: 1,
    });

    const casConflict = await adapter.compareAndSet('chat-1', 99, { step: 'bad', version: 2 });
    expect(casConflict.ok).toBe(false);
    expect(casConflict.current?.version).toBe(1);

    const casUpdate = await adapter.compareAndSet('chat-1', 1, { step: 'next', version: 2 });
    expect(casUpdate.ok).toBe(true);

    await adapter.delete('chat-1');
    expect(await adapter.get('chat-1')).toBeNull();
    adapter.close();
  });

  it('persists sessions on disk across adapter restarts', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgw-sqlite-'));
    const dbFile = path.join(tmpDir, 'sessions.db');

    try {
      const a1 = new SqliteSessionAdapter<DemoSession>({
        dbPath: dbFile,
        tenantId: 't1',
        botId: 'b1',
      });
      await a1.set('user-42', { step: 'checkout', version: 3 });
      a1.close();

      const a2 = new SqliteSessionAdapter<DemoSession>({
        dbPath: dbFile,
        tenantId: 't1',
        botId: 'b1',
      });
      expect(await a2.get('user-42')).toEqual({ step: 'checkout', version: 3 });
      a2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
