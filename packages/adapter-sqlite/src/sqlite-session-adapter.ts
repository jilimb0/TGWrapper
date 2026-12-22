import { DatabaseSync } from 'node:sqlite';
import type { CasResult, SessionStorage, SqliteAdapterOptions, VersionedValue } from './types.js';

interface SessionRow {
  value_json: string;
  version: number;
  expires_at_ms: number | null;
}

export class SqliteSessionAdapter<TSession extends { version: number }>
  implements SessionStorage<TSession>
{
  private readonly db: DatabaseSync;
  private readonly keyPrefix: string;
  private readonly ttlSeconds: number;

  public constructor(options: SqliteAdapterOptions) {
    this.db = new DatabaseSync(options.dbPath ?? ':memory:');
    this.keyPrefix = `framework:${options.tenantId}:${options.botId}:session`;
    this.ttlSeconds = options.ttlSeconds ?? 0;

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tg_sessions (
        full_key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        version INTEGER NOT NULL,
        expires_at_ms INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_tg_sessions_expires ON tg_sessions (expires_at_ms);
    `);
  }

  public async get(key: string): Promise<TSession | null> {
    const fullKey = this.fullKey(key);
    const row = this.db
      .prepare('SELECT value_json, version, expires_at_ms FROM tg_sessions WHERE full_key = ?')
      .get(fullKey) as SessionRow | undefined;

    if (!row) return null;
    if (row.expires_at_ms !== null && Date.now() >= row.expires_at_ms) {
      this.db.prepare('DELETE FROM tg_sessions WHERE full_key = ?').run(fullKey);
      return null;
    }

    return JSON.parse(row.value_json) as TSession;
  }

  public async set(key: string, value: TSession): Promise<void> {
    const fullKey = this.fullKey(key);
    const payload = JSON.stringify(value);
    const expiresAtMs = this.ttlSeconds > 0 ? Date.now() + this.ttlSeconds * 1000 : null;

    this.db
      .prepare(
        `INSERT INTO tg_sessions (full_key, value_json, version, expires_at_ms)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(full_key) DO UPDATE SET
           value_json = excluded.value_json,
           version = excluded.version,
           expires_at_ms = excluded.expires_at_ms`,
      )
      .run(fullKey, payload, value.version, expiresAtMs);
  }

  public async delete(key: string): Promise<void> {
    this.db.prepare('DELETE FROM tg_sessions WHERE full_key = ?').run(this.fullKey(key));
  }

  public async getWithVersion(key: string): Promise<VersionedValue<TSession> | null> {
    const value = await this.get(key);
    if (!value) return null;
    return { value, version: value.version };
  }

  public async compareAndSet(
    key: string,
    expectedVersion: number,
    nextValue: TSession,
  ): Promise<CasResult<TSession>> {
    const fullKey = this.fullKey(key);
    const now = Date.now();
    const expiresAtMs = this.ttlSeconds > 0 ? now + this.ttlSeconds * 1000 : null;
    const payload = JSON.stringify(nextValue);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db
        .prepare('SELECT value_json, version, expires_at_ms FROM tg_sessions WHERE full_key = ?')
        .get(fullKey) as SessionRow | undefined;

      const isExpired = row !== undefined && row.expires_at_ms !== null && now >= row.expires_at_ms;
      const activeRow = isExpired ? undefined : row;

      if (!activeRow) {
        if (expectedVersion !== 0) {
          this.db.exec('COMMIT');
          return { ok: false };
        }
        this.db
          .prepare(
            `INSERT INTO tg_sessions (full_key, value_json, version, expires_at_ms)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(full_key) DO UPDATE SET
               value_json = excluded.value_json,
               version = excluded.version,
               expires_at_ms = excluded.expires_at_ms`,
          )
          .run(fullKey, payload, nextValue.version, expiresAtMs);
        this.db.exec('COMMIT');
        return { ok: true };
      }

      if (activeRow.version !== expectedVersion) {
        const current = JSON.parse(activeRow.value_json) as TSession;
        this.db.exec('COMMIT');
        return {
          ok: false,
          current: {
            value: current,
            version: current.version,
          },
        };
      }

      this.db
        .prepare(
          'UPDATE tg_sessions SET value_json = ?, version = ?, expires_at_ms = ? WHERE full_key = ?',
        )
        .run(payload, nextValue.version, expiresAtMs, fullKey);
      this.db.exec('COMMIT');
      return { ok: true };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public close(): void {
    this.db.close();
  }

  private fullKey(key: string): string {
    return `${this.keyPrefix}:${key}`;
  }
}
