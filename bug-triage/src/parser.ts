export type Level = 'fatal' | 'error' | 'warn' | 'info' | 'debug';

export interface LogEntry {
  line: number;
  time: number | null;
  level: Level;
  service: string;
  message: string;
  stack: string[];
  raw: string;
}

export interface Group {
  fingerprint: string;
  title: string;
  level: Level;
  services: string[];
  entries: LogEntry[];
  count: number;
  first: number | null;
  last: number | null;
  score: number;
  priority: 'P1' | 'P2' | 'P3' | 'P4';
}

const LEVEL_WEIGHT: Record<Level, number> = { fatal: 10, error: 6, warn: 2, info: 0.5, debug: 0.1 };
const LEVEL_ORDER: Level[] = ['fatal', 'error', 'warn', 'info', 'debug'];

const TS = String.raw`(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)`;
const LVL = String.raw`(FATAL|CRITICAL|CRIT|EMERG(?:ENCY)?|ALERT|ERROR|ERR|WARN(?:ING)?|NOTICE|INFO|DEBUG|TRACE)`;
// e.g. "2026-11-20 09:14:02.113 ERROR [api] Something broke"
//      "[2026-11-20T09:14:02Z] [warn] [billing] Slow query"
const LINE_RE = new RegExp(String.raw`^\[?${TS}?\]?\s*[\[(]?${LVL}[\])]?:?\s*(?:[\[(]([\w.\-/]+)[\])]:?\s*)?(.*)$`, 'i');
// "PHP Fatal error:  Uncaught TypeError: ..." / "PHP Warning:  Undefined index ..."
const PHP_RE = new RegExp(String.raw`^\[?${TS}?\]?\s*PHP (Fatal error|Warning|Notice|Deprecated|Parse error):\s*(.*)$`, 'i');
// Bare JS / Java exception lines: "TypeError: Cannot read properties of undefined"
const BARE_ERR_RE = /^(?:Uncaught\s+)?([A-Z][\w$.]*(?:Error|Exception))(?::\s*(.*))?$/;
const CONTINUATION_RE = /^(\s+|at\s|Caused by|#\d+\s|Stack trace:|\.\.\.\s*\d+ more|thrown in\s)/;

function normaliseLevel(s: string): Level {
  const l = s.toLowerCase();
  if (/fatal|crit|emerg|alert|parse/.test(l)) return 'fatal';
  if (/err/.test(l)) return 'error';
  if (/warn|deprecated/.test(l)) return 'warn';
  if (/debug|trace/.test(l)) return 'debug';
  return 'info';
}

function parseTime(s: string | undefined): number | null {
  if (!s) return null;
  const t = Date.parse(s.replace(' ', 'T').replace(',', '.'));
  return Number.isNaN(t) ? null : t;
}

/** Split raw log text into entries, attaching stack-trace lines to the entry above them. */
export function parseLog(text: string): LogEntry[] {
  const entries: LogEntry[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const prev = entries[entries.length - 1];
    if (prev && CONTINUATION_RE.test(raw)) {
      prev.stack.push(raw.trimEnd());
      prev.raw += '\n' + raw;
      return;
    }
    let m = LINE_RE.exec(raw);
    if (m) {
      entries.push({ line: i + 1, time: parseTime(m[1]), level: normaliseLevel(m[2]), service: m[3] ?? '', message: m[4].trim(), stack: [], raw });
      return;
    }
    m = PHP_RE.exec(raw);
    if (m) {
      entries.push({ line: i + 1, time: parseTime(m[1]), level: normaliseLevel(m[2]), service: 'php', message: m[3].trim(), stack: [], raw });
      return;
    }
    m = BARE_ERR_RE.exec(raw.trim());
    if (m) {
      entries.push({ line: i + 1, time: null, level: 'error', service: '', message: raw.trim(), stack: [], raw });
      return;
    }
    // Unrecognised line: treat as a continuation if there's something to attach to, otherwise as info.
    if (prev) { prev.stack.push(raw.trimEnd()); prev.raw += '\n' + raw; }
    else entries.push({ line: i + 1, time: null, level: 'info', service: '', message: raw.trim(), stack: [], raw });
  });
  return entries;
}

/** Replace the volatile parts of a message (ids, numbers, emails…) so similar errors share a fingerprint. */
export function fingerprint(message: string): string {
  return message
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '<ip>')
    .replace(/\b0x[0-9a-f]+\b/gi, '<hex>')
    .replace(/\b[0-9a-f]{16,}\b/gi, '<hash>')
    .replace(/(["'`])(?:(?!\1).){1,200}\1/g, '"<str>"')
    .replace(/\b\d+(?:\.\d+)?(?:ms|s|mb|kb|gb|%)?\b/gi, '<n>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function groupEntries(entries: LogEntry[], minLevel: Level = 'warn'): Group[] {
  const maxIdx = LEVEL_ORDER.indexOf(minLevel);
  const map = new Map<string, LogEntry[]>();
  for (const e of entries) {
    if (LEVEL_ORDER.indexOf(e.level) > maxIdx) continue;
    const key = `${e.level}|${e.service}|${fingerprint(e.message)}`;
    const list = map.get(key);
    if (list) list.push(e);
    else map.set(key, [e]);
  }

  const latest = entries.reduce((m, e) => Math.max(m, e.time ?? 0), 0);
  const groups: Group[] = [];
  for (const [key, list] of map) {
    const [level, , fp] = key.split('|') as [Level, string, string];
    const times = list.map(e => e.time).filter((t): t is number => t !== null);
    const last = times.length ? times.reduce((a, b) => Math.max(a, b)) : null;
    const first = times.length ? times.reduce((a, b) => Math.min(a, b)) : null;
    // Recent problems matter more: full weight in the last hour of the log, fading over a day.
    const recency = last && latest ? Math.max(0.3, 1 - (latest - last) / 86_400_000) : 0.6;
    const score = Math.round(LEVEL_WEIGHT[level] * Math.log2(list.length + 1) * recency * 10) / 10;
    groups.push({
      fingerprint: key,
      title: fp,
      level,
      services: [...new Set(list.map(e => e.service).filter(Boolean))],
      entries: list,
      count: list.length,
      first,
      last,
      score,
      priority: score >= 25 ? 'P1' : score >= 12 ? 'P2' : score >= 5 ? 'P3' : 'P4',
    });
  }
  return groups.sort((a, b) => b.score - a.score);
}

/** Bucket a group's occurrences across the log's full time span, for the mini timeline. */
export function histogram(group: Group, start: number, end: number, buckets = 24): number[] {
  const out = new Array<number>(buckets).fill(0);
  const span = Math.max(1, end - start);
  for (const e of group.entries) {
    if (e.time === null) continue;
    out[Math.min(buckets - 1, Math.floor(((e.time - start) / span) * buckets))]++;
  }
  return out;
}

export function toTicket(g: Group): string {
  const fmt = (t: number | null) => (t ? new Date(t).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : 'unknown');
  const sample = g.entries[0];
  return [
    `**[${g.priority}] ${sample.message.slice(0, 120)}**`,
    '',
    `- Level: ${g.level.toUpperCase()}`,
    `- Service: ${g.services.join(', ') || 'unknown'}`,
    `- Occurrences: ${g.count}`,
    `- First seen: ${fmt(g.first)}`,
    `- Last seen: ${fmt(g.last)}`,
    `- Triage score: ${g.score}`,
    '',
    'Sample log line:',
    '```',
    sample.raw,
    '```',
    '',
    'Steps to reproduce: _TBC_',
    'Expected / actual: _TBC_',
  ].join('\n');
}
