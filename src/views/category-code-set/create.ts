import { layout, escapeHtml, renderField, parseFormBody, displayName } from '../layout.ts';
import type { Property, PageResult, SubmitResult, RefOption } from '../layout.ts';
import { api } from '../../api-client.ts';

const ENTITY = "CategoryCodeSet";
const BASE = "/category-code-sets";
const PROPERTIES: Property[] = [
  { name: "name", kind: 'InlineScalar', use: "Text", cardinality: "one", required: true },
  { name: "description", kind: 'InlineScalar', use: "Text", cardinality: "one", required: false },
  { name: "url", kind: 'InlineScalar', use: "URL", cardinality: "one", required: false },
];

async function loadRefOptions(): Promise<Record<string, RefOption[]>> { return {}; }

function extractErrorList(body: any): string[] {
  if (!body) return ['Request failed.'];
  if (Array.isArray(body.details) && body.details.length) return body.details;
  if (typeof body.message === 'string') return [body.message];
  return ['Request failed.'];
}

export async function renderForm(
  { values = {}, errors = [], fieldErrors = {} }:
  { values?: Record<string, unknown>; errors?: string[]; fieldErrors?: Record<string, string[]> } = {},
): Promise<PageResult> {
  const refOptions = await loadRefOptions();
  const fields = PROPERTIES.map((p) =>
    renderField({ prop: p, value: values[p.name], refOptions, errors: fieldErrors[p.name] || [] })).join('\n');
  const errorBlock = errors.length
    ? `<div role="alert"><p>Could not save:</p><ul>${errors.map((e) => '<li>' + escapeHtml(e) + '</li>').join('')}</ul></div>`
    : '';
  return {
    status: errors.length ? 400 : 200,
    html: layout({
      title: 'New ' + ENTITY,
      currentEntity: ENTITY,
      body: `
${errorBlock}
<form method="POST" action="${BASE}/new">
${fields}
<p><button type="submit">Create</button> · <a href="${BASE}">Cancel</a></p>
</form>`,
    }),
  };
}

export async function handleSubmit({ form }: { form: URLSearchParams }): Promise<SubmitResult> {
  const payload = parseFormBody(form, PROPERTIES);
  const { status, body } = await api.create(ENTITY, payload);
  if (status === 201 && body && body.id) {
    return { status: 303, redirect: BASE + '/' + body.id };
  }
  return { status: 400, errors: extractErrorList(body), values: payload };
}
