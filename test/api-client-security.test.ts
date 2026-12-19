import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiClient } from '../src/core/api-client.js';

test('ApiClient passes AbortSignal.timeout and redacts bot token from network errors', async () => {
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

  await assert.rejects(
    () => client.callApiUnsafe('getMe', {}),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.equal(err.message.includes(secretToken), false);
      assert.equal(err.message.includes('[REDACTED]'), true);
      return true;
    },
  );

  assert.ok(capturedSignal instanceof AbortSignal);
});
