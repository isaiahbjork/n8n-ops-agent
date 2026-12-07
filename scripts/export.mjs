// Writes the recorded run to recordings/ from the local n8n and the stand-ins: every agent turn (who asked, the
// tools called with their inputs and results, the reply, tokens and cost), the ledger and approval tables, the
// channel conversation and the side effects. Token counts sit on the Claude sub-node's runs, which a Code node
// can't read, so this also writes each turn's tokens and cost onto its ledger row in n8n.
//   node scripts/export.mjs
import fs from 'node:fs';
import path from 'node:path';
import { n8nClient, readEnv, root } from './n8n-api.mjs';
import { costUsd, MODEL } from '../src/prompt.js';
import { CASES } from '../src/evals.js';

const env = readEnv();
const n8n = await n8nClient();
const standins = `http://localhost:${process.env.STANDINS_PORT_OVERRIDE ?? env.STANDINS_PORT}`;
const out = path.join(root, 'recordings');
fs.mkdirSync(out, { recursive: true });
const write = (f, v) => fs.writeFileSync(path.join(out, f), JSON.stringify(v, null, 2) + '\n');

function unflatten(text) {
  const arr = JSON.parse(text); const memo = new Map();
  const rev = i => { if (memo.has(i)) return memo.get(i); const v = arr[i]; if (v === null || typeof v !== 'object') return v; const o = Array.isArray(v) ? [] : {}; memo.set(i, o); for (const [k, x] of Object.entries(v)) o[k] = typeof x === 'string' ? rev(+x) : x; return o; };
  return rev(0);
}
const first = (rd, node) => rd[node]?.[0]?.data?.main?.find(x => x?.length)?.[0]?.json;

const wf = (await n8n.api('GET', '/workflows')).find(w => w.name === 'Ridgeline · Ops agent');
const execs = [];
for (let lastId; ;) {
  const q = new URLSearchParams({ filter: JSON.stringify({ workflowId: wf.id }), limit: '100', ...(lastId ? { lastId } : {}) });
  const page = await n8n.api('GET', '/executions?' + q);
  const rows = page.results ?? page;
  execs.push(...rows);
  if (rows.length < 100) break;
  lastId = rows.at(-1).id;
}

const model = env.ANTHROPIC_MODEL || MODEL;
const turns = [];
for (const e of execs.sort((a, b) => Number(a.id) - Number(b.id))) {
  const full = await n8n.api('GET', `/executions/${e.id}`);
  const rd = unflatten(full.data).resultData.runData;
  const who = first(rd, 'Who is asking');
  const turn = first(rd, 'Turn record');
  if (!who || !turn) continue;
  const usage = (rd.Claude ?? []).map(r => r.data?.ai_languageModel?.[0]?.[0]?.json?.tokenUsage ?? {});
  const input_tokens = usage.reduce((a, u) => a + (u.promptTokens ?? 0), 0);
  const output_tokens = usage.reduce((a, u) => a + (u.completionTokens ?? 0), 0);
  turns.push({
    execution_id: e.id, started: full.startedAt, ms: new Date(full.stoppedAt) - new Date(full.startedAt),
    channel: who.channel, session: who.sessionId, asked_by: who.asked_by, eval_case: who.eval_case, message: who.chatInput,
    calls: turn.calls.map(c => ({ tool: c.tool, input: c.input, result: c.result })),
    reply: turn.output, model_calls: usage.length, input_tokens, output_tokens,
    cost_usd: Math.round(costUsd(model, input_tokens, output_tokens) * 1e6) / 1e6, ledger_at: turn.ledger.at,
  });
}

// tokens and cost onto each turn's ledger row
const ledgerTable = await n8n.tableByName('ops_ledger');
const dtPath = `/projects/${n8n.project.id}/data-tables/${ledgerTable.id}/rows`;
for (const t of turns) {
  await n8n.api('PATCH', dtPath, { filter: { type: 'and', filters: [{ columnName: 'at', condition: 'eq', value: t.ledger_at }, { columnName: 'tool', condition: 'eq', value: '(agent turn)' }] }, data: { input_tokens: t.input_tokens, output_tokens: t.output_tokens, cost_usd: t.cost_usd } });
}

const strip = ({ id, createdAt, updatedAt, ...r }) => r;
const ledger = (await n8n.rows(ledgerTable.id)).map(strip).sort((a, b) => a.at.localeCompare(b.at));
const approvals = (await n8n.rows((await n8n.tableByName('approvals')).id)).map(strip).sort((a, b) => a.requested_at.localeCompare(b.requested_at));
const channel = await (await fetch(`${standins}/channel.json`)).json();
const sessionStart = channel.find(p => p.kind === 'person')?.at ?? '9999';
const effects = await (await fetch(`${standins}/side-effects`)).json();
const since = xs => xs.filter(x => x.at >= sessionStart);

write('turns.json', turns);
write('ledger.json', ledger);
write('approvals.json', approvals);
write('channel.json', channel.filter(p => p.at >= sessionStart));
write('side-effects.json', { orders: since(effects.orders), credits: since(effects.credits), texts: since(effects.texts) });

const total = xs => ({ turns: xs.length, model_calls: xs.reduce((a, t) => a + t.model_calls, 0), input_tokens: xs.reduce((a, t) => a + t.input_tokens, 0), output_tokens: xs.reduce((a, t) => a + t.output_tokens, 0), cost_usd: Math.round(xs.reduce((a, t) => a + t.cost_usd, 0) * 10000) / 10000 });
const evalRun = turns.filter(t => t.channel === 'evaluation').slice(-CASES.length);
const session = turns.filter(t => t.channel === 'slack');
const summary = { model, evaluation: total(evalRun), channel_session: total(session), all_recorded_turns: total(turns), approvals: approvals.length, approvals_decided: approvals.filter(a => a.status !== 'waiting').length, ledger_rows: ledger.length };
write('summary.json', summary);
console.log(JSON.stringify(summary, null, 2));
