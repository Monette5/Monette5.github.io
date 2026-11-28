import { handleMock, MOCK_PREFIX, statusText } from './mockServer';
import type { Env, KV, RequestSpec, ResponseData } from './types';

/** Replace {{name}} placeholders with environment values. Unknown names are left as-is so they're visible. */
export const interpolate = (s: string, env: Env): string =>
  s.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (all, k: string) => (k in env ? env[k] : all));

export const unresolved = (s: string): string[] => [...s.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)].map(m => m[1]);

export function resolvedHeaders(spec: RequestSpec, env: Env): Record<string, string> {
  const h: Record<string, string> = {};
  spec.headers.filter(x => x.enabled && x.key.trim()).forEach(x => (h[interpolate(x.key.trim(), env)] = interpolate(x.value, env)));
  if (spec.bearer.trim()) h['Authorization'] = `Bearer ${interpolate(spec.bearer.trim(), env)}`;
  if (spec.body.trim() && !Object.keys(h).some(k => k.toLowerCase() === 'content-type') && spec.method !== 'GET') h['Content-Type'] = 'application/json';
  return h;
}

export function bodyAllowed(spec: RequestSpec) {
  return spec.method !== 'GET' && spec.method !== 'DELETE';
}

/** Two-way sync between the URL's query string and the params table. */
export function paramsFromUrl(url: string): KV[] {
  const q = url.indexOf('?');
  if (q === -1) return [];
  return url.slice(q + 1).split('&').filter(Boolean).map((pair, i) => {
    const [k, ...v] = pair.split('=');
    return { id: `p${i}`, key: safeDecode(k), value: safeDecode(v.join('=')), enabled: true };
  });
}
export function urlWithParams(url: string, params: KV[]): string {
  const base = url.split('?')[0];
  const qs = params.filter(p => p.enabled && p.key).map(p => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value).replace(/%7B/g, '{').replace(/%7D/g, '}')}`).join('&');
  return qs ? `${base}?${qs}` : base;
}
const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

export async function send(spec: RequestSpec, env: Env, signal: AbortSignal): Promise<ResponseData> {
  const url = interpolate(spec.url.trim(), env);
  const headers = resolvedHeaders(spec, env);
  const body = bodyAllowed(spec) ? interpolate(spec.body, env) : '';
  const t0 = performance.now();

  if (url.startsWith(MOCK_PREFIX)) {
    await new Promise(r => setTimeout(r, 120 + Math.random() * 180)); // feel like a network call
    const reply = handleMock(spec.method, url, headers, body);
    const text = reply.body === undefined ? '' : JSON.stringify(reply.body, null, 2);
    const hdrs: [string, string][] = [
      ...(text ? [['content-type', 'application/json; charset=utf-8'] as [string, string]] : []),
      ['x-powered-by', 'mock-patient-api'],
      ...Object.entries(reply.headers ?? {}),
    ];
    return { status: reply.status, statusText: statusText(reply.status), ms: Math.round(performance.now() - t0), size: new Blob([text]).size, headers: hdrs, body: text, isJson: !!text, mock: true };
  }

  if (!/^https?:\/\//i.test(url)) throw new Error('URL must start with http://, https:// or mock://api');
  const res = await fetch(url, { method: spec.method, headers, body: body || undefined, signal });
  const text = await res.text();
  const ct = res.headers.get('content-type') ?? '';
  let isJson = /json/.test(ct);
  let pretty = text;
  if (isJson || /^\s*[[{]/.test(text)) {
    try { pretty = JSON.stringify(JSON.parse(text), null, 2); isJson = true; } catch { isJson = false; }
  }
  return {
    status: res.status, statusText: res.statusText || statusText(res.status), ms: Math.round(performance.now() - t0),
    size: new Blob([text]).size, headers: [...res.headers.entries()], body: pretty, isJson, mock: false,
  };
}

const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export function toCurl(spec: RequestSpec, env: Env): string {
  const parts = [`curl -X ${spec.method} ${shq(interpolate(spec.url, env))}`];
  Object.entries(resolvedHeaders(spec, env)).forEach(([k, v]) => parts.push(`  -H ${shq(`${k}: ${v}`)}`));
  if (bodyAllowed(spec) && spec.body.trim()) parts.push(`  --data ${shq(interpolate(spec.body, env))}`);
  return parts.join(' \\\n');
}

export function toFetch(spec: RequestSpec, env: Env): string {
  const opts: Record<string, unknown> = { method: spec.method, headers: resolvedHeaders(spec, env) };
  const hasBody = bodyAllowed(spec) && spec.body.trim();
  const optsStr = JSON.stringify(opts, null, 2).replace(/\n}$/, hasBody ? `,\n  "body": JSON.stringify(${interpolate(spec.body, env).trim()})\n}` : '\n}');
  return `const res = await fetch(${JSON.stringify(interpolate(spec.url, env))}, ${optsStr});\nconst data = await res.json();\nconsole.log(res.status, data);`;
}
