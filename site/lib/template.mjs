import { escapeHtml } from './markdown.mjs';

export const SITE_ORIGIN = 'https://tgwrapper.ofmaos.com';
export const SITE_NAME = 'TGWrapper';
export const REPO_URL = 'https://github.com/jilimb0/TGWrapper';

export const NAV_SECTIONS = [
  {
    title: 'Getting Started',
    items: [
      { label: 'Overview', href: '/' },
      { label: 'Quick Start (5 min)', href: '/quick-start/' },
    ],
  },
  {
    title: 'Production Guides',
    items: [
      { label: 'Webhook & Serverless', href: '/guides/webhook-serverless/' },
      { label: 'Redis Adapter', href: '/guides/redis/' },
      { label: 'Observability', href: '/guides/observability/' },
      { label: 'Migration', href: '/guides/migration/' },
      { label: 'Mini Apps & Stars', href: '/guides/tma-stars/' },
    ],
  },
  {
    title: 'Reference',
    items: [
      { label: 'API Reference', href: '/api/' },
      { label: 'llms.txt (AI Agents)', href: '/llms.txt' },
    ],
  },
];

export const PAGE_ORDER = [
  { label: 'Overview', href: '/' },
  { label: 'Quick Start (5 min)', href: '/quick-start/' },
  { label: 'Webhook & Serverless', href: '/guides/webhook-serverless/' },
  { label: 'Redis Adapter', href: '/guides/redis/' },
  { label: 'Observability', href: '/guides/observability/' },
  { label: 'Migration', href: '/guides/migration/' },
  { label: 'Mini Apps & Stars', href: '/guides/tma-stars/' },
  { label: 'API Reference', href: '/api/' },
];

function buildJsonLd({ route, title, description, breadcrumbs, coreVersion, isHome, isNotFound }) {
  const canonicalUrl = `${SITE_ORIGIN}${route}`;
  const orgId = `${SITE_ORIGIN}/#organization`;
  const siteId = `${SITE_ORIGIN}/#website`;
  const softwareId = `${SITE_ORIGIN}/#software`;

  const graph = [
    {
      '@type': 'Organization',
      '@id': orgId,
      name: 'Ofmaos Studio',
      url: 'https://ofmaos.com',
      sameAs: [REPO_URL],
    },
    {
      '@type': 'WebSite',
      '@id': siteId,
      name: `${SITE_NAME} Documentation`,
      url: `${SITE_ORIGIN}/`,
      publisher: { '@id': orgId },
      inLanguage: 'en',
    },
    {
      '@type': 'SoftwareSourceCode',
      '@id': softwareId,
      name: '@tgwrapper/core',
      description: 'Serverless-first TypeScript Telegram Bot API framework with CAS sessions, observability, TMA, and Telegram Stars.',
      codeRepository: REPO_URL,
      programmingLanguage: 'TypeScript',
      runtimePlatform: 'Node.js >= 24.0, Cloudflare Workers, AWS Lambda',
      license: 'https://opensource.org/licenses/Apache-2.0',
      version: coreVersion,
      author: { '@id': orgId },
    },
  ];

  if (!isNotFound) {
    graph.push({
      '@type': isHome ? 'WebPage' : 'TechArticle',
      '@id': `${canonicalUrl}#page`,
      url: canonicalUrl,
      name: title,
      headline: title,
      description,
      isPartOf: { '@id': siteId },
      about: { '@id': softwareId },
      inLanguage: 'en',
    });

    if (breadcrumbs && breadcrumbs.length > 0) {
      graph.push({
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: breadcrumbs.map((crumb, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: crumb.label,
          item: `${SITE_ORIGIN}${crumb.href}`,
        })),
      });
    }
  }

  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
}

function renderSidebar(currentRoute) {
  return NAV_SECTIONS.map((section) => {
    const itemsHtml = section.items
      .map((item) => {
        const isCurrent = item.href === currentRoute;
        const currentAttr = isCurrent ? ' aria-current="page"' : '';
        return `<li><a href="${escapeHtml(item.href)}"${currentAttr}>${escapeHtml(item.label)}</a></li>`;
      })
      .join('');
    return [
      '<div class="nav-group">',
      `  <div class="nav-group-title">${escapeHtml(section.title)}</div>`,
      `  <ul>${itemsHtml}</ul>`,
      '</div>',
    ].join('\n');
  }).join('\n');
}

function renderPager(currentRoute) {
  const idx = PAGE_ORDER.findIndex((p) => p.href === currentRoute);
  if (idx === -1) return '';
  const prev = idx > 0 ? PAGE_ORDER[idx - 1] : null;
  const next = idx < PAGE_ORDER.length - 1 ? PAGE_ORDER[idx + 1] : null;
  if (!prev && !next) return '';

  const prevHtml = prev
    ? `<a class="pager-link pager-prev" href="${escapeHtml(prev.href)}"><span class="pager-label">Previous</span><span class="pager-title">${escapeHtml(prev.label)}</span></a>`
    : '<span></span>';
  const nextHtml = next
    ? `<a class="pager-link pager-next" href="${escapeHtml(next.href)}"><span class="pager-label">Next</span><span class="pager-title">${escapeHtml(next.label)}</span></a>`
    : '<span></span>';

  return `<nav class="pager" aria-label="Pagination">${prevHtml}${nextHtml}</nav>`;
}

export function renderPage({
  route,
  title,
  description,
  eyebrow = 'Documentation',
  contentHtml,
  breadcrumbs = [{ label: 'Overview', href: '/' }],
  coreVersion = '0.22.0',
  isHome = false,
  isNotFound = false,
}) {
  const fullTitle = isHome ? `${SITE_NAME} — ${title}` : `${title} · ${SITE_NAME}`;
  const canonicalUrl = `${SITE_ORIGIN}${route}`;
  const jsonLd = buildJsonLd({
    route,
    title: fullTitle,
    description,
    breadcrumbs,
    coreVersion,
    isHome,
    isNotFound,
  });

  const canonicalTag = isNotFound
    ? ''
    : `\n  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">`;
  const robotsTag = isNotFound
    ? '\n  <meta name="robots" content="noindex, nofollow">'
    : '';

  const breadcrumbHtml =
    !isHome && !isNotFound && breadcrumbs.length > 0
      ? `<nav class="breadcrumbs" aria-label="Breadcrumb">${breadcrumbs
          .map((b, i) =>
            i === breadcrumbs.length - 1
              ? `<span aria-current="page">${escapeHtml(b.label)}</span>`
              : `<a href="${escapeHtml(b.href)}">${escapeHtml(b.label)}</a>`,
          )
          .join('<span class="sep" aria-hidden="true">/</span>')}</nav>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}">${canonicalTag}${robotsTag}
  <meta property="og:type" content="${isHome ? 'website' : 'article'}">
  <meta property="og:title" content="${escapeHtml(fullTitle)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:site_name" content="${SITE_NAME}">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${escapeHtml(fullTitle)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <link rel="stylesheet" href="/assets/site.css">
  <script type="application/ld+json">${jsonLd}</script>
  <script defer src="/assets/site.js"></script>
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>

  <header class="site-header">
    <div class="header-inner">
      <div class="header-left">
        <button type="button" class="nav-toggle" data-nav-toggle aria-expanded="false" aria-controls="site-sidebar" aria-label="Toggle navigation">
          Menu
        </button>
        <a class="brand" href="/">
          <span class="brand-mark" aria-hidden="true">TG</span>
          <span class="brand-name">@tgwrapper</span>
          <span class="version-pill">v${escapeHtml(coreVersion)}</span>
        </a>
      </div>
      <nav class="header-links" aria-label="Primary links">
        <a href="/quick-start/">Quick Start</a>
        <a href="/api/">API</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
      </nav>
    </div>
  </header>

  <div class="shell">
    <aside id="site-sidebar" class="sidebar" aria-label="Documentation navigation">
      ${renderSidebar(route)}
    </aside>

    <main id="main" class="main">
      <article class="doc-article">
        ${breadcrumbHtml}
        <header class="doc-header">
          <div class="eyebrow">${escapeHtml(eyebrow)}</div>
          <h1>${escapeHtml(title)}</h1>
          <p class="lead">${escapeHtml(description)}</p>
        </header>
        <div class="doc-body">
          ${contentHtml}
        </div>
        ${isNotFound ? '' : renderPager(route)}
      </article>

      <footer class="site-footer">
        <div>
          <strong>@tgwrapper/core</strong> · Apache-2.0 · Node.js &gt;= 24.0 ·
          <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub</a> ·
          <a href="/llms.txt">llms.txt</a> ·
          <a href="https://ofmaos.com" target="_blank" rel="noopener noreferrer">Ofmaos Studio</a>
        </div>
      </footer>
    </main>
  </div>
</body>
</html>
`;
}
