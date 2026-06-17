// Shared layout, escaping, and formatting helpers.
// Imported by every view module. Has no runtime dependencies on the API
// — the views call the api-client themselves and pass values in.

export type Cardinality = 'one' | 'many';

export type Property =
  | { name: string; kind: 'InlineScalar'; use: string; cardinality: Cardinality; required: boolean }
  | { name: string; kind: 'Enum'; values: readonly string[]; cardinality: Cardinality; required: boolean }
  | { name: string; kind: 'Ref'; targets: readonly string[]; cardinality: Cardinality; required: boolean }
  | { name: string; kind: 'Embed'; use: string; cardinality: Cardinality; required: boolean };

export interface PageResult {
  status: number;
  html: string;
}

export interface LayoutOptions {
  title: string;
  body: string;
  currentEntity?: string;
  flash?: string;
}

const ENTITIES: string[] = ["BlogPosting","Person","Organization","WebPage","ImageObject","VideoObject","AudioObject","CategoryCode","CategoryCodeSet","DefinedTerm","DefinedTermSet","Comment","WebSite","SiteNavigationElement"];
const PLURALS: Record<string, string> = {
  "BlogPosting": "blog-postings",
  "Person": "persons",
  "Organization": "organizations",
  "WebPage": "web-pages",
  "ImageObject": "image-objects",
  "VideoObject": "video-objects",
  "AudioObject": "audio-objects",
  "CategoryCode": "category-codes",
  "CategoryCodeSet": "category-code-sets",
  "DefinedTerm": "defined-terms",
  "DefinedTermSet": "defined-term-sets",
  "Comment": "comments",
  "WebSite": "web-sites",
  "SiteNavigationElement": "site-navigation-elements",
};
const DISPLAY_KEYS: Record<string, string[]> = {
  "BlogPosting": ["headline","alternativeHeadline"],
  "Person": ["name","givenName","familyName"],
  "Organization": ["name","legalName"],
  "WebPage": ["headline"],
  "ImageObject": ["name","caption","contentUrl"],
  "VideoObject": ["name","caption","contentUrl"],
  "AudioObject": ["name","contentUrl"],
  "CategoryCode": ["name","codeValue"],
  "CategoryCodeSet": ["name"],
  "DefinedTerm": ["name","termCode"],
  "DefinedTermSet": ["name"],
  "Comment": ["text"],
  "WebSite": ["name"],
  "SiteNavigationElement": ["name"],
};

export function pluralOf(entity: string): string {
  return PLURALS[entity];
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(s: unknown): string {
  if (s === null || s === undefined) return '';
  return String(s).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

// Only http(s), mailto and site-relative values may become clickable links.
// A stored "javascript:" or "data:" URL is rendered as inert escaped text, so a
// bad value in the data store cannot turn into stored XSS when a user clicks it.
function isSafeHref(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const v = value.trim().toLowerCase();
  return v.startsWith('http://') || v.startsWith('https://') || v.startsWith('mailto:') || v.startsWith('/');
}

export function layout({ title, body, currentEntity, flash }: LayoutOptions): string {
  const nav = ENTITIES.map((e) => {
    const current = e === currentEntity ? ' aria-current="page"' : '';
    return `<li><a href="/${PLURALS[e]}"${current}>${escapeHtml(e)}</a></li>`;
  }).join('');
  const flashEl = flash ? `<p role="status">${escapeHtml(flash)}</p>` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — CMS</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<header>
<nav aria-label="Primary">
<ul>${nav}</ul>
</nav>
</header>
<main>
<h1>${escapeHtml(title)}</h1>
${flashEl}
${body}
</main>
</body>
</html>
`;
}

export function displayName(item: Record<string, unknown> | null | undefined, entity: string): string {
  if (!item) return '';
  const keys = DISPLAY_KEYS[entity] || ['name', 'headline'];
  for (const k of keys) {
    const v = item[k];
    if (typeof v === 'string' && v) return v;
  }
  return (item.id as string | undefined) || '';
}

export function errorPage(status: number, message: string): PageResult {
  return {
    status,
    html: layout({
      title: status === 404 ? 'Not Found' : 'Error',
      body: `<p role="alert">${escapeHtml(message)}</p>`,
    }),
  };
}

function formatScalar(value: unknown, use: string): string {
  if (use === 'URL') {
    if (!isSafeHref(value)) return escapeHtml(value);
    return `<a href="${escapeHtml(value)}" rel="noopener noreferrer">${escapeHtml(value)}</a>`;
  }
  if (use === 'DateTime' || use === 'Date' || use === 'Time') {
    return `<time datetime="${escapeHtml(value)}">${escapeHtml(value)}</time>`;
  }
  if (use === 'Boolean') return value ? 'Yes' : 'No';
  return escapeHtml(String(value));
}

export function formatValue(value: unknown, prop: Property): string {
  if (value === null || value === undefined || value === '') return '<em>—</em>';
  if (Array.isArray(value)) {
    if (!value.length) return '<em>—</em>';
    return `<ul>${value.map((v) => `<li>${formatValue(v, { ...prop, cardinality: 'one' } as Property)}</li>`).join('')}</ul>`;
  }
  if (prop.kind === 'Ref') {
    const target = prop.targets[0];
    const plural = PLURALS[target] || target.toLowerCase() + 's';
    return `<a href="/${plural}/${escapeHtml(value)}">${escapeHtml(target)}: ${escapeHtml(value)}</a>`;
  }
  if (prop.kind === 'Embed') {
    if (prop.use === 'Language' && typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      const code = obj.alternateName || obj.name || '';
      return `<span lang="${escapeHtml(code)}">${escapeHtml(code)}</span>`;
    }
    return `<code>${escapeHtml(JSON.stringify(value))}</code>`;
  }
  if (prop.kind === 'Enum') return escapeHtml(String(value));
  return formatScalar(value, prop.use);
}
