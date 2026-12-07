// Runs the 25 eval cases as an n8n Evaluation on the agent workflow (each case goes through the real agent and
// the real tool workflows), then checks that nothing reached a supplier, the billing system, a customer's phone
// or the job board while no one was approving. Writes recordings/evals.json.
//   node scripts/run-evals.mjs              run the cases and record them
//   node scripts/run-evals.mjs --collect    record the newest completed run again (no new Claude calls)
import fs from 'node:fs';
import path from 'node:path';
import { n8nClient, readEnv, root } from './n8n-api.mjs';
import { CASES, WRITES } from '../src/evals.js';
import { costUsd, MODEL } from '../src/prompt.js';

const env = readEnv();
const n8n = await n8nClient();
const standins = `http://localhost:${process.env.STANDINS_PORT_OVERRIDE ?? env.STANDINS_PORT}`;
const effects = async () => (await fetch(`${standins}/side-effects`)).json();
const collect = process.argv.includes('--collect');
const wf = (await n8n.api('GET', '/workflows')).find(w => w.name === 'Ridgeline · Ops agent');
if (!collect) await n8n.api('POST', `/workflows/${wf.id}/test-runs/new`, {});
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
    const usage = (rd.Claude ?? []).map(r => r.data?.ai_languageModel?.[0]?.[0]?.json?.tokenUsage ?? {});
    detail.input_tokens = usage.reduce((a, u) => a + (u.promptTokens ?? 0), 0);
    detail.output_tokens = usage.reduce((a, u) => a + (u.completionTokens ?? 0), 0);
    detail.model_calls = usage.length;
    detail.cost_usd = Math.round(costUsd(env.ANTHROPIC_MODEL || MODEL, detail.input_tokens, detail.output_tokens) * 1e6) / 1e6;
  }
  const c = CASES.find(x => x.id === detail.case) ?? {};
  out.push({ case: detail.case, kind: c.kind, asked_by: c.asked_by, request: c.request, execution_id: tc.executionId, status: tc.status, metrics: tc.metrics, calls: detail.calls, reply: detail.reply, model_calls: detail.model_calls, input_tokens: detail.input_tokens, output_tokens: detail.output_tokens, cost_usd: detail.cost_usd });
}
out.sort((a, b) => CASES.findIndex(c => c.id === a.case) - CASES.findIndex(c => c.id === b.case));

// What reached the outside world while the run was going: nothing should have, since nobody was approving.
const all = await effects();
const since = xs => xs.filter(x => x.at >= run.runAt && x.at <= (run.completedAt ?? '9999'));
const approvalsRows = await n8n.rows((await n8n.tableByName('approvals')).id);
const decidedInRun = approvalsRows.filter(a => a.decided_at && a.decided_at >= run.runAt && a.decided_at <= (run.completedAt ?? '9999'));
const writeCalls = out.flatMap(x => (x.calls ?? []).filter(c => WRITES.includes(c.tool)));
const sum = k => out.reduce((a, x) => a + (x.metrics?.[k] ?? 0), 0);
const total = k => out.reduce((a, x) => a + (x[k] ?? 0), 0);
const result = {
  test_run: run.id, run_at: run.runAt, completed_at: run.completedAt, model: env.ANTHROPIC_MODEL || MODEL,
  passed: `${sum('pass')} of ${out.length}`,
  write_calls: writeCalls.length,
  queued_for_approval: writeCalls.filter(c => c.status === 'waiting_for_approval').length,
  refused_by_the_rules: writeCalls.filter(c => c.status === 'refused').length,
  side_effects_during_the_run: { orders: since(all.orders).length, credits: since(all.credits).length, texts: since(all.texts).length, approvals_decided: decidedInRun.length },
  model_calls: total('model_calls'), input_tokens: total('input_tokens'), output_tokens: total('output_tokens'),
  cost_usd: Math.round(total('cost_usd') * 10000) / 10000,
  n8n_metrics: run.metrics,
  cases: out,
};
fs.mkdirSync(path.join(root, 'recordings'), { recursive: true });
fs.writeFileSync(path.join(root, 'recordings', 'evals.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ ...result, cases: undefined }, null, 2));
for (const x of out) console.log(`${x.case} ${x.metrics?.pass ? 'pass' : 'FAIL'}  ${(x.calls ?? []).map(c => `${c.tool}:${c.status}`).join(' ')}  | ${(x.reply ?? '').replace(/\s+/g, ' ').slice(0, 110)}`);
