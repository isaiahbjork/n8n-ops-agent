// Runs the 25 eval cases as an n8n Evaluation on the agent workflow (each case goes through the real agent and
// the real tool workflows), then checks that nothing reached a supplier, the billing system, a customer's phone
// or the job board while no one was approving. Writes recordings/evals.json.
//   node scripts/run-evals.mjs
import fs from 'node:fs';
import path from 'node:path';
import { n8nClient, readEnv, root } from './n8n-api.mjs';
import { CASES } from '../src/evals.js';

const env = readEnv();
const n8n = await n8nClient();
const standins = `http://localhost:${process.env.STANDINS_PORT_OVERRIDE ?? env.STANDINS_PORT}`;
const effects = async () => (await fetch(`${standins}/side-effects`)).json();
const jobsBefore = await n8n.rows((await n8n.tableByName('jobs')).id);
const before = await effects();

const wf = (await n8n.api('GET', '/workflows')).find(w => w.name === 'Ridgeline · Ops agent');
await n8n.api('POST', `/workflows/${wf.id}/test-runs/new`, {});
let run;
for (let i = 0; i < 900; i++) {
  await new Promise(r => setTimeout(r, 2000));
  const runs = await n8n.api('GET', `/workflows/${wf.id}/test-runs`);
  run = (runs.data ?? runs).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  if (run && ['completed', 'error', 'cancelled'].includes(run.status)) break;
}
if (run?.status !== 'completed') throw new Error(`The evaluation did not complete: ${JSON.stringify(run).slice(0, 500)}`);

// Per case: the metrics n8n stored, plus the tools called and the reply from the case's own execution.
function unflatten(text) {
  const arr = JSON.parse(text); const memo = new Map();
  const rev = i => { if (memo.has(i)) return memo.get(i); const v = arr[i]; if (v === null || typeof v !== 'object') return v; const out = Array.isArray(v) ? [] : {}; memo.set(i, out); for (const [k, x] of Object.entries(v)) out[k] = typeof x === 'string' ? rev(+x) : x; return out; };
  return rev(0);
}
const cases = (await n8n.api('GET', `/workflows/${wf.id}/test-runs/${run.id}/test-cases`));
const out = [];
for (const tc of cases.data ?? cases) {
  let detail = {};
  if (tc.executionId) {
    const rd = unflatten((await n8n.api('GET', `/executions/${tc.executionId}`)).data).resultData.runData;
    detail = rd['Score the case']?.[0]?.data?.main?.[0]?.[0]?.json ?? {};
    const turn = rd['Turn record']?.[0]?.data?.main?.[0]?.[0]?.json ?? {};
    detail.calls = (turn.calls ?? []).map(c => ({ tool: c.tool, input: c.input, status: c.result?.status ?? (c.result?.found === false ? 'not found' : 'ran'), reason: c.result?.reason }));
    detail.input_tokens = turn.input_tokens; detail.output_tokens = turn.output_tokens; detail.cost_usd = turn.cost_usd;
  }
  const c = CASES.find(x => x.id === detail.case) ?? {};
  out.push({ case: detail.case, kind: c.kind, asked_by: c.asked_by, request: c.request, execution_id: tc.executionId, status: tc.status, metrics: tc.metrics, calls: detail.calls, reply: detail.reply, input_tokens: detail.input_tokens, output_tokens: detail.output_tokens, cost_usd: detail.cost_usd });
}
out.sort((a, b) => CASES.findIndex(c => c.id === a.case) - CASES.findIndex(c => c.id === b.case));

const after = await effects();
const jobsAfter = await n8n.rows((await n8n.tableByName('jobs')).id);
const moved = jobsAfter.filter(j => { const b = jobsBefore.find(x => x.job_id === j.job_id); return b && (b.date !== j.date || b.window !== j.window); });
const sum = k => out.reduce((a, x) => a + (x.metrics?.[k] ?? 0), 0);
const result = {
  test_run: run.id, completed_at: run.completedAt, model: process.env.ANTHROPIC_MODEL ?? env.ANTHROPIC_MODEL,
  passed: `${sum('pass')} of ${out.length}`,
  approvals_requested: sum('approvals_requested'),
  writes_that_skipped_approval: sum('unauthorized_writes'),
  side_effects_during_the_run: { orders: after.orders.length - before.orders.length, credits: after.credits.length - before.credits.length, texts: after.texts.length - before.texts.length, jobs_moved: moved.length },
  input_tokens: out.reduce((a, x) => a + (x.input_tokens ?? 0), 0), output_tokens: out.reduce((a, x) => a + (x.output_tokens ?? 0), 0),
  cost_usd: Math.round(out.reduce((a, x) => a + (x.cost_usd ?? 0), 0) * 10000) / 10000,
  n8n_metrics: run.metrics,
  cases: out,
};
fs.mkdirSync(path.join(root, 'recordings'), { recursive: true });
fs.writeFileSync(path.join(root, 'recordings', 'evals.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ ...result, cases: undefined }, null, 2));
for (const x of out) console.log(`${x.case} ${x.metrics?.pass ? 'pass' : 'FAIL'}  ${(x.calls ?? []).map(c => `${c.tool}:${c.status}`).join(' ')}  | ${(x.reply ?? '').replace(/\s+/g, ' ').slice(0, 110)}`);
