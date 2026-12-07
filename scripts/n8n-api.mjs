// A small client for the local n8n's REST API (the one its editor uses), shared by the scripts.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function readEnv() {
  const file = Object.fromEntries(fs.readFileSync(path.join(root, '.env.example'), 'utf8')
    .split('\n').filter(l => /^\w+=/.test(l)).map(l => l.split(/=(.*)/s).slice(0, 2)));
  return { ...file, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k in file)) };
}

export async function n8nClient({ setupOwner = false } = {}) {
  const env = readEnv();
  const base = process.env.N8N_URL || `http://localhost:${process.env.N8N_PORT_OVERRIDE || env.N8N_PORT}`;
  let cookie = '';
  async function api(method, p, body) {
    const r = await fetch(base + '/rest' + p, {
      method,
      headers: { 'content-type': 'application/json', 'browser-id': 'ops-agent-scripts', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const t = await r.text();
    if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${t.slice(0, 400)}`);
    return t ? (JSON.parse(t).data ?? JSON.parse(t)) : null;
  }
  for (let i = 0; ; i++) {
    try { const r = await fetch(base + '/healthz/readiness'); if (r.ok) break; } catch {}
    if (i > 60) throw new Error(`n8n is not answering at ${base} (start it with ./scripts/up.sh)`);
    await new Promise(r => setTimeout(r, 1000));
  }
  if (setupOwner) {
    const settings = await api('GET', '/settings');
    if (settings.userManagement?.showSetupOnFirstLoad) {
      await api('POST', '/owner/setup', { email: env.N8N_OWNER_EMAIL, firstName: 'Ridgeline', lastName: 'Office', password: env.N8N_OWNER_PASSWORD });
    }
  }
  // n8n rate-limits /login, so a session cookie is reused while it is still valid
  const cache = path.join(os.tmpdir(), `n8n-session-${new URL(base).port}.txt`);
  try { cookie = fs.readFileSync(cache, 'utf8').trim(); await api('GET', '/login'); } catch {
    cookie = '';
    await api('POST', '/login', { emailOrLdapLoginId: env.N8N_OWNER_EMAIL, password: env.N8N_OWNER_PASSWORD });
    fs.writeFileSync(cache, cookie, { mode: 0o600 });
  }
  const project = await api('GET', '/projects/personal');
  const dt = `/projects/${project.id}/data-tables`;
  return {
    base, api, project,
    async dataTables() { const r = await api('GET', dt); return r.data ?? r; },
    createDataTable: (name, cols) => api('POST', dt, { name, columns: cols.map(([n, type]) => ({ name: n, type })) }),
    deleteDataTable: id => api('DELETE', `${dt}/${id}`),
    insertRows: (id, rows) => api('POST', `${dt}/${id}/insert`, { data: rows, returnType: 'count' }),
    async rows(id) {
      const out = [];
      for (let skip = 0; ; skip += 100) {
        const r = await api('GET', `${dt}/${id}/rows?skip=${skip}&take=100`);
        const page = r.data ?? r;
        out.push(...page);
        if (page.length < 100) return out;
      }
    },
    async tableByName(name) { return (await this.dataTables()).find(t => t.name === name); },
  };
}
