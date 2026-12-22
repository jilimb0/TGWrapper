import { describe, expect, it } from 'vitest';
import { ApiClient } from '../src/core/api-client.js';

describe('ApiClient security', () => {
  it('passes AbortSignal.timeout and redacts bot token from network errors', async () => {
    const secretToken = '999999:ABC-SECRET-TOKEN';
    let capturedSignal: AbortSignal | undefined | null = null;

    const client = new ApiClient({
      token: secretToken,
      retry: { maxRetries: 0 },
      fetchImpl: async (_url, init) => {
        capturedSignal = init?.signal;
        throw new Error(`request to https://api.telegram.org/bot${secretToken}/getMe failed`);
      },
    });

    let caughtError: unknown;
    try {
      await client.callApiUnsafe('getMe', {});
    } catch (error: unknown) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(Error);
    if (caughtError instanceof Error) {
      expect(caughtError.message).not.toContain(secretToken);
      expect(caughtError.message).toContain('[REDACTED]');
    }
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
  });
});
