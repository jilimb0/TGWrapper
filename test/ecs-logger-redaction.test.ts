import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EcsJsonLogger as PackageLogger } from '../packages/observability/src/index.js';
import { EcsJsonLogger as CoreLogger } from '../src/index.js';
import { createRuntimeHooks } from '../src/observability/runtime-hooks.js';
import type { JsonObject, RuntimeHooks } from '../src/types/core.js';

const SECRET = 'A'.repeat(35);

const loggers = [
  ['@tgwrapper/core', CoreLogger],
  ['@tgwrapper/observability', PackageLogger],
] as const;

describe.each(loggers)('EcsJsonLogger of %s', (_name, Logger) => {
  const logData = (data: JsonObject): Record<string, unknown> => {
    const lines: string[] = [];
    const logger = new Logger({ serviceName: 'svc' }, { write: (line) => lines.push(line) });
    logger.log({ timestamp: '2026-12-26T10:00:00Z', level: 'info', event: 'user.action', data });
    return JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
  };

  it('hides values stored under secret keys, whatever their type', () => {
    const out = logData({
      password: 'super-secret',
      authToken: 'abc',
      apiKey: 'sk-12345',
      sessionCookie: 'sid=1',
      cvv: 123,
      otp: 456789,
      otpCode: '456789',
    });
    for (const key of [
      'password',
      'authToken',
      'apiKey',
      'sessionCookie',
      'cvv',
      'otp',
      'otpCode',
    ]) {
      expect(out[`labels.${key}`], key).toBe('[REDACTED]');
    }
  });

  it('hides tokens and personal data inside other strings and nested data', () => {
    const line = JSON.stringify(
      logData({
        url: `https://api.telegram.org/bot123456789:${SECRET}/getMe`,
        phoneNumber: '+1234567890',
        nested: { list: ['alice@example.com'], token: SECRET },
      }),
    );
    expect(line).not.toContain(SECRET);
    expect(line).not.toContain('+1234567890');
    expect(line).not.toContain('alice@example.com');
  });

  it('keeps ids, dates and counters readable', () => {
    const data = {
      chatId: '123456789',
      group_id: '-1001234567890',
      tenant: '123456789',
      chargeId: 'stxABC_1234567890123',
      date: '2026-12-26',
      at: '2026-12-26T10:00:00.000Z',
      trace: '550e8400-e29b-41d4-a716-446655440000',
      tokensUsed: 1500,
      context: 'startup',
    };
    const out = logData(data);
    for (const [key, value] of Object.entries(data)) {
      expect(out[`labels.${key}`], key).toBe(value);
    }
  });

  it('still hides secrets and contacts next to those exceptions', () => {
    const out = logData({
      chatId: `123456789:${SECRET}`,
      userId: 'alice@example.com',
      note: 'call +995 555 12 34 56 or 79991234567',
      tokens: 'abc',
      phone_id: '79991234567',
      message: 'private text of the user',
    });
    const line = JSON.stringify(out);
    for (const leak of [SECRET, 'alice@', '555 12', '79991234567', 'abc', 'private text']) {
      expect(line, leak).not.toContain(leak);
    }
  });

  it('keeps the text of a handler error readable, without its secrets', async () => {
    const lines: string[] = [];
    const logger = new Logger({ serviceName: 'svc' }, { write: (line) => lines.push(line) });
    await createRuntimeHooks(logger).onError?.({
      updateType: 'message',
      tenantKey: '42',
      error: new Error(`Bad Request: chat not found, bot123456789:${SECRET}`),
    } as Parameters<NonNullable<RuntimeHooks['onError']>>[0]);
    const out = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(out['labels.error']).toBe('Bad Request: chat not found, bot[REDACTED]');
  });

  it('keeps harmless data and the record fields as they are', () => {
    const out = logData({ route: 'start', durationMs: 12, ok: true, footprint: 'small' });
    expect(out).toMatchObject({
      '@timestamp': '2026-12-26T10:00:00Z',
      message: 'user.action',
      'labels.route': 'start',
      'labels.durationMs': 12,
      'labels.ok': true,
      'labels.footprint': 'small',
    });
  });
});

it('core and @tgwrapper/observability redact by the same rules', () => {
  const rules = (path: string): string =>
    readFileSync(new URL(path, import.meta.url), 'utf8').replace(/^import .*\n/gm, '');
  expect(rules('../src/observability/redact.ts')).toBe(
    rules('../packages/observability/src/redact.ts'),
  );
});
