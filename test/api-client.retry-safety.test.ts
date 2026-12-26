import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../src/core/api-client.js';
import type { JsonObject } from '../src/types/core.js';

const RETRY = { maxRetries: 3, baseDelayMs: 0, maxDelayMs: 0 };
const okResponse = () => new Response('{"ok":true,"result":true}');

const setup = (attempts: Array<() => Response>) => {
  const fetchImpl = vi.fn(async () => {
    const attempt = attempts.shift() ?? okResponse;
    return attempt();
  });
  const client = new ApiClient({ token: 't', retry: RETRY, fetchImpl: fetchImpl as typeof fetch });
  return { client, fetchImpl };
};

const lostConnection = () => {
  throw new TypeError('fetch failed', {
    cause: Object.assign(new Error(), { code: 'ECONNRESET' }),
  });
};
const timedOut = () => {
  throw new DOMException('timed out', 'TimeoutError');
};
const neverConnected = (code: string) => () => {
  throw new TypeError('fetch failed', { cause: Object.assign(new Error(), { code }) });
};

describe('ApiClient retry safety', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['sendDocument', { chat_id: 1, document: new Blob(['x']) }],
    ['sendMessage', { chat_id: 1, text: 'x' }],
    ['sendGift', { user_id: 1, gift_id: 'g' }],
    ['refundStarPayment', { user_id: 1 }],
    ['createInvoiceLink', { title: 'x' }],
    ['someFutureMethod', {}],
  ])('does not repeat %s when the outcome is unknown', async (method, payload) => {
    for (const failure of [lostConnection, timedOut]) {
      const { client, fetchImpl } = setup([failure]);
      await expect(
        client.callApiUnsafe(method, payload as unknown as JsonObject),
      ).rejects.toMatchObject({ code: 'NETWORK_ERROR', retryable: false });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it.each([
    'getMe',
    'getUpdates',
    'setMyCommands',
    'deleteWebhook',
    'editMessageText',
    'sendChatAction',
  ])('still retries the idempotent %s', async (method) => {
    const { client, fetchImpl } = setup([lostConnection, timedOut]);
    await expect(client.callApiUnsafe(method, {})).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it.each(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'])(
    'still retries sendMessage when the request never left (%s)',
    async (code) => {
      const { client, fetchImpl } = setup([neverConnected(code)]);
      await expect(client.callApiUnsafe('sendMessage', {})).resolves.toBe(true);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    },
  );

  it('still retries sendMessage after a 429, which Telegram did not apply', async () => {
    const limited = () =>
      new Response('{"ok":false,"error_code":429,"parameters":{"retry_after":0}}', { status: 429 });
    const { client, fetchImpl } = setup([limited]);
    await expect(client.callApiUnsafe('sendMessage', {})).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('gives uploads a timeout that grows with their size', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const { client } = setup([]);
    const megabytes = (count: number) => new Blob([new Uint8Array(count * 1_000_000)]);

    await client.sendMessage(1, 'x');
    await client.sendDocument(1, megabytes(0));
    await client.sendDocument(1, megabytes(50));

    // 60 s, plus the transfer time at 1 Mbit/s.
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([10_000, 60_000, 460_000]);
  });

  describe('when a retry finds the change already applied', () => {
    const badRequest = (description: string) => () =>
      new Response(JSON.stringify({ ok: false, error_code: 400, description }), { status: 400 });
    const gone = badRequest('Bad Request: message to delete not found');
    const unchanged = badRequest(
      'Bad Request: message is not modified: specified new message content is the same',
    );
    const limited = () =>
      new Response('{"ok":false,"error_code":429,"parameters":{"retry_after":0}}', { status: 429 });
    const inline = { inline_message_id: 'i', text: 'x' };
    const inChat = { chat_id: 1, message_id: 2, text: 'x' };

    it.each([
      ['deleteMessage', { chat_id: 1, message_id: 2 }, [lostConnection, gone]],
      ['deleteMessage', { chat_id: 1, message_id: 2 }, [timedOut, limited, gone]],
      ['editMessageText', inline, [lostConnection, unchanged]],
    ])('%s resolves to true after an unknown outcome', async (method, payload, attempts) => {
      const { client } = setup([...attempts]);
      await expect(client.callApiUnsafe(method, payload)).resolves.toBe(true);
    });

    it.each([
      ['a first attempt', 'deleteMessage', {}, [gone]],
      ['a first inline edit', 'editMessageText', inline, [unchanged]],
      ['a retry after a 429', 'deleteMessage', {}, [limited, gone]],
      ['a retry of an unsent request', 'deleteMessage', {}, [neverConnected('ECONNREFUSED'), gone]],
      ['another error', 'deleteMessage', {}, [timedOut, badRequest("message can't be deleted")]],
      ['a chat edit, which returns a Message', 'editMessageText', inChat, [timedOut, unchanged]],
    ])('still rejects on %s', async (_name, method, payload, attempts) => {
      const { client } = setup([...attempts]);
      await expect(client.callApiUnsafe(method, payload)).rejects.toMatchObject({ errorCode: 400 });
    });
  });
});
