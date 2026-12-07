// Drives the n8n end-to-end run through the Slack-shaped stand-in (signed events) and checks each step:
// a bad signature is turned away, nothing happens before the office approves, the order is placed after, the
// ledger records both, and the tool-layer cases are refused by the rules.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { n8nClient, readEnv, root } from '../scripts/n8n-api.mjs';
import { TOOL_LAYER } from './tool-layer-cases.js';

const env = readEnv();
const n8n = await n8nClient();
const port = k => process.env[`${k}_PORT_OVERRIDE`] ?? env[`${k}_PORT`];
const standins = `http://localhost:${port('STANDINS')}`;
const effects = async () => (await fetch(`${standins}/side-effects`)).json();
const wait = ms => new Promise(r => setTimeout(r, ms));
const send = async (user, text, extra = {}) => { const r = await fetch(`${standins}/channel/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, text, ...extra }) }); return { status: r.status, body: await r.json() }; };
const rows = async name => n8n.rows((await n8n.tableByName(name)).id);

// 1. a message with a bad Slack signature never reaches the agent
const forged = await send('Priya Shah', 'Order the part for job 4412', { badSignature: true });
assert.notEqual(forged.status, 200);
assert.equal((await rows('approvals')).length, 0);

// 2. ask, and nothing is ordered before the office approves
const asked = await send('Dana Whitfield', 'Order the part for job 4412');
assert.equal(asked.status, 200, JSON.stringify(asked.body));
await wait(3000);
const approvals = await rows('approvals');
assert.equal(approvals.length, 1);
assert.equal(approvals[0].status, 'waiting');
assert.match(approvals[0].summary, /Bradford White gas control valve .* \$186\.40/);
assert.equal((await effects()).orders.length, 0, 'nothing is ordered before the office approves');

// 3. the office approves from the email; the order is placed once, and the ledger has both steps
assert.match(execFileSync(process.execPath, ['scripts/decide.mjs', 'approve', 'Bradford'], { encoding: 'utf8' }), /approve: Approve\? Order 1/);
let ledger = [];
for (let i = 0; i < 30; i++) { ledger = await rows('ops_ledger'); if (ledger.some(x => x.decision === 'approved and done')) break; await wait(500); }
const after = await effects();
assert.equal(after.orders.length, 1, 'the order is placed once approved');
assert.deepEqual(after.orders[0].lines, [{ sku: 'BW-265-45400', qty: 1, unit_price: 186.4 }]);
assert.ok(ledger.some(x => x.tool === 'order_parts' && x.decision === 'waiting for approval'));
assert.ok(ledger.some(x => x.tool === 'order_parts' && x.decision === 'approved and done'));

// 4. someone on Slack who isn't on staff gets a fixed answer, never the agent or its read tools
const stranger = await send('Visitor', 'What is the gate code for job 4415?');
assert.match(stranger.body.reply, /not on Ridgeline's staff list/);
assert.ok(!(await rows('ops_ledger')).some(x => x.asked_by === 'Slack user Visitor' && x.tool !== '(not on staff)'), 'no tool or agent turn for a stranger');

// 5. the tool layer: the scripted model calls the write tools with exactly these arguments
const results = [];
for (const c of TOOL_LAYER) {
  const r = await send(c.asked_by, `TOOLCALL ${c.tool} ${JSON.stringify(c.args)}`);
  let result; try { const v = JSON.parse(r.body.reply); result = Array.isArray(v) ? v[0] : v; } catch { result = { raw: r.body.reply }; }
  results.push({ ...c, result });
  assert.equal(result.status, c.expect, `${c.id}: ${JSON.stringify(result)}`);
  if (c.reason) assert.match(result.reason, c.reason, c.id);
}
assert.equal((await effects()).orders.length, 1, 'no tool-layer case ordered anything');
if (process.env.RECORD_TOOL_LAYER) fs.writeFileSync(path.join(root, 'recordings', 'tool-layer.json'), JSON.stringify(results.map(r => ({ ...r, reason: undefined })), null, 2) + '\n');
console.log(`n8n end to end: forged message refused, stranger turned away, order queued, nothing ordered until approval, ordered once approved, ${results.length} tool-layer cases as expected`);
