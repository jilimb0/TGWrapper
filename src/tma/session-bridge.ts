import { SessionConflictError } from '../core/errors.js';
import { createSessionKey, type TenantScope } from '../tenant/key-namespace.js';
import type { SessionStorage } from '../types/core.js';

const MAX_UPDATE_ATTEMPTS = 5;

export interface TmaSessionBridgeOptions {
  scope?: TenantScope;
}

export class TmaSessionBridge<TSession> {
  private readonly storage: SessionStorage<TSession>;
  private readonly scope: TenantScope;

  public constructor(storage: SessionStorage<TSession>, options?: TmaSessionBridgeOptions) {
    this.storage = storage;
    this.scope = options?.scope ?? { tenantId: 'default', botId: 'default' };
  }

  public getKey(userId: number | string): string {
    return createSessionKey(this.scope, String(userId));
  }

  public async getSession(userId: number | string): Promise<TSession | null> {
    return this.storage.get(this.getKey(userId));
  }

  public async setSession(userId: number | string, value: TSession): Promise<void> {
    await this.storage.set(this.getKey(userId), value);
  }

  /**
   * Updates the session with compare-and-set. `updater` runs again on fresh data after a conflict,
   * so it must have no side effects. The stored `version` is managed here.
   */
  public async updateSession(
    userId: number | string,
    updater: (current: TSession | null) => TSession,
  ): Promise<TSession> {
    const key = this.getKey(userId);
    for (let attempt = 1; attempt <= MAX_UPDATE_ATTEMPTS; attempt += 1) {
      const current = await this.storage.getWithVersion(key);
      const expected = current ? current.version : 0;
      const updated = { ...updater(current?.value ?? null), version: (expected ?? 0) + 1 };
      if ((await this.storage.compareAndSet(key, expected, updated)).ok) {
        return updated;
      }
    }
    throw new SessionConflictError(key);
  }

  public async deleteSession(userId: number | string): Promise<void> {
    await this.storage.delete(this.getKey(userId));
  }
}
