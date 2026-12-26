import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../src/core/api-client.js';
import type { JsonObject } from '../src/types/core.js';

const okResponse = () => new Response('{"ok":true,"result":true}');
const limited = (retryAfter: number) => () =>
  new Response(
    JSON.stringify({ ok: false, error_code: 429, parameters: { retry_after: retryAfter } }),
    { status: 429 },
  );
const badGatewayHtml = () => new Response('<html>502</html>', { status: 502 });
const serverError = () =>
  new Response('{"ok":false,"error_code":500,"description":"Internal"}', { status: 500 });

const setup = (attempts: Array<() => Response>, retry: Record<string, number> = {}) => {
  const bodies: unknown[] = [];
  const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
    bodies.push(init?.body);
    return (attempts.shift() ?? okResponse)();
  });
  const client = new ApiClient({
    token: 't',
    retry: { maxRetries: 3, baseDelayMs: 0, maxDelayMs: 0, ...retry },
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  return { client, fetchImpl, bodies };
};

describe('ApiClient retry policy', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('sends the whole stream again when the first try was rejected with 429', async () => {
    const { client, bodies } = setup([limited(0)]);
    async function* stream() {
      yield 'hello ';
      yield 'world';
    }
    await client.sendDocument(1, stream());

    const sent = await Promise.all(
      bodies.map((body) => ((body as FormData).get('document') as Blob).text()),
    );
    expect(sent).toEqual(['hello world', 'hello world']);
  });

  it('gives Telegram time to download files sent by URL', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const { client } = setup([]);
    const url = 'https://example.com/a.pdf';

    await client.callApiUnsafe('sendDocument', { chat_id: 1, document: url });
    await client.callApiUnsafe('sendMediaGroup', {
      chat_id: 1,
      media: [{ type: 'photo', media: url }],
    });
    await client.callApiUnsafe('sendDocument', { chat_id: 1, document: 'stored-file-id' });
    await client.callApiUnsafe('sendMessage', { chat_id: 1, text: url });
    await client.callApiUnsafe('setWebhook', { url });

    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([
      60_000, 60_000, 10_000, 10_000, 10_000,
    ]);
  });

  it.each([
    ['an HTML 502', badGatewayHtml],
    ['a JSON 500', serverError],
  ])('retries an idempotent method after %s', async (_name, failure) => {
    const { client, fetchImpl } = setup([failure]);
    await expect(client.callApiUnsafe('getMe', {})).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['an HTML 502', badGatewayHtml],
    ['a JSON 500', serverError],
  ])('does not repeat sendMessage after %s', async (_name, failure) => {
    const { client, fetchImpl } = setup([failure]);
    await expect(client.callApiUnsafe('sendMessage', {})).rejects.toThrow();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('treats a delete as done when a 502 hid the first answer', async () => {
    const gone = () =>
      new Response(
        '{"ok":false,"error_code":400,"description":"Bad Request: message to delete not found"}',
      );
    const { client } = setup([serverError, gone]);
    const payload: JsonObject = { chat_id: 1, message_id: 2 };
    await expect(client.callApiUnsafe('deleteMessage', payload)).resolves.toBe(true);
  });

  it('rejects at once when Telegram asks for a longer pause than allowed', async () => {
    const { client, fetchImpl } = setup([limited(31)]);
    await expect(client.callApiUnsafe('sendMessage', {})).rejects.toMatchObject({
      errorCode: 429,
      parameters: { retry_after: 31 },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('waits for a longer retry_after when maxRetryAfterMs allows it', async () => {
    vi.useFakeTimers();
    const { client, fetchImpl } = setup([limited(31)], { maxRetryAfterMs: 60_000 });
    const pending = client.callApiUnsafe('sendMessage', {});
    await vi.advanceTimersByTimeAsync(30_900);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    await expect(pending).resolves.toBe(true);
  });

  it('uses full jitter for the backoff', async () => {
    const delays: number[] = [];
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.5);
    const client = new ApiClient({
      token: 't',
      retry: { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 100 },
      fetchImpl: (async () => serverError()) as unknown as typeof fetch,
      onApiError: ({ retrying, retryDelayMs }) => {
        if (retrying) delays.push(retryDelayMs);
      },
    });
    await expect(client.callApiUnsafe('getMe', {})).rejects.toThrow();
    expect(delays).toEqual([0, 10]);
  });
});
