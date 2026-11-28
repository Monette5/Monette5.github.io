// Generates a realistic, deterministic demo log so the app opens mid-use.
// (Invented data — a mix of NestJS, PHP and browser errors from a fictional patient portal.)

function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

export function sampleLog(): string {
  const r = rng(44);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join('');
  const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
  const start = Date.UTC(2026, 10, 20, 6, 0, 0);
  const lines: [number, string][] = [];
  const at = (t: number, s: string) => lines.push([t, s]);
  const ts = (t: number) => new Date(t).toISOString().replace('T', ' ').replace('Z', '');

  for (let i = 0; i < 140; i++) {
    const t = start + Math.floor(r() * 12 * 3600_000);
    const x = r();
    if (x < 0.30) at(t, `${ts(t)} INFO [api] GET /api/appointments/${Math.floor(r() * 9000) + 1000} 200 ${Math.floor(r() * 90) + 12}ms`);
    else if (x < 0.40) at(t, `${ts(t)} WARN [api] Slow query on incidents table took ${Math.floor(r() * 4000) + 1200}ms`);
    else if (x < 0.46) at(t, `${ts(t)} WARN [auth] Failed login for ${pick(['j.smith', 'a.khan', 'r.patel', 'l.brown'])}@nhs-trust.example from 10.0.${Math.floor(r() * 255)}.${Math.floor(r() * 255)}`);
    else if (x < 0.50) at(t, `${ts(t)} INFO [scheduler] Reminder batch sent: ${Math.floor(r() * 400)} SMS`);
  }
  // A burst of the same bug late in the day — should rank highest.
  for (let i = 0; i < 23; i++) {
    const t = start + 9.5 * 3600_000 + Math.floor(r() * 2.4 * 3600_000);
    at(t, `${ts(t)} ERROR [api] TypeError: Cannot read properties of undefined (reading 'beds') at WardService.getCapacity (ward ${uuid()})`);
    at(t + 1, `    at WardService.getCapacity (/app/dist/wards/ward.service.js:88:31)`);
    at(t + 2, `    at WardsController.capacity (/app/dist/wards/wards.controller.js:42:29)`);
  }
  for (let i = 0; i < 9; i++) {
    const t = start + Math.floor(r() * 11 * 3600_000);
    at(t, `${ts(t)} ERROR [billing] Payment provider timeout after 30000ms for invoice INV-${Math.floor(r() * 90000) + 10000}`);
  }
  for (let i = 0; i < 4; i++) {
    const t = start + Math.floor(r() * 6 * 3600_000);
    at(t, `[${ts(t)}] PHP Fatal error:  Uncaught PDOException: SQLSTATE[HY000] [2002] Connection refused in /var/www/legacy/db.php:17`);
    at(t + 1, `Stack trace:`);
    at(t + 2, `#0 /var/www/legacy/db.php(17): PDO->__construct('mysql:host=db...', 'portal', Object(SensitiveParameterValue))`);
    at(t + 3, `#1 /var/www/legacy/reports.php(9): getConnection()`);
    at(t + 4, `  thrown in /var/www/legacy/db.php on line 17`);
  }
  for (let i = 0; i < 12; i++) {
    const t = start + Math.floor(r() * 12 * 3600_000);
    at(t, `${ts(t)} ERROR [web] Unhandled promise rejection: ChunkLoadError: Loading chunk ${Math.floor(r() * 900)} failed.`);
  }
  for (let i = 0; i < 3; i++) {
    const t = start + 11 * 3600_000 + Math.floor(r() * 3600_000);
    at(t, `${ts(t)} FATAL [api] Out of memory: heap limit reached (${Math.floor(r() * 200) + 1900}MB) — process restarting`);
  }
  for (let i = 0; i < 6; i++) {
    const t = start + Math.floor(r() * 12 * 3600_000);
    at(t, `[${ts(t)}] PHP Warning:  Undefined array key "nhs_number" in /var/www/legacy/patients.php on line ${pick([112, 112, 140])}`);
  }
  return lines.sort((a, b) => a[0] - b[0]).map(l => l[1]).join('\n');
}
