import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root } from './helpers.js';

const dir = path.join(root, 'workflows');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
const load = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

test('the committed workflows are what scripts/build-workflows.mjs makes from src/', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-build-'));
  execFileSync(process.execPath, [path.join(root, 'scripts', 'build-workflows.mjs'), '--out', tmp], { stdio: 'pipe' });
  assert.deepEqual(fs.readdirSync(tmp).sort(), files.sort());
  for (const f of files) assert.equal(fs.readFileSync(path.join(tmp, f), 'utf8'), fs.readFileSync(path.join(dir, f), 'utf8'), `rebuild and commit ${f}`);
  fs.rmSync(tmp, { recursive: true });
});

test('every Code node compiles and every connection points at a real node', () => {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  for (const f of files) {
    const w = load(f);
    for (const n of w.nodes.filter(x => x.type === 'n8n-nodes-base.code')) assert.doesNotThrow(() => new AsyncFunction('$', '$input', '$runIndex', '$env', n.parameters.jsCode), `${f}: ${n.name}`);
    const names = new Set(w.nodes.map(n => n.name));
    for (const [from, types] of Object.entries(w.connections)) for (const outs of Object.values(types)) for (const out of outs) for (const c of out) assert.ok(names.has(c.node), `${f}: ${from} -> ${c.node}`);
  }
});

test('the agent has nine tools; the MCP server has only four that read the job board', () => {
  const tools = w => w.nodes.filter(n => n.type === '@n8n/n8n-nodes-langchain.toolWorkflow').map(n => n.name).sort();
  assert.deepEqual(tools(load('ops-agent.json')), ['approval_status', 'check_stock', 'customer_history', 'issue_credit', 'lookup_job', 'order_parts', 'reschedule_job', 'tech_schedule', 'text_customer']);
  assert.deepEqual(tools(load('mcp-read-tools.json')), ['check_stock', 'customer_history', 'lookup_job', 'tech_schedule']);
});

test('no write tool can reach a side effect except through the approval workflow', () => {
  for (const t of ['order_parts', 'reschedule_job', 'issue_credit', 'text_customer']) {
    const w = load(`tool-${t}.json`);
    const kinds = w.nodes.map(n => n.type);
    assert.ok(!kinds.includes('n8n-nodes-base.httpRequest'), `${t} makes no HTTP call itself`);
    assert.ok(!w.nodes.some(n => n.type === 'n8n-nodes-base.dataTable' && n.parameters.operation === 'update'), `${t} changes no row itself`);
    assert.equal(w.nodes.find(n => n.type === 'n8n-nodes-base.executeWorkflow').parameters.workflowId.cachedResultName, 'Ridgeline · Approve and apply');
  }
  // In the approval workflow, the only edges into a side effect come from "Which action", whose only way in is
  // "Still allowed?" (the rules again), which is reached only through the "approved" output of "Approved?".
  const a = load('approve-and-apply.json');
  const into = name => Object.entries(a.connections).flatMap(([from, t]) => (t.main ?? []).flatMap((outs, i) => outs.filter(c => c.node === name).map(() => `${from}#${i}`)));
  for (const effect of ['Place the order', 'Move the job', 'Issue the credit', 'Send the text']) assert.deepEqual(into(effect).map(x => x.split('#')[0]), ['Which action'], effect);
  assert.deepEqual(into('Which action'), ['Still allowed?#0']);
  assert.deepEqual(into('Still allowed?'), ['Check again#0']);
  assert.deepEqual(into('Now: jobs'), ['Approved?#0']);
  assert.deepEqual(into('Approved?'), ['Ask the office and wait#0']);
});

test('the exports carry no credentials and no secrets', () => {
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!text.includes('sk' + '-ant-'), f);
    assert.ok(load(f).nodes.every(n => !n.credentials), `${f}: credentials are attached by provision.mjs`);
  }
});
