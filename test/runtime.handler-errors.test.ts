import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBotClient } from '../src/core/bot-client.js';
import { BoundedConcurrencyQueue } from '../src/guards/bounded-concurrency.js';
import { BotRuntime } from '../src/runtime/bot-runtime.js';
import type { UpdateSource } from '../src/types/core.js';
import type { Update } from '../src/types/telegram.js';

const threeUpdates: UpdateSource = {
  run: async (onUpdate) => {
    for (const update_id of [1, 2, 3]) await onUpdate({ update_id } as Update);
  },
  stop: async () => undefined,
};

const failOnFirst = () =>
  vi.fn(async (update: Update) => {
    if (update.update_id === 1) throw new Error('403 blocked');
  });

describe('BotRuntime handler errors', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps processing updates after a handler error and reports it', async () => {
    const handleUpdate = failOnFirst();
    const onError = vi.fn();
    const runtime = new BotRuntime(threeUpdates, { handleUpdate });
    runtime.onError(onError);
    await runtime.start();
    expect(handleUpdate).toHaveBeenCalledTimes(3);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('prints the error when nobody listens for it', async () => {
    const print = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await new BotRuntime(threeUpdates, { handleUpdate: failOnFirst() }).start();
    expect(print).toHaveBeenCalledTimes(1);
    expect(print.mock.calls[0]?.join(' ')).toContain('403 blocked');
  });

  it('lets an onError handler stop the runtime by throwing', async () => {
    const runtime = new BotRuntime(threeUpdates, { handleUpdate: failOnFirst() });
    runtime.onError((error) => {
      throw error;
    });
    await expect(runtime.start()).rejects.toThrow('403 blocked');
  });

  it('does not log a handler error as a queue overflow', async () => {
    const events: string[] = [];
    const runtime = new BotRuntime(
      threeUpdates,
      { handleUpdate: failOnFirst() },
      {
        concurrencyQueue: new BoundedConcurrencyQueue(1, 1),
        logger: { log: ({ event }) => events.push(event) },
      },
    );
    await runtime.start();
    expect(events).toEqual(['runtime_handler_error']);
  });

  it('prints the error of a bot client without an error listener', async () => {
    const print = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const bot = createBotClient({ token: 't', mode: 'webhook' });
    bot.on('update', () => {
      throw new Error('boom');
    });
    bot.ingest({ update_id: 1, message: { message_id: 1, date: 1, chat: { id: 1 } } });
    const started = bot.start();
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));

    const onError = vi.fn();
    bot.on('error', onError);
    bot.ingest({ update_id: 2, message: { message_id: 2, date: 1, chat: { id: 1 } } });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(print).toHaveBeenCalledTimes(1);
    await bot.stop();
    await started;
  });
});
