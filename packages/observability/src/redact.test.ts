import { describe, expect, it } from 'vitest';
import { redactSensitiveData } from './redact.js';
import type { JsonObject } from './types.js';

const SECRET = 'A'.repeat(35);
const URL_WITH_TOKEN = `https://api.telegram.org/bot123456789:${SECRET}/sendMessage`;

describe('redactSensitiveData', () => {
  it('redacts strings inside arrays, nested arrays too', () => {
    const out = redactSensitiveData({ args: [URL_WITH_TOKEN, ['user@example.com', 7]] });
    expect(out).toEqual({
      args: ['https://api.telegram.org/bot[REDACTED]/sendMessage', ['[REDACTED_EMAIL]', 7]],
    });
  });

  it('applies the rule of the key to the strings of its array', () => {
    expect(redactSensitiveData({ emails: ['someone@example.com'] })).toEqual({
      emails: ['so***om'],
    });
  });

  it('redacts a token without the bot prefix', () => {
    expect(redactSensitiveData({ value: `123456789:${SECRET}` })).toEqual({
      value: 'bot[REDACTED]',
    });
  });

  it('replaces what is nested too deep instead of passing it through', () => {
    let data: JsonObject = { url: URL_WITH_TOKEN };
    for (let i = 0; i < 12; i++) data = i % 2 ? { nested: data } : { nested: [data] };
    const text = JSON.stringify(redactSensitiveData(data));
    expect(text).not.toContain(SECRET);
    expect(text).toContain('[REDACTED]');
  });
});
