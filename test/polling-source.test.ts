import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../src/core/api-client.js';
import { CoreError } from '../src/core/errors.js';
import type { ApiClientOptions, ApiErrorEvent } from '../src/types/core.js';
import type { Update } from '../src/types/telegram.js';
import { PollingSource } from '../src/update-loop/polling.js';

type Reply = (body: string, status?: number) => void;
type Route = (payload: { timeout?: number }, reply: Reply, call: number) => void;

const ok = (result: unknown): string => JSON.stringify({ ok: true, result });

/** Fetch stub that answers when the route says so and otherwise only reacts to the abort signal. */
const createFetch = (routes: Record<string, Route>) => {
  const calls: Record<string, number> = {};
  const fetchImpl = ((url: string, init: RequestInit) => {
    const method = url.split('/').at(-1) ?? '';
    const call = (calls[method] ?? 0) + 1;
    calls[method] = call;
    return new Promise<Response>((resolve, reject) => {
      const signal = init.signal;
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      routes[method]?.(
        JSON.parse(String(init.body)) as { timeout?: number },
        (body, status = 200) => resolve(new Response(body, { status })),
        call,
      );
    });
  }) as typeof fetch;
  return { fetchImpl, calls };
};

/** Telegram with no updates: holds the request for the requested timeout, then returns []. */
const idlePoll: Route = (payload, reply) => {
  setTimeout(() => reply(ok([])), (payload.timeout ?? 0) * 1000);
};
const hang: Route = () => undefined;

const createClient = (fetchImpl: typeof fetch, options: Partial<ApiClientOptions> = {}) =>
  new ApiClient({ token: 'test', fetchImpl, ...options });

const track = (promise: Promise<void>) => {
  const state: { settled: 'pending' | 'resolved' | 'rejected'; error?: unknown } = {
    settled: 'pending',
  };
  void promise.then(
    () => {
      state.settled = 'resolved';
    },
    (error: unknown) => {
      state.settled = 'rejected';
      state.error = error;
    },
  );
  return state;
};

describe('PollingSource long polling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    // AbortSignal.timeout uses a native timer that fake timers do not control.
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('timed out', 'TimeoutError')), ms);
      return controller.signal;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('survives several idle rounds with the default options', async () => {
    const errors: ApiErrorEvent[] = [];
    const { fetchImpl, calls } = createFetch({ getUpdates: idlePoll });
    const source = new PollingSource(
      createClient(fetchImpl, {
        onApiError: (event) => {
          errors.push(event);
        },
      }),
    );
    const run = track(source.run(async () => undefined));

    await vi.advanceTimersByTimeAsync(5 * 30_000 + 1_000);

    expect(run.settled).toBe('pending');
    expect(errors).toEqual([]);
    expect(calls.getUpdates).toBe(6);
    await source.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(run.settled).toBe('resolved');
  });

  it('times out a hung poll after the long-poll window plus a margin and keeps polling', async () => {
    const errors: ApiErrorEvent[] = [];
    const received: number[] = [];
    const { fetchImpl } = createFetch({
      getUpdates: (payload, reply, call) => {
        if (call === 1) {
          return;
        }
        if (call === 2) {
          reply(ok([{ update_id: 7, message: { message_id: 1, date: Date.now() / 1000 } }]));
          return;
        }
        idlePoll(payload, reply, call);
      },
    });
    const source = new PollingSource(
      createClient(fetchImpl, {
        onApiError: (event) => {
          errors.push(event);
        },
      }),
      { dropPendingUpdates: false },
    );
    const run = track(
      source.run(async (update: Update) => {
        received.push(update.update_id);
      }),
    );

    await vi.advanceTimersByTimeAsync(39_900);
    expect(errors).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(errors).toHaveLength(1);
    expect(received).toEqual([7]);
    expect(run.settled).toBe('pending');
    await source.stop();
  });

  it('still times out an ordinary hung request after 10 seconds', async () => {
    const { fetchImpl } = createFetch({ sendMessage: hang });
    const client = createClient(fetchImpl, { retry: { maxRetries: 0 } });
    const call = track(client.sendMessage(1, 'x').then(() => undefined));

    await vi.advanceTimersByTimeAsync(9_900);
    expect(call.settled).toBe('pending');
    await vi.advanceTimersByTimeAsync(200);
    expect(call.settled).toBe('rejected');
    expect(call.error).toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('does not open the shared circuit breaker when polls are aborted', async () => {
    const { fetchImpl, calls } = createFetch({
      getUpdates: hang,
      sendMessage: (_payload, reply) => reply(ok({ message_id: 1 })),
    });
    const client = createClient(fetchImpl, { circuitBreaker: { failureThreshold: 2 } });
    const source = new PollingSource(client);
    const run = track(source.run(async () => undefined));

    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(calls.getUpdates).toBeGreaterThan(5);
    expect(run.settled).toBe('pending');
    await expect(client.sendMessage(1, 'x')).resolves.toEqual({ message_id: 1 });
    await source.stop();
  });

  it('does not wedge a half-open breaker when the probe is an aborted poll', async () => {
    const { fetchImpl } = createFetch({
      getUpdates: hang,
      sendMessage: (_payload, reply, call) => {
        if (call === 1) {
          throw new Error('network down');
        }
        reply(ok({ message_id: 1 }));
      },
    });
    const client = createClient(fetchImpl, {
      retry: { maxRetries: 0 },
      circuitBreaker: { failureThreshold: 1, cooldownMs: 1_000, halfOpenMaxRequests: 1 },
    });
    await expect(client.sendMessage(1, 'x')).rejects.toThrow('network down');
    await vi.advanceTimersByTimeAsync(1_000);

    const controller = new AbortController();
    const probe = track(
      client
        .callApi('getUpdates', { timeout: 30 }, { signal: controller.signal })
        .then(() => undefined),
    );
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(probe.settled).toBe('rejected');

    await expect(client.sendMessage(1, 'x')).resolves.toEqual({ message_id: 1 });
  });

  it.each(['stop', 'signal'] as const)('ends an in-flight idle poll at once on %s', async (how) => {
    const { fetchImpl, calls } = createFetch({ getUpdates: idlePoll });
    const controller = new AbortController();
    const errors: ApiErrorEvent[] = [];
    const client = createClient(fetchImpl, {
      onApiError: (event) => {
        errors.push(event);
      },
    });
    const source = new PollingSource(client, { signal: controller.signal });
    const run = track(source.run(async () => undefined));
    await vi.advanceTimersByTimeAsync(5_000);

    if (how === 'stop') {
      await source.stop();
    } else {
      controller.abort();
    }
    await vi.advanceTimersByTimeAsync(0);

    expect(run.settled).toBe('resolved');
    expect(calls.getUpdates).toBe(1);
    expect(errors).toEqual([]);
  });

  it('ends at once when stopped during a retry delay', async () => {
    const { fetchImpl, calls } = createFetch({
      getUpdates: (_payload, reply) =>
        reply(JSON.stringify({ ok: false, error_code: 429, parameters: { retry_after: 60 } }), 429),
    });
    const source = new PollingSource(createClient(fetchImpl));
    const run = track(source.run(async () => undefined));
    await vi.advanceTimersByTimeAsync(1_000);

    await source.stop();
    await vi.advanceTimersByTimeAsync(0);

    expect(run.settled).toBe('resolved');
    expect(calls.getUpdates).toBe(1);
  });

  it('backs off and recovers from an outage that outlasts the client retries', async () => {
    const { fetchImpl, calls } = createFetch({
      getUpdates: (payload, reply, call) => {
        if (call <= 6) {
          reply('<html>502 Bad Gateway</html>', 502);
          return;
        }
        idlePoll(payload, reply, call);
      },
    });
    const source = new PollingSource(createClient(fetchImpl));
    const run = track(source.run(async () => undefined));

    await vi.advanceTimersByTimeAsync(200);
    expect(calls.getUpdates).toBeLessThanOrEqual(2);
    await vi.advanceTimersByTimeAsync(120_000);

    expect(run.settled).toBe('pending');
    expect(calls.getUpdates).toBeGreaterThan(7);
    await source.stop();
  });

  it('still rejects on a permanent Telegram error', async () => {
    const { fetchImpl } = createFetch({
      getUpdates: (_payload, reply) =>
        reply(JSON.stringify({ ok: false, error_code: 401, description: 'Unauthorized' }), 401),
    });
    const run = track(new PollingSource(createClient(fetchImpl)).run(async () => undefined));
    await vi.advanceTimersByTimeAsync(0);
    expect(run.settled).toBe('rejected');
    expect(run.error).toBeInstanceOf(CoreError);
  });

  it('still rejects when the update handler throws', async () => {
    const { fetchImpl } = createFetch({
      getUpdates: (_payload, reply) =>
        reply(ok([{ update_id: 1, message: { message_id: 1, date: Date.now() / 1000 } }])),
    });
    const source = new PollingSource(createClient(fetchImpl), { dropPendingUpdates: false });
    const run = track(
      source.run(async () => {
        throw new Error('handler failed');
      }),
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(run.settled).toBe('rejected');
    expect(run.error).toMatchObject({ message: 'handler failed' });
  });
});
