import path from 'node:path';

const REPO_BLOB_BASE = 'https://github.com/jilimb0/TGWrapper/blob/main';

const INTERNAL_DOC_MAP = {
  'docs/QUICK_START.md': '/quick-start/',
  'docs/5_MINUTE_QUICK_START.md': '/quick-start/',
  'packages/adapter-redis/README.md': '/guides/redis/',
  'packages/observability/README.md': '/guides/observability/',
  'examples/serverless-webhook-starter/README.md': '/guides/webhook-serverless/',
  'examples/migration-starter/README.md': '/guides/migration/',
  'examples/tma-stars-starter/README.md': '/guides/tma-stars/',
  'README.md': '/',
};

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugify(text) {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function stripLeadingH1(markdown) {
  return markdown.replace(/^\s*#\s+[^\n]+\n+/, '');
}

export function resolveDocHref(rawHref, sourceDir = '') {
  if (!rawHref) return '#';
  const href = rawHref.trim();
  if (
    href.startsWith('http://') ||
    href.startsWith('https://') ||
    href.startsWith('mailto:') ||
    href.startsWith('#') ||
    href.startsWith('/')
  ) {
    return href;
  }

  const [filePart, hashPart] = href.split('#');
  const joined = path.posix.normalize(path.posix.join(sourceDir || '.', filePart || ''));
  const cleanJoined = joined.replace(/^\.\//, '');

  if (INTERNAL_DOC_MAP[cleanJoined]) {
    return hashPart ? `${INTERNAL_DOC_MAP[cleanJoined]}#${hashPart}` : INTERNAL_DOC_MAP[cleanJoined];
  }

  const suffix = hashPart ? `#${hashPart}` : '';
  return `${REPO_BLOB_BASE}/${cleanJoined}${suffix}`;
}

function renderSafeInline(rawText, sourceDir) {
  // 1. Extract inline code spans first
  const tokens = [];
  const pushToken = (html) => {
    const id = tokens.length;
    tokens.push(html);
    return `\u0001TOK${id}\u0001`;
  };

  let s = rawText.replace(/`([^`]+)`/g, (_m, code) =>
    pushToken(`<code>${escapeHtml(code)}</code>`),
  );

  // 2. Extract linked badges [![alt](img)](url) -> plain link
  s = s.replace(/\[!\[([^\]]*)\]\([^)]+\)\]\(([^)]+)\)/g, (_m, alt, href) => {
    const resolved = resolveDocHref(href, sourceDir);
    const label = escapeHtml(alt.trim() || 'Link');
    const isExternal = resolved.startsWith('http://') || resolved.startsWith('https://');
    const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return pushToken(`<a class="badge" href="${escapeHtml(resolved)}"${attrs}>${label}</a>`);
  });

  // 3. Extract standalone images ![alt](src) -> badge or empty (no external CDN img!)
  s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt) => {
    const label = alt.trim();
    return label ? pushToken(`<span class="badge">${escapeHtml(label)}</span>`) : '';
  });

  // 4. Extract markdown links [label](href)
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, href) => {
    const resolved = resolveDocHref(href, sourceDir);
    const isExternal = resolved.startsWith('http://') || resolved.startsWith('https://');
    const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    const inner = escapeHtml(label)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
    const restoredInner = inner.replace(/\u0001TOK(\d+)\u0001/g, (_m2, idx) => tokens[Number(idx)] ?? '');
    return pushToken(`<a href="${escapeHtml(resolved)}"${attrs}>${restoredInner}</a>`);
  });

  // 5. Escape all remaining raw text
  s = escapeHtml(s);

  // 6. Bold & italic on escaped text
  s = s
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');

  // 7. Restore tokens
  return s.replace(/\u0001TOK(\d+)\u0001/g, (_m, idx) => tokens[Number(idx)] ?? '');
}

function isTableSeparator(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed);
}

function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '`') inCode = !inCode;
    if (ch === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

export function renderCodeBlock(code, lang = '') {
  const cleanLang = lang.trim() || 'text';
  return [
    '<div class="code-block">',
    '  <div class="code-header">',
    `    <span class="code-lang">${escapeHtml(cleanLang)}</span>`,
    '    <button type="button" class="copy-btn" data-copy-code>Copy</button>',
    '  </div>',
    `  <pre><code class="language-${escapeHtml(cleanLang)}">${escapeHtml(code)}</code></pre>`,
    '</div>',
  ].join('\n');
}

export function renderMarkdown(markdown, options = {}) {
  const { sourceDir = '', skipFirstH1 = false } = options;
  const input = skipFirstH1 ? stripLeadingH1(markdown) : markdown;
  const lines = input.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  const usedSlugs = new Map();

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^```([\w-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'text';
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].match(/^```\s*$/)) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      out.push(renderCodeBlock(codeLines.join('\n'), lang));
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:---+|===+|\*\*\*+)\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawHeading = headingMatch[2];
      let slug = slugify(rawHeading) || 'section';
      const count = usedSlugs.get(slug) ?? 0;
      usedSlugs.set(slug, count + 1);
      if (count > 0) slug = `${slug}-${count + 1}`;
      out.push(`<h${level} id="${escapeHtml(slug)}">${renderSafeInline(rawHeading, sourceDir)}</h${level}>`);
      i++;
      continue;
    }

    // GFM Table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderSafeInline(h, sourceDir)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map(
          (row) =>
            `<tr>${headers.map((_h, idx) => `<td>${renderSafeInline(row[idx] ?? '', sourceDir)}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody>`;
      out.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Blockquote
    if (line.trimStart().startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const innerHtml = renderMarkdown(quoteLines.join('\n'), { sourceDir });
      out.push(`<blockquote>${innerHtml}</blockquote>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      out.push(
        `<ul>${items.map((item) => `<li>${renderSafeInline(item, sourceDir)}</li>`).join('')}</ul>`,
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      out.push(
        `<ol>${items.map((item) => `<li>${renderSafeInline(item, sourceDir)}</li>`).join('')}</ol>`,
      );
      continue;
    }

    // Paragraph (consume until blank or block start)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].match(/^```/) &&
      !lines[i].match(/^#{1,4}\s+/) &&
      !lines[i].trimStart().startsWith('>') &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^\s*(?:---+|===+|\*\*\*+)\s*$/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      out.push(`<p>${renderSafeInline(paraLines.join(' '), sourceDir)}</p>`);
    }
  }

  return out.join('\n');
}
