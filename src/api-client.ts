const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3008';

const PLURALS: Record<string, string> = {
  "BlogPosting": "blog-postings",
  "Person": "persons",
  "WebPage": "web-pages",
  "ImageObject": "image-objects",
  "CategoryCode": "category-codes",
  "CategoryCodeSet": "category-code-sets",
  "DefinedTerm": "defined-terms",
  "DefinedTermSet": "defined-term-sets",
  "Comment": "comments",
  "WebSite": "web-sites",
};

export function pluralOf(entity: string): string {
  if (PLURALS[entity]) return PLURALS[entity];
  throw new Error(`Unknown entity for plural lookup: ${entity}`);
}

export interface ApiResult {
  status: number;
  body: any;
  etag: string | null;
}

async function request(
  method: string,
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<ApiResult> {
  const url = new URL(path, API_BASE_URL);
  const headers: Record<string, string> = { Accept: 'application/json', ...extraHeaders };
  const init: RequestInit = { method, headers };
  if (body !== undefined && body !== null) {
    init.body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, init);
  const text = await res.text();
  let parsed: any = null;
  if (text) {
    try { parsed = JSON.parse(text); }
    catch { parsed = { raw: text }; }
  }
  return { status: res.status, body: parsed, etag: res.headers.get('etag') };
}

export const api = {
  list(entity: string, query: Record<string, unknown> = {}): Promise<ApiResult> {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      sp.set(k, String(v));
    }
    const qs = sp.toString();
    return request('GET', `/${pluralOf(entity)}${qs ? '?' + qs : ''}`);
  },
  get(entity: string, id: string): Promise<ApiResult> {
    return request('GET', `/${pluralOf(entity)}/${encodeURIComponent(id)}`);
  },
  create(entity: string, payload: unknown): Promise<ApiResult> {
    return request('POST', `/${pluralOf(entity)}`, payload);
  },
  update(entity: string, id: string, payload: unknown): Promise<ApiResult> {
    return request('PUT', `/${pluralOf(entity)}/${encodeURIComponent(id)}`, payload);
  },
  remove(entity: string, id: string): Promise<ApiResult> {
    return request('DELETE', `/${pluralOf(entity)}/${encodeURIComponent(id)}`);
  },
};
