import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { highlightJson } from './highlight';
import { interpolate, paramsFromUrl, send, toCurl, toFetch, unresolved, urlWithParams, bodyAllowed } from './http';
import { MOCK_TOKEN, resetMock } from './mockServer';
import { METHODS } from './types';
import type { Env, HistoryItem, KV, Method, RequestSpec, ResponseData } from './types';

const uid = () => Math.random().toString(36).slice(2, 9);
const kv = (key = '', value = ''): KV => ({ id: uid(), key, value, enabled: true });
const spec = (name: string, method: Method, url: string, body = '', bearer = '', headers: KV[] = []): RequestSpec =>
  ({ id: uid(), name, method, url, body, bearer, headers });

const PRESETS: { group: string; items: RequestSpec[] }[] = [
  {
    group: 'Mock patient API (always works)',
    items: [
      spec('Health check', 'GET', '{{mock}}/health'),
      spec('List patients (paginated)', 'GET', '{{mock}}/patients?page=1&limit=3'),
      spec('Search by ward', 'GET', '{{mock}}/patients?ward=cardiology'),
      spec('Get one patient', 'GET', '{{mock}}/patients/2'),
      spec('404 — missing patient', 'GET', '{{mock}}/patients/999'),
      spec('Create patient', 'POST', '{{mock}}/patients', JSON.stringify({ name: 'Sam Reid', nhsNumber: '4505577104', ward: 'Respiratory' }, null, 2)),
      spec('422 — validation errors', 'POST', '{{mock}}/patients', JSON.stringify({ name: 'S', nhsNumber: '123' }, null, 2)),
      spec('Update ward (PATCH)', 'PATCH', '{{mock}}/patients/1', JSON.stringify({ ward: 'Coronary Care' }, null, 2)),
      spec('Delete patient', 'DELETE', '{{mock}}/patients/7'),
      spec('401 — no token', 'GET', '{{mock}}/admin/stats'),
      spec('Admin stats with token', 'GET', '{{mock}}/admin/stats', '', '{{token}}'),
    ],
  },
  {
    group: 'Public APIs (live, CORS-friendly)',
    items: [
      spec('GitHub — my profile', 'GET', 'https://api.github.com/users/{{githubUser}}', '', '', [kv('Accept', 'application/vnd.github+json')]),
      spec('JSONPlaceholder — todo', 'GET', 'https://jsonplaceholder.typicode.com/todos/1'),
      spec('JSONPlaceholder — create post', 'POST', 'https://jsonplaceholder.typicode.com/posts', JSON.stringify({ title: 'Hello', body: 'From the API Playground', userId: 1 }, null, 2)),
    ],
  },
];

const DEFAULT_ENV: Env = { mock: 'mock://api', token: MOCK_TOKEN, githubUser: 'Monette5' };
const KEY = 'mg.api-playground.v1';

interface Saved { current: RequestSpec; history: HistoryItem[]; env: Env }
function load(): Saved {
  try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s) as Saved; } catch { /* fall through */ }
  return { current: PRESETS[0].items[1], history: [], env: DEFAULT_ENV };
}

type ReqTab = 'params' | 'headers' | 'body' | 'auth' | 'code';
type ResTab = 'body' | 'headers';

export default function App() {
  const initial = useMemo(load, []);
  const [req, setReq] = useState<RequestSpec>(initial.current);
  const [history, setHistory] = useState<HistoryItem[]>(initial.history);
  const [env, setEnv] = useState<Env>(initial.env);
  const [tab, setTab] = useState<ReqTab>('params');
  const [resTab, setResTab] = useState<ResTab>('body');
  const [res, setRes] = useState<ResponseData | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [codeLang, setCodeLang] = useState<'curl' | 'fetch'>('curl');
  const [toast, setToast] = useState('');
  const [side, setSide] = useState<'collections' | 'history' | 'env'>('collections');
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ current: req, history: history.slice(0, 25), env })); } catch { /* ignore */ }
  }, [req, history, env]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2000); return () => clearTimeout(t); }, [toast]);

  // Params table keeps its own rows (so blank or unticked rows survive), re-syncing when the URL is edited directly.
  const [params, setParams] = useState<KV[]>(() => paramsFromUrl(initial.current.url));
  useEffect(() => {
    setParams(rows => (urlWithParams(req.url, rows) === req.url ? rows : paramsFromUrl(req.url)));
  }, [req.url]);
  const activeParams = params.filter(p => p.enabled && p.key).length;
  const missing = [...new Set([req.url, req.bearer, req.body, ...req.headers.map(h => h.value)].flatMap(unresolved).filter(k => !(k in env)))];

  let bodyError = '';
  if (bodyAllowed(req) && req.body.trim()) { try { JSON.parse(interpolate(req.body, env)); } catch (e) { bodyError = (e as Error).message; } }

  const run = useCallback(async () => {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setLoading(true); setErr(''); setRes(null);
    try {
      const r = await send(req, env, ctrl.signal);
      setRes(r); setResTab('body');
      setHistory(h => [{ id: uid(), at: Date.now(), method: req.method, url: interpolate(req.url, env), status: r.status, ms: r.ms, spec: req }, ...h].slice(0, 25));
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      const msg = (e as Error).message;
      setErr(msg === 'Failed to fetch' || /NetworkError|Load failed/i.test(msg)
        ? 'The request never reached a response. Usually the API blocks browser requests from other sites (CORS), or it is offline. Try a CORS-friendly API or the mock:// endpoints.'
        : msg);
    } finally { setLoading(false); }
  }, [req, env]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run]);

  const patch = (p: Partial<RequestSpec>) => setReq(r => ({ ...r, ...p }));
  const open = (s: RequestSpec) => { setReq({ ...s, headers: s.headers.map(h => ({ ...h })) }); setRes(null); setErr(''); setTab(s.body ? 'body' : s.bearer ? 'auth' : 'params'); };

  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); setToast(`${what} copied`); } catch { setToast('Copy blocked by the browser'); }
  }

  const code = codeLang === 'curl' ? toCurl(req, env) : toFetch(req, env);
  const statusClass = res ? (res.status < 300 ? 'ok' : res.status < 400 ? 'redir' : res.status < 500 ? 'client' : 'server') : '';

  return (
    <>
      <header className="topbar">
        <a className="brand" href="../">MG://<small>api-playground</small></a>
        <nav className="crumbs">
          <a href="../">← back to CV</a>
          <a href="https://github.com/Monette5/Monette5.github.io/tree/main/api-playground/src" target="_blank" rel="noopener">view source</a>
        </nav>
      </header>

      <main className="wrap">
        <h1>api playground</h1>
        <p className="lede">A lightweight Postman in the browser. Pick a request on the left, or write your own, then press <kbd>Send</kbd> or <kbd>Ctrl</kbd>+<kbd>Enter</kbd>. The <code>mock://api</code> endpoints run an in-browser patient API with real status codes, validation and auth.</p>

        <div className="shell">
          <aside className="side">
            <div className="side-tabs" role="tablist">
              {(['collections', 'history', 'env'] as const).map(t => (
                <button key={t} role="tab" aria-selected={side === t} className={side === t ? 'on' : ''} onClick={() => setSide(t)}>
                  {t === 'env' ? 'variables' : t}{t === 'history' && history.length ? ` (${history.length})` : ''}
                </button>
              ))}
            </div>

            {side === 'collections' && PRESETS.map(g => (
              <div key={g.group} className="coll">
                <h3>{g.group}</h3>
                <ul>
                  {g.items.map(s => (
                    <li key={s.id}><button className={req.name === s.name ? 'on' : ''} onClick={() => open(s)}><span className={`m m-${s.method}`}>{s.method}</span>{s.name}</button></li>
                  ))}
                </ul>
              </div>
            ))}
            {side === 'collections' && <button className="btn ghost small" onClick={() => { resetMock(); setToast('Mock data reset'); }}>reset mock data</button>}

            {side === 'history' && (
              history.length === 0 ? <p className="muted">Requests you send appear here.</p> : (
                <>
                  <ul className="hist">
                    {history.map(h => (
                      <li key={h.id}><button onClick={() => open(h.spec)}>
                        <span className={`m m-${h.method}`}>{h.method}</span>
                        <span className="h-url">{h.url.replace(/^https?:\/\//, '')}</span>
                        <span className={`h-st s${String(h.status)[0]}`}>{h.status}</span>
                      </button></li>
                    ))}
                  </ul>
                  <button className="btn ghost small" onClick={() => setHistory([])}>clear history</button>
                </>
              )
            )}

            {side === 'env' && (
              <div className="envs">
                <p className="muted">Use as <code>{'{{name}}'}</code> in the URL, headers, body or token.</p>
                {Object.entries(env).map(([k, v]) => (
                  <div key={k} className="env-row">
                    <span>{k}</span>
                    <input className="input" value={v} aria-label={`Value of ${k}`} onChange={e => setEnv({ ...env, [k]: e.target.value })} />
                    <button aria-label={`Remove ${k}`} onClick={() => { const n = { ...env }; delete n[k]; setEnv(n); }}>×</button>
                  </div>
                ))}
                <form className="env-add" onSubmit={e => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget); const k = String(f.get('k') ?? '').trim().replace(/\W/g, '');
                  if (k) { setEnv({ ...env, [k]: String(f.get('v') ?? '') }); e.currentTarget.reset(); }
                }}>
                  <input className="input" name="k" placeholder="name" aria-label="New variable name" />
                  <input className="input" name="v" placeholder="value" aria-label="New variable value" />
                  <button className="btn small">add</button>
                </form>
                <button className="btn ghost small" onClick={() => setEnv(DEFAULT_ENV)}>restore defaults</button>
              </div>
            )}
          </aside>

          <section className="main">
            <form className="reqbar" onSubmit={e => { e.preventDefault(); run(); }}>
              <select className={`input method m-${req.method}`} value={req.method} aria-label="HTTP method" onChange={e => patch({ method: e.target.value as Method })}>
                {METHODS.map(m => <option key={m}>{m}</option>)}
              </select>
              <input className="input url" value={req.url} spellCheck={false} aria-label="Request URL" placeholder="https://api.example.com/resource"
                onChange={e => patch({ url: e.target.value, name: '' })} />
              <button className="btn send" disabled={loading}>{loading ? 'sending…' : 'send'}</button>
            </form>
            {missing.length > 0 && <p className="warn">Unknown variable{missing.length > 1 ? 's' : ''}: {missing.map(m => `{{${m}}}`).join(', ')}. Add {missing.length > 1 ? 'them' : 'it'} under <em>variables</em>.</p>}

            <div className="tabs" role="tablist">
              {(['params', 'headers', 'body', 'auth', 'code'] as const).map(t => (
                <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                  {t}
                  {t === 'params' && activeParams > 0 && <sup>{activeParams}</sup>}
                  {t === 'headers' && req.headers.filter(h => h.enabled && h.key).length > 0 && <sup>{req.headers.filter(h => h.enabled && h.key).length}</sup>}
                  {t === 'body' && req.body.trim() && bodyAllowed(req) && <sup>•</sup>}
                  {t === 'auth' && req.bearer && <sup>•</sup>}
                </button>
              ))}
            </div>

            <div className="tab-body">
              {tab === 'params' && (
                <KVTable rows={params} onChange={rows => { setParams(rows); patch({ url: urlWithParams(req.url, rows) }); }} keyLabel="query param" empty="No query parameters. Add one, or type ?key=value in the URL." />
              )}
              {tab === 'headers' && <KVTable rows={req.headers} onChange={rows => patch({ headers: rows })} keyLabel="header" empty="No custom headers. Content-Type and Authorization are added for you." />}
              {tab === 'body' && (
                bodyAllowed(req) ? (
                  <>
                    <textarea className="input code-in" rows={9} spellCheck={false} value={req.body} aria-label="JSON body"
                      placeholder={'{\n  "name": "value"\n}'} onChange={e => patch({ body: e.target.value })} />
                    <div className="body-foot">
                      {bodyError ? <span className="bad">✖ invalid JSON: {bodyError}</span> : req.body.trim() ? <span className="good">✔ valid JSON</span> : <span className="muted">empty body</span>}
                      <button type="button" className="btn ghost small" disabled={!!bodyError || !req.body.trim()} onClick={() => patch({ body: JSON.stringify(JSON.parse(req.body), null, 2) })}>format</button>
                    </div>
                  </>
                ) : <p className="muted">{req.method} requests don't send a body. Switch to POST, PUT or PATCH.</p>
              )}
              {tab === 'auth' && (
                <div className="field">
                  <label htmlFor="bearer">Bearer token</label>
                  <input id="bearer" className="input" value={req.bearer} placeholder="e.g. {{token}}" onChange={e => patch({ bearer: e.target.value })} />
                  <span className="muted">Sent as <code>Authorization: Bearer …</code>. Try <code>{'{{token}}'}</code> with the admin stats request.</span>
                </div>
              )}
              {tab === 'code' && (
                <>
                  <div className="code-head">
                    <div className="seg">
                      <button type="button" className={codeLang === 'curl' ? 'on' : ''} onClick={() => setCodeLang('curl')}>cURL</button>
                      <button type="button" className={codeLang === 'fetch' ? 'on' : ''} onClick={() => setCodeLang('fetch')}>fetch</button>
                    </div>
                    <button type="button" className="btn ghost small" onClick={() => copy(code, 'Snippet')}>copy</button>
                  </div>
                  <pre className="code-out">{code}</pre>
                </>
              )}
            </div>

            <section className="response" aria-live="polite">
              <div className="res-head">
                <h2>response</h2>
                {res && (
                  <div className="res-meta">
                    <span className={`pill ${statusClass}`}>{res.status} {res.statusText}</span>
                    <span>{res.ms} ms</span>
                    <span>{fmtSize(res.size)}</span>
                    {res.mock && <span className="mockbadge">mock</span>}
                  </div>
                )}
              </div>
              {loading && <div className="placeholder"><span className="spin" /> waiting for response…</div>}
              {!loading && err && <div className="error"><b>Request failed.</b> {err}</div>}
              {!loading && !err && !res && <div className="placeholder">Send a request to see the response here.</div>}
              {res && !loading && (
                <>
                  <div className="tabs small">
                    <button className={resTab === 'body' ? 'on' : ''} onClick={() => setResTab('body')}>body</button>
                    <button className={resTab === 'headers' ? 'on' : ''} onClick={() => setResTab('headers')}>headers <sup>{res.headers.length}</sup></button>
                    {res.body && <button className="copy" onClick={() => copy(res.body, 'Response')}>copy</button>}
                  </div>
                  {resTab === 'body' && (res.body ? <pre className="res-body">{res.isJson ? highlightJson(res.body) : res.body}</pre> : <p className="muted">No body ({res.status} {res.statusText}).</p>)}
                  {resTab === 'headers' && (
                    <table className="hdrs"><tbody>{res.headers.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
                  )}
                </>
              )}
            </section>
          </section>
        </div>
      </main>

      {toast && <div className="toast" role="status">{toast}</div>}
      <footer className="foot">Built by Monette Gordon with React + TypeScript · mock REST API in mockServer.ts · JSON highlighting without innerHTML</footer>
    </>
  );
}

function fmtSize(n: number) { return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`; }

function KVTable({ rows, onChange, keyLabel, empty }: { rows: KV[]; onChange: (rows: KV[]) => void; keyLabel: string; empty: string }) {
  const set = (id: string, p: Partial<KV>) => onChange(rows.map(r => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className="kv">
      {rows.length === 0 && <p className="muted">{empty}</p>}
      {rows.map(r => (
        <div key={r.id} className={`kv-row${r.enabled ? '' : ' off'}`}>
          <input type="checkbox" checked={r.enabled} aria-label={`Enable ${r.key || keyLabel}`} onChange={e => set(r.id, { enabled: e.target.checked })} />
          <input className="input" value={r.key} placeholder="key" aria-label={`${keyLabel} name`} onChange={e => set(r.id, { key: e.target.value })} />
          <input className="input" value={r.value} placeholder="value" aria-label={`${keyLabel} value`} onChange={e => set(r.id, { value: e.target.value })} />
          <button type="button" aria-label="Remove" onClick={() => onChange(rows.filter(x => x.id !== r.id))}>×</button>
        </div>
      ))}
      <button type="button" className="btn ghost small" onClick={() => onChange([...rows, kv()])}>+ add {keyLabel}</button>
    </div>
  );
}
