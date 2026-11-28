import { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { groupEntries, histogram, parseLog, toTicket } from './parser';
import type { Group, Level } from './parser';
import { sampleLog } from './sample';

type Status = 'new' | 'investigating' | 'fixed' | 'ignored';
type SortKey = 'score' | 'count' | 'last';
const STATUS: Status[] = ['new', 'investigating', 'fixed', 'ignored'];
const STATUS_KEY = 'mg.bug-triage.status.v1';
const LOG_KEY = 'mg.bug-triage.log.v1';

function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function store(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}

export default function App() {
  const [log, setLog] = useState<string>(() => load(LOG_KEY, sampleLog()));
  const [statuses, setStatuses] = useState<Record<string, Status>>(() => load(STATUS_KEY, {}));
  const [minLevel, setMinLevel] = useState<Level>('warn');
  const [sort, setSort] = useState<SortKey>('score');
  const [query, setQuery] = useState('');
  const [hideDone, setHideDone] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [dropping, setDropping] = useState(false);

  useEffect(() => store(LOG_KEY, log.length < 500_000 ? log : ''), [log]);
  useEffect(() => store(STATUS_KEY, statuses), [statuses]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2200); return () => clearTimeout(t); }, [toast]);

  const entries = useMemo(() => parseLog(log), [log]);
  const groups = useMemo(() => groupEntries(entries, minLevel), [entries, minLevel]);
  const span = useMemo(() => {
    let start = Infinity, end = 0;
    for (const e of entries) if (e.time !== null) { start = Math.min(start, e.time); end = Math.max(end, e.time); }
    return { start: Number.isFinite(start) ? start : 0, end };
  }, [entries]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = groups.filter(g => {
      const st = statuses[g.fingerprint] ?? 'new';
      if (hideDone && (st === 'fixed' || st === 'ignored')) return false;
      return !q || g.title.toLowerCase().includes(q) || g.services.some(s => s.includes(q));
    });
    if (sort === 'count') return [...list].sort((a, b) => b.count - a.count);
    if (sort === 'last') return [...list].sort((a, b) => (b.last ?? 0) - (a.last ?? 0));
    return list;
  }, [groups, statuses, hideDone, query, sort]);

  const errorCount = entries.filter(e => e.level === 'error' || e.level === 'fatal').length;
  const p1 = groups.filter(g => g.priority === 'P1' && (statuses[g.fingerprint] ?? 'new') !== 'fixed').length;

  async function copy(g: Group) {
    const text = toTicket(g);
    try { await navigator.clipboard.writeText(text); setToast('Ticket copied — paste into Jira'); }
    catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); setToast('Ticket copied — paste into Jira'); } catch { setToast('Copy blocked by the browser'); }
      ta.remove();
    }
  }

  function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 5_000_000) { setToast('That file is over 5MB — try a smaller slice'); return; }
    file.text().then(t => { setLog(t); setOpen(null); setToast(`Loaded ${file.name}`); });
  }
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDropping(false); readFile(e.dataTransfer.files[0]); };
  const onPick = (e: ChangeEvent<HTMLInputElement>) => { readFile(e.target.files?.[0]); e.target.value = ''; };

  return (
    <>
      <header className="topbar">
        <a className="brand" href="../">MG://<small>bug-triage</small></a>
        <nav className="crumbs">
          <a href="../">← back to CV</a>
          <a href="https://github.com/Monette5/Monette5.github.io/tree/main/bug-triage/src" target="_blank" rel="noopener">view source</a>
        </nav>
      </header>

      <main className="wrap">
        <h1>bug triage desk</h1>
        <p className="lede">Paste or drop a server log. Similar errors are grouped by fingerprint (ids, numbers and emails stripped), then ranked by severity × frequency × recency. Everything runs in your browser — nothing is uploaded.</p>

        <section className="stats">
          <div><b>{entries.length}</b><span>log entries parsed</span></div>
          <div><b>{errorCount}</b><span>errors &amp; fatals</span></div>
          <div><b>{groups.length}</b><span>distinct issues</span></div>
          <div className={p1 ? 'alert' : ''}><b>{p1}</b><span>open P1s</span></div>
        </section>

        <div className="layout">
          <section className={`input-pane${dropping ? ' dropping' : ''}`}
            onDragOver={e => { e.preventDefault(); setDropping(true); }} onDragLeave={() => setDropping(false)} onDrop={onDrop}>
            <div className="pane-head">
              <h2>raw log</h2>
              <div className="pane-actions">
                <label className="btn ghost file">upload<input type="file" accept=".log,.txt,text/*" onChange={onPick} /></label>
                <button className="btn ghost" onClick={() => { setLog(sampleLog()); setOpen(null); }}>sample</button>
                <button className="btn ghost" onClick={() => { setLog(''); setOpen(null); }}>clear</button>
              </div>
            </div>
            <textarea className="input log" spellCheck={false} value={log} onChange={e => setLog(e.target.value)}
              placeholder="Paste log lines here, or drop a .log file…" aria-label="Raw log" />
            <p className="hint">Understands ISO timestamps, levels like ERROR / WARN / FATAL, [service] tags, PHP errors and JS/Java stack traces.</p>
          </section>

          <section className="results">
            <div className="filters">
              <input className="input" placeholder="Filter issues…" value={query} onChange={e => setQuery(e.target.value)} aria-label="Filter issues" />
              <select className="input" value={minLevel} onChange={e => setMinLevel(e.target.value as Level)} aria-label="Minimum level">
                <option value="error">errors only</option>
                <option value="warn">warnings and up</option>
                <option value="info">include info</option>
              </select>
              <select className="input" value={sort} onChange={e => setSort(e.target.value as SortKey)} aria-label="Sort by">
                <option value="score">sort: triage score</option>
                <option value="count">sort: occurrences</option>
                <option value="last">sort: most recent</option>
              </select>
              <label className="check"><input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> hide fixed / ignored</label>
            </div>

            {shown.length === 0 && (
              <div className="empty">{entries.length === 0 ? 'No log yet — paste some lines or load the sample.' : 'No issues match. Try widening the level or clearing the filter.'}</div>
            )}

            <ol className="groups">
              {shown.map(g => {
                const st = statuses[g.fingerprint] ?? 'new';
                const isOpen = open === g.fingerprint;
                const bars = histogram(g, span.start, span.end);
                const peak = Math.max(1, ...bars);
                return (
                  <li key={g.fingerprint} className={`group lv-${g.level} st-${st}${isOpen ? ' open' : ''}`}>
                    <button className="g-head" onClick={() => setOpen(isOpen ? null : g.fingerprint)} aria-expanded={isOpen}>
                      <span className={`prio ${g.priority}`}>{g.priority}</span>
                      <span className="g-main">
                        <span className="g-title">{g.entries[0].message}</span>
                        <span className="g-meta">
                          <span className="lvl">{g.level}</span>
                          {g.services.map(s => <span key={s} className="svc">{s}</span>)}
                          <span>last {ago(g.last, span.end)}</span>
                          <span>score {g.score}</span>
                        </span>
                      </span>
                      <span className="g-count"><b>{g.count}</b>×</span>
                      <span className="spark" aria-hidden="true">
                        {bars.map((v, i) => <i key={i} style={{ height: `${v ? 15 + (v / peak) * 85 : 4}%` }} className={v ? 'on' : ''} />)}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="g-body">
                        <div className="g-actions">
                          <label>status
                            <select className="input" value={st} onChange={e => setStatuses({ ...statuses, [g.fingerprint]: e.target.value as Status })}>
                              {STATUS.map(s => <option key={s}>{s}</option>)}
                            </select>
                          </label>
                          <button className="btn" onClick={() => copy(g)}>copy as jira ticket</button>
                        </div>
                        <p className="fp"><span>fingerprint</span> {g.title}</p>
                        <p className="range">first {fmt(g.first)} · last {fmt(g.last)}</p>
                        <pre className="sample">{g.entries[0].raw}</pre>
                        {g.count > 1 && <p className="more">+ {g.count - 1} more occurrence{g.count > 2 ? 's' : ''} (lines {g.entries.slice(1, 6).map(e => e.line).join(', ')}{g.count > 6 ? '…' : ''})</p>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </main>

      {toast && <div className="toast" role="status">{toast}</div>}
      <footer className="foot">Built by Monette Gordon with React + TypeScript · regex parser and fingerprinting in parser.ts · demo log is invented</footer>
    </>
  );
}

function fmt(t: number | null): string {
  return t ? new Date(t).toISOString().slice(0, 16).replace('T', ' ') : '—';
}

function ago(t: number | null, end: number): string {
  if (!t) return 'unknown';
  const m = Math.round((end - t) / 60000);
  if (m < 1) return 'at end of log';
  if (m < 60) return `${m}m before end`;
  return `${Math.round(m / 60)}h before end`;
}
