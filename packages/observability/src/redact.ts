import type { JsonObject, JsonValue } from './types.js';

const MAX_DEPTH = 8;
const SECRET_KEY = /(token|authorization|api[_-]?key|secret|password|initdata)/i;
const PERSONAL_KEY = /(phone|email|card|text|message)/i;

export function redactSensitiveData(data: JsonObject, depth = 0): JsonObject {
  const out: JsonObject = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      out[key] = SECRET_KEY.test(key) ? '[REDACTED]' : redactValue(key, value, depth);
    }
  }
  return out;
}

function redactValue(key: string, value: JsonValue, depth: number): JsonValue {
  if (typeof value === 'string') {
    return PERSONAL_KEY.test(key) ? maskSensitiveString(value) : scrubString(value);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (depth >= MAX_DEPTH) {
    return '[REDACTED]';
  }
  return Array.isArray(value)
    ? value.map((item) => redactValue(key, item, depth + 1))
    : redactSensitiveData(value, depth + 1);
}

function scrubString(value: string): string {
  return value
    .replace(/(?:bot)?\d{6,12}:[A-Za-z0-9_-]{30,}/g, 'bot[REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/\+?[0-9][0-9\-\s()]{6,}/g, '[REDACTED_PHONE]')
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, '[REDACTED_CARD]');
}

function maskSensitiveString(input: string): string {
  if (input.length <= 8) {
    return '[REDACTED]';
  }
  return `${input.slice(0, 2)}***${input.slice(-2)}`;
}
