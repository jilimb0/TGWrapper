import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import {
  AwsLambdaHandler,
  NodeHttpHandler,
  type NodeLikeIncomingMessage,
  type NodeLikeServerResponse,
  WebhookHandler,
} from '../src/index.js';

const SECRET_HEADER = 'x-telegram-bot-api-secret-token';
const update = {
  update_id: 1,
  message: {
    message_id: 1,
    date: 1,
    chat: { id: 1, type: 'private' },
    text: 'Привіт 👋',
  },
};
const body = Buffer.from(JSON.stringify(update));

const setup = (secret = 'sec', maxBodyBytes?: number) => {
  const handleUpdate = vi.fn(async () => undefined);
  const webhook = new WebhookHandler({ handleUpdate }, { secretToken: 'sec' });
  const req = Object.assign(new EventEmitter(), {
    method: 'POST',
    headers: { [SECRET_HEADER]: secret },
  });
  const res = { statusCode: 0, setHeader: vi.fn(), end: vi.fn() };
  const handler = new NodeHttpHandler(
    webhook,
    maxBodyBytes === undefined ? undefined : { maxBodyBytes },
  );
  const done = handler.handle(
    req as unknown as NodeLikeIncomingMessage,
    res as NodeLikeServerResponse,
  );
  return { done, handleUpdate, req, res };
};

describe('webhook bodies', () => {
  it('keeps characters that are split between two chunks', async () => {
    const { done, handleUpdate, req, res } = setup();
    for (const byte of body) req.emit('data', Buffer.from([byte]));
    req.emit('end');
    await done;
    expect(res.statusCode).toBe(200);
    expect(handleUpdate).toHaveBeenCalledWith(update);
  });

  it('answers 401 without reading the body when the secret is wrong', async () => {
    const { done, req, res } = setup('wrong');
    expect(req.listenerCount('data')).toBe(0);
    await done;
    expect(res.statusCode).toBe(401);
  });

  it('answers 413 as soon as the body is too large', async () => {
    const { done, handleUpdate, req, res } = setup('sec', 10);
    req.emit('data', Buffer.alloc(11));
    await done;
    expect(res.statusCode).toBe(413);
    expect(handleUpdate).not.toHaveBeenCalled();
  });

  it('decodes a base64 Lambda body as UTF-8', async () => {
    const handleUpdate = vi.fn(async () => undefined);
    const webhook = new WebhookHandler({ handleUpdate }, { secretToken: 'sec' });
    const response = await new AwsLambdaHandler(webhook).handle({
      version: '2.0',
      routeKey: 'POST /',
      rawPath: '/',
      rawQueryString: '',
      headers: { [SECRET_HEADER]: 'sec' },
      requestContext: { http: { method: 'POST', path: '/' } },
      body: body.toString('base64'),
      isBase64Encoded: true,
    });
    expect(response.statusCode).toBe(200);
    expect(handleUpdate).toHaveBeenCalledWith(update);
  });
});
