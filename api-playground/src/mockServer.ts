// An in-browser mock REST API, served from URLs starting with mock://api.
// It behaves like a small, well-mannered NestJS-style service: pagination, validation (422),
// not-found (404), auth (401), proper 201/204 codes and JSON error bodies.
import type { Method } from './types';

export const MOCK_PREFIX = 'mock://api';
export const MOCK_TOKEN = 'demo-token-123';

interface Patient {
  id: number;
  name: string;
  nhsNumber: string;
  ward: string;
  admitted: string;
}

const seed = (): Patient[] => [
  { id: 1, name: 'Aisha Khan', nhsNumber: '943 476 5919', ward: 'Cardiology', admitted: '2026-11-18' },
  { id: 2, name: 'Tom Fraser', nhsNumber: '485 777 3456', ward: 'Orthopaedics', admitted: '2026-11-19' },
  { id: 3, name: 'Morag Wilson', nhsNumber: '401 023 2137', ward: 'Cardiology', admitted: '2026-11-20' },
  { id: 4, name: 'Daniel Okafor', nhsNumber: '613 240 8809', ward: 'Respiratory', admitted: '2026-11-21' },
  { id: 5, name: 'Priya Shah', nhsNumber: '732 118 4590', ward: 'Maternity', admitted: '2026-11-22' },
  { id: 6, name: 'Euan MacLeod', nhsNumber: '559 304 7712', ward: 'Orthopaedics', admitted: '2026-11-24' },
  { id: 7, name: 'Grace Lee', nhsNumber: '268 991 0043', ward: 'Respiratory', admitted: '2026-11-25' },
];

let patients = seed();
let nextId = patients.length + 1;
export const resetMock = () => { patients = seed(); nextId = patients.length + 1; };

export interface MockReply { status: number; body?: unknown; headers?: Record<string, string> }

const STATUS_TEXT: Record<number, string> = {
  200: 'OK', 201: 'Created', 204: 'No Content', 400: 'Bad Request', 401: 'Unauthorized',
  404: 'Not Found', 405: 'Method Not Allowed', 422: 'Unprocessable Entity', 500: 'Internal Server Error',
};
export const statusText = (s: number) => STATUS_TEXT[s] ?? '';

const error = (status: number, message: string, details?: unknown): MockReply =>
  ({ status, body: { statusCode: status, error: statusText(status), message, ...(details ? { details } : {}) } });

function validate(input: unknown, partial: boolean): { ok: true; value: Partial<Patient> } | { ok: false; errors: string[] } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, errors: ['body must be a JSON object'] };
  const b = input as Record<string, unknown>;
  const errors: string[] = [];
  const out: Partial<Patient> = {};
  const need = (k: keyof Patient) => !partial || k in b;
  if (need('name')) {
    if (typeof b.name !== 'string' || b.name.trim().length < 2) errors.push('name must be a string of at least 2 characters');
    else out.name = b.name.trim();
  }
  if (need('nhsNumber')) {
    const digits = typeof b.nhsNumber === 'string' ? b.nhsNumber.replace(/\s/g, '') : '';
    if (!/^\d{10}$/.test(digits)) errors.push('nhsNumber must be 10 digits, e.g. "943 476 5919"');
    else out.nhsNumber = `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  if (need('ward')) {
    if (typeof b.ward !== 'string' || !b.ward.trim()) errors.push('ward is required');
    else out.ward = b.ward.trim();
  }
  if ('admitted' in b) {
    if (typeof b.admitted !== 'string' || Number.isNaN(Date.parse(b.admitted))) errors.push('admitted must be an ISO date');
    else out.admitted = b.admitted;
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

export function handleMock(method: Method, url: string, headers: Record<string, string>, rawBody: string): MockReply {
  const u = new URL(url.replace(/^mock:\/\/api/, 'http://mock.local'));
  const path = u.pathname.replace(/\/+$/, '') || '/';
  const auth = Object.entries(headers).find(([k]) => k.toLowerCase() === 'authorization')?.[1] ?? '';

  let body: unknown = undefined;
  if (rawBody.trim() && method !== 'GET' && method !== 'DELETE') {
    try { body = JSON.parse(rawBody); } catch (e) { return error(400, 'Malformed JSON body', String((e as Error).message)); }
  }

  if (path === '/' || path === '/health') {
    return { status: 200, body: { status: 'ok', service: 'mock-patient-api', version: '1.4.0', endpoints: ['GET /patients', 'GET /patients/:id', 'POST /patients', 'PATCH /patients/:id', 'PUT /patients/:id', 'DELETE /patients/:id', 'GET /admin/stats (Bearer token)'] } };
  }

  if (path === '/admin/stats') {
    if (auth !== `Bearer ${MOCK_TOKEN}`) return { ...error(401, `Missing or invalid bearer token. Try: ${MOCK_TOKEN}`), headers: { 'www-authenticate': 'Bearer' } };
    const byWard: Record<string, number> = {};
    patients.forEach(p => (byWard[p.ward] = (byWard[p.ward] ?? 0) + 1));
    return { status: 200, body: { totalPatients: patients.length, byWard } };
  }

  if (path === '/patients') {
    if (method === 'GET') {
      const q = (u.searchParams.get('search') ?? '').toLowerCase();
      const ward = u.searchParams.get('ward');
      const limit = Math.min(50, Math.max(1, Number(u.searchParams.get('limit') ?? 5) || 5));
      const page = Math.max(1, Number(u.searchParams.get('page') ?? 1) || 1);
      const filtered = patients.filter(p => (!q || p.name.toLowerCase().includes(q)) && (!ward || p.ward.toLowerCase() === ward.toLowerCase()));
      const data = filtered.slice((page - 1) * limit, page * limit);
      return {
        status: 200,
        body: { data, meta: { page, limit, total: filtered.length, totalPages: Math.max(1, Math.ceil(filtered.length / limit)) } },
        headers: { 'x-total-count': String(filtered.length) },
      };
    }
    if (method === 'POST') {
      const v = validate(body, false);
      if (!v.ok) return error(422, 'Validation failed', v.errors);
      const created: Patient = { id: nextId++, admitted: new Date().toISOString().slice(0, 10), ...(v.value as Omit<Patient, 'id' | 'admitted'>) };
      patients.push(created);
      return { status: 201, body: created, headers: { location: `/patients/${created.id}` } };
    }
    return { ...error(405, `${method} not allowed on /patients`), headers: { allow: 'GET, POST' } };
  }

  const m = /^\/patients\/(\d+)$/.exec(path);
  if (m) {
    const id = Number(m[1]);
    const idx = patients.findIndex(p => p.id === id);
    if (idx === -1) return error(404, `Patient ${id} not found`);
    if (method === 'GET') return { status: 200, body: patients[idx] };
    if (method === 'DELETE') { patients.splice(idx, 1); return { status: 204 }; }
    if (method === 'PATCH' || method === 'PUT') {
      const v = validate(body, method === 'PATCH');
      if (!v.ok) return error(422, 'Validation failed', v.errors);
      patients[idx] = { ...patients[idx], ...v.value, id };
      return { status: 200, body: patients[idx] };
    }
    return error(405, `${method} not allowed`);
  }

  return error(404, `Cannot ${method} ${path}`);
}
