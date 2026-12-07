// Sets up a local n8n for the ops agent: owner account, Data Tables (seeded from data/ and the eval cases),
// the SMTP and Anthropic credentials, then imports the 12 workflows, wires their ids together and activates
// the agent, the MCP server and the daily summary.
//   node scripts/provision.mjs            keeps approvals and the ledger
//   node scripts/provision.mjs --reset    empties them and reseeds the job board (before a recording)
//
// The Anthropic credential is created inside the container from its own environment (docker exec), so the
// key never passes through this script, a file in the repo or the terminal.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { n8nClient, readEnv, root } from './n8n-api.mjs';
import { CASES } from '../src/evals.js';
import { TOOLS, LEDGER_COLS, APPROVAL_COLS } from './build-workflows.mjs';

const env = readEnv();
const reset = process.argv.includes('--reset');
const STACK = process.env.STACK || 'ops-agent';
const n8n = await n8nClient({ setupOwner: true });
const data = f => JSON.parse(fs.readFileSync(path.join(root, 'data', `${f}.json`), 'utf8'));
const typeOf = v => (typeof v === 'number' ? 'number' : 'string');
const colsOf = rows => Object.keys(rows[0]).map(k => [k, typeOf(rows[0][k])]);

const SEEDED = { staff: data('staff'), jobs: data('jobs'), customers: data('customers'), catalog: data('catalog'), van_stock: data('van_stock'), agent_evals: CASES.map(c => ({ case_id: c.id, kind: c.kind, asked_by: c.asked_by, request: c.request })) };
const TABLES = { ...Object.fromEntries(Object.entries(SEEDED).map(([k, rows]) => [k, colsOf(rows)])), approvals: APPROVAL_COLS.map(([c, t]) => [c, t ?? 'string']), ops_ledger: LEDGER_COLS.map(([c, t]) => [c, t ?? 'string']) };
const existing = await n8n.dataTables();
const ids = {};
for (const [name, cols] of Object.entries(TABLES)) {
  let t = existing.find(x => x.name === name);
  // reference data is always reloaded; the job board, approvals and ledger only on --reset
  if (t && (reset || (name in SEEDED && name !== 'jobs'))) { await n8n.deleteDataTable(t.id); t = null; }
  if (!t) {
    t = await n8n.createDataTable(name, cols);
    if (name in SEEDED) await n8n.insertRows(t.id, SEEDED[name]);
  }
  ids[name] = t.id;
}

// ---- credentials
const creds = await n8n.api('GET', '/credentials');
const smtp = creds.find(c => c.name === 'Mailpit SMTP (local)')
  ?? await n8n.api('POST', '/credentials', { name: 'Mailpit SMTP (local)', type: 'smtp', data: { user: '', password: '', host: `${STACK}-mailpit`, port: 1025, secure: false, disableStartTls: true } });
for (const c of creds.filter(c => c.name === 'Anthropic (container env)')) await n8n.api('DELETE', `/credentials/${c.id}`);
const inContainer = `
const base = 'http://localhost:5678/rest';
const h = { 'content-type': 'application/json', 'browser-id': 'provision' };
const login = await fetch(base + '/login', { method: 'POST', headers: h, body: JSON.stringify({ emailOrLdapLoginId: process.env.OWNER_EMAIL, password: process.env.OWNER_PASSWORD }) });
const cookie = login.headers.get('set-cookie').split(';')[0];
const key = process.env.ANTHROPIC_API_KEY || 'test-model';
const r = await fetch(base + '/credentials', { method: 'POST', headers: { ...h, cookie }, body: JSON.stringify({ name: 'Anthropic (container env)', type: 'anthropicApi', data: { apiKey: key, url: process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com' } }) });
const j = await r.json();
console.log(JSON.stringify({ id: j.data.id, name: j.data.name, live: Boolean(process.env.ANTHROPIC_API_KEY) }));`;
const anthropic = JSON.parse(execFileSync('docker', ['exec', '-e', `OWNER_EMAIL=${env.N8N_OWNER_EMAIL}`, '-e', `OWNER_PASSWORD=${env.N8N_OWNER_PASSWORD}`, `${STACK}-n8n`, 'node', '--input-type=module', '-e', inContainer], { encoding: 'utf8' }).trim().split('\n').pop());

// ---- workflows
const load = f => JSON.parse(fs.readFileSync(path.join(root, 'workflows', f), 'utf8'));
const names = ['approve-and-apply.json', ...TOOLS.map(t => `tool-${t.name}.json`), 'ops-agent.json', 'mcp-read-tools.json', 'daily-summary.json'].map(f => load(f).name);
for (const w of await n8n.api('GET', '/workflows')) {
  if (!names.includes(w.name)) continue;
  if (w.active) await n8n.api('POST', `/workflows/${w.id}/deactivate`, {}).catch(() => {});
  await n8n.api('POST', `/workflows/${w.id}/archive`, {}).catch(() => {});
  await n8n.api('DELETE', `/workflows/${w.id}`).catch(() => {});
}
const withSmtp = wf => { for (const n of wf.nodes) if (n.type === 'n8n-nodes-base.emailSend') n.credentials = { smtp: { id: smtp.id, name: smtp.name } }; return wf; };
const point = (node, id, name) => { node.parameters.workflowId = { __rl: true, mode: 'list', value: id, cachedResultName: name }; };

// n8n only runs a sub-workflow that is published (active), so every workflow here is activated.
const created = [];
const create = async wf => { const w = await n8n.api('POST', '/workflows', wf); created.push(w); return w; };
const approve = await create(withSmtp(load('approve-and-apply.json')));
const toolIds = {};
for (const t of TOOLS) {
  const wf = load(`tool-${t.name}.json`);
  for (const n of wf.nodes) if (n.type === 'n8n-nodes-base.executeWorkflow') point(n, approve.id, approve.name);
  toolIds[t.name] = (await create(wf)).id;
}
const pointTools = wf => { for (const n of wf.nodes) if (n.type === '@n8n/n8n-nodes-langchain.toolWorkflow') point(n, toolIds[n.name], `Ridgeline · tool · ${n.name}`); return wf; };
const agentWf = pointTools(load('ops-agent.json'));
for (const n of agentWf.nodes) {
  if (n.type === '@n8n/n8n-nodes-langchain.lmChatAnthropic') n.credentials = { anthropicApi: { id: anthropic.id, name: anthropic.name } };
  if (n.type === 'n8n-nodes-base.evaluationTrigger') n.parameters.dataTableId = { __rl: true, mode: 'id', value: ids.agent_evals }; // looked up by id only
}
const agentCreated = await create(agentWf);
await create(pointTools(load('mcp-read-tools.json')));
await create(withSmtp(load('daily-summary.json')));
for (const w of created) await n8n.api('POST', `/workflows/${w.id}/activate`, { versionId: w.versionId });
await new Promise(r => setTimeout(r, 2000)); // webhooks register a moment after activation
const chat = agentWf.nodes.find(n => n.type === '@n8n/n8n-nodes-langchain.chatTrigger');
console.log(JSON.stringify({
  agent: `${n8n.base}/workflow/${agentCreated.id}`, chat: `${n8n.base}/webhook/${chat.webhookId}/chat`, mcp: `${n8n.base}/mcp/ridgeline-ops`,
  claude: anthropic.live ? 'live (key from the container environment)' : 'test model', tables: Object.keys(ids).length, workflows: names.length, reset,
}, null, 2));
