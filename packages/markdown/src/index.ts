const MARKDOWN_V2_SPECIAL_RE = /([\\_*[\]()~`>#+\-=|{}.!])/g;
const CODE_ESCAPE_RE = /([\\`])/g;
const LINK_URL_ESCAPE_RE = /([\\)])/g;

export function escapeMarkdownV2(text: string): string {
  return text.replace(MARKDOWN_V2_SPECIAL_RE, '\\$1');
}

export function escapeCode(text: string): string {
  return text.replace(CODE_ESCAPE_RE, '\\$1');
}

export function escapeLinkUrl(url: string): string {
  return url.replace(LINK_URL_ESCAPE_RE, '\\$1');
}

export function bold(text: string): string {
  return `*${escapeMarkdownV2(text)}*`;
}

export function italic(text: string): string {
  return `_${escapeMarkdownV2(text)}_`;
}

export function underline(text: string): string {
  return `__${escapeMarkdownV2(text)}__`;
}

export function strikethrough(text: string): string {
  return `~${escapeMarkdownV2(text)}~`;
}

export function spoiler(text: string): string {
  return `||${escapeMarkdownV2(text)}||`;
}

export function inlineCode(text: string): string {
  return `\`${escapeCode(text)}\``;
}

export function codeBlock(code: string, language = ''): string {
  const safeLang = language.replace(/[^a-zA-Z0-9_-]/g, '');
  return `\`\`\`${safeLang}\n${escapeCode(code)}\n\`\`\``;
}

export function link(label: string, url: string): string {
  return `[${escapeMarkdownV2(label)}](${escapeLinkUrl(url)})`;
}

export function quote(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `>${escapeMarkdownV2(line)}`)
    .join('\n');
}
