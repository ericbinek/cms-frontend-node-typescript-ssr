import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockApi } from './_mock-api.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');

export const PLURALS: Record<string, string> = {
  "BlogPosting": "blog-postings",
  "Person": "persons",
  "WebPage": "web-pages",
  "ImageObject": "image-objects",
  "CategoryCode": "category-codes",
  "CategoryCodeSet": "category-code-sets",
  "DefinedTerm": "defined-terms",
  "DefinedTermSet": "defined-term-sets",
  "Comment": "comments",
  "WebSite": "web-sites"
};
export const SAMPLES: Record<string, Record<string, unknown>> = {
  "BlogPosting": {
    "headline": "sample",
    "articleBody": "sample",
    "author": {
      "__ref": "Person"
    }
  },
  "Person": {
    "name": "sample"
  },
  "WebPage": {
    "headline": "sample"
  },
  "ImageObject": {
    "contentUrl": "https://example.com/x"
  },
  "CategoryCode": {
    "name": "sample",
    "codeValue": "sample",
    "inCodeSet": {
      "__ref": "CategoryCodeSet"
    }
  },
  "CategoryCodeSet": {
    "name": "sample"
  },
  "DefinedTerm": {
    "name": "sample",
    "termCode": "sample",
    "inDefinedTermSet": {
      "__ref": "DefinedTermSet"
    }
  },
  "DefinedTermSet": {
    "name": "sample"
  },
  "Comment": {
    "text": "sample",
    "author": {
      "__ref": "Person"
    },
    "about": {
      "__ref": "BlogPosting"
    }
  },
  "WebSite": {
    "name": "sample",
    "url": "https://example.com/x"
  }
};

export interface Stack {
  apiBaseUrl: string;
  frontendBaseUrl: string;
  stop(): Promise<void>;
}

let portCounter = 14000 + Math.floor(Math.random() * 1000);

export async function startFrontend({ apiBaseUrl }: { apiBaseUrl: string }): Promise<{ baseUrl: string; stop(): Promise<void> }> {
  const port = portCounter++;
  const child = spawn(process.execPath, ['src/server.ts'], {
    cwd: REPO_ROOT,
    env: { ...process.env, PORT: String(port), API_BASE_URL: apiBaseUrl },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr?.on('data', () => {});
  const baseUrl = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(baseUrl + '/health');
      if (r.ok) {
        return {
          baseUrl,
          async stop(): Promise<void> {
            child.kill('SIGTERM');
            await new Promise<void>((res) => child.on('exit', () => res()));
          },
        };
      }
    } catch { /* retry */ }
    await new Promise((res) => setTimeout(res, 50));
  }
  child.kill('SIGTERM');
  throw new Error('Frontend did not start within 5 seconds');
}

export async function startStack(): Promise<Stack> {
  const mock = await startMockApi();
  const frontend = await startFrontend({ apiBaseUrl: mock.baseUrl });
  return {
    apiBaseUrl: mock.baseUrl,
    frontendBaseUrl: frontend.baseUrl,
    async stop(): Promise<void> {
      await frontend.stop();
      await mock.stop();
    },
  };
}

function encodeOne(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (obj.__ref) return '__needs_resolve__';
    if (obj['@type'] === 'Language') return String(obj.alternateName || '');
    return JSON.stringify(value);
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
}

async function resolveRefs(stack: Stack, sample: Record<string, unknown>): Promise<Record<string, unknown>> {
  const resolved: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(sample)) {
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (const v of value) {
        if (v && typeof v === 'object' && v.__ref) {
          out.push(await ensureEntity(stack, v.__ref));
        } else {
          out.push(v);
        }
      }
      resolved[key] = out;
    } else if (value && typeof value === 'object' && (value as { __ref?: string }).__ref) {
      resolved[key] = await ensureEntity(stack, (value as { __ref: string }).__ref);
    } else {
      resolved[key] = value;
    }
  }
  return resolved;
}

const seededIds = new Map<string, string>();

export async function ensureEntity(stack: Stack, entityName: string): Promise<string> {
  const cached = seededIds.get(entityName);
  if (cached !== undefined) return cached;
  const sample = await resolveRefs(stack, SAMPLES[entityName]);
  // Post directly to mock API to seed; bypassing the frontend keeps test setup deterministic.
  const r = await fetch(stack.apiBaseUrl + '/' + PLURALS[entityName], {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sample),
  });
  if (r.status !== 201) {
    const text = await r.text();
    throw new Error('ensureEntity(' + entityName + ') failed: ' + r.status + ' ' + text);
  }
  const item: any = await r.json();
  seededIds.set(entityName, item.id);
  return item.id;
}

export function resetSeedCache(): void {
  seededIds.clear();
}

// Seed one fresh entity with chosen field overrides, bypassing the seed cache.
// Used to plant a hostile field value (e.g. a "javascript:" URL) and check how
// the frontend renders it back.
export async function seedWith(
  stack: Stack,
  entityName: string,
  overrides: Record<string, unknown>,
): Promise<string> {
  const sample = await resolveRefs(stack, SAMPLES[entityName]);
  const r = await fetch(stack.apiBaseUrl + '/' + PLURALS[entityName], {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...sample, ...overrides }),
  });
  if (r.status !== 201) {
    const text = await r.text();
    throw new Error('seedWith(' + entityName + ') failed: ' + r.status + ' ' + text);
  }
  const item: any = await r.json();
  return item.id;
}

export async function formBodyFor(stack: Stack, entityName: string): Promise<string> {
  const sample = await resolveRefs(stack, SAMPLES[entityName]);
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(sample)) {
    if (Array.isArray(value)) {
      for (const v of value) sp.append(key, encodeOne(v));
    } else {
      sp.append(key, encodeOne(value));
    }
  }
  return sp.toString();
}

export async function frontendPostForm(stack: Stack, path: string, body: string): Promise<Response> {
  const r = await fetch(stack.frontendBaseUrl + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    redirect: 'manual',
  });
  return r;
}

export async function frontendGet(stack: Stack, path: string): Promise<Response> {
  return fetch(stack.frontendBaseUrl + path, { redirect: 'manual' });
}

export const ENTITIES: string[] = ["BlogPosting","Person","WebPage","ImageObject","CategoryCode","CategoryCodeSet","DefinedTerm","DefinedTermSet","Comment","WebSite"];
