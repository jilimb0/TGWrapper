import type { JsonObject, JsonValue } from '../types/core.js';

const MAX_DEPTH = 8;
const SECRET_KEY =
  /(token|authorization|api[_-]?key|secret|password|initdata|cookie|cvv|^otp|[_-]otp|otp[_-]?code)/i;
const PERSONAL_KEY = /(phone|email|card|(?<!con)text|message)/i;
/** Ids are digits too: under these keys they are not treated as phone or card numbers. */
const ID_KEY = /(?:^|_)(?:ids?|tenant)$|Ids?$/;
const DATE_OR_UUID =
  /^(?:\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i;

export function redactSensitiveData(data: JsonObject, depth = 0): JsonObject {
  const out: JsonObject = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      out[key] = isSecret(key, value) ? '[REDACTED]' : redactValue(key, value, depth);
    }
  }
  return out;
}

function isSecret(key: string, value: JsonValue): boolean {
  const isTokenCount = typeof value === 'number' && /tokens/i.test(key);
  return SECRET_KEY.test(key) && !isTokenCount;
}

function redactValue(key: string, value: JsonValue, depth: number): JsonValue {
  if (typeof value === 'string') {
    if (PERSONAL_KEY.test(key)) {
      return maskSensitiveString(value);
    }
    return ID_KEY.test(key) || DATE_OR_UUID.test(value) ? scrubSecrets(value) : scrubString(value);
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

function scrubSecrets(value: string): string {
  return value
    .replace(/(?:bot)?\d{6,12}:[A-Za-z0-9_-]{30,}/g, 'bot[REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]');
}

function scrubString(value: string): string {
  return scrubSecrets(value)
    .replace(/\+?[0-9][0-9\-\s()]{6,}/g, '[REDACTED_PHONE]')
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, '[REDACTED_CARD]');
}

function maskSensitiveString(input: string): string {
  if (input.length <= 8) {
    return '[REDACTED]';
  }
  return `${input.slice(0, 2)}***${input.slice(-2)}`;
}
