import { describe, expect, it } from 'vitest';
import {
  bold,
  codeBlock,
  escapeCode,
  escapeLinkUrl,
  escapeMarkdownV2,
  inlineCode,
  italic,
  link,
  quote,
  spoiler,
  strikethrough,
  underline,
} from './index.js';

describe('@tgwrapper/markdown', () => {
  it('escapes all 18 Telegram MarkdownV2 reserved characters and backslash', () => {
    const raw = '\\_*[]()~`>#+-=|{}.!';
    const escaped = escapeMarkdownV2(raw);
    expect(escaped).toBe('\\\\\\_\\*\\[\\]\\(\\)\\~\\`\\>\\#\\+\\-\\=\\|\\{\\}\\.\\!');
  });

  it('escapes code and link URLs according to Telegram MarkdownV2 rules', () => {
    expect(escapeCode('const a = `x\\y`;')).toBe('const a = \\`x\\\\y\\`;');
    expect(escapeLinkUrl('https://example.com/a(b)\\c')).toBe('https://example.com/a(b\\)\\\\c');
    expect(inlineCode('a`b')).toBe('`a\\`b`');
    expect(codeBlock('let x = 1;', 'ts')).toBe('```ts\nlet x = 1;\n```');
  });

  it('composes formatted MarkdownV2 spans safely', () => {
    expect(bold('Order #10.5!')).toBe('*Order \\#10\\.5\\!*');
    expect(italic('hi_there')).toBe('_hi\\_there_');
    expect(underline('u.1')).toBe('__u\\.1__');
    expect(strikethrough('old-price')).toBe('~old\\-price~');
    expect(spoiler('secret!')).toBe('||secret\\!||');
    expect(link('Open (site)', 'https://example.com/x(1)')).toBe(
      '[Open \\(site\\)](https://example.com/x(1\\))',
    );
    expect(quote('Line 1.\nLine 2!')).toBe('>Line 1\\.\n>Line 2\\!');
  });
});
