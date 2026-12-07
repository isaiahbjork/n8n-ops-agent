// Drives the n8n end-to-end run and checks each step: nothing happens before the office approves, the order
// is placed after, and the ledger records both.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { n8nClient, readEnv } from '../scripts/n8n-api.mjs';

const env = readEnv();
const n8n = await n8nClient();
const port = k => process.env[`${k}_PORT_OVERRIDE`] ?? env[`${k}_PORT`];
const standins = `http://localhost:${port('STANDINS')}`;
const effects = async () => (await fetch(`${standins}/side-effects`)).json();
const wait = ms => new Promise(r => setTimeout(r, ms));

const r = await fetch(`http://localhost:${port('N8N')}/webhook/ops/message`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'Dana Whitfield', text: 'Order the part for job 4412', session: 'ci' }) });
assert.equal(r.status, 200, await r.text());
await wait(3000);
const approvals = await n8n.rows((await n8n.tableByName('approvals')).id);
assert.equal(approvals.length, 1);
assert.equal(approvals[0].status, 'waiting');
assert.match(approvals[0].summary, /Bradford White gas control valve .* \$186\.40/);
assert.equal((await effects()).orders.length, 0, 'nothing is ordered before the office approves');

const decided = execFileSync(process.execPath, ['scripts/decide.mjs', 'approve', 'Bradford'], { encoding: 'utf8' });
assert.match(decided, /approve: Approve\? Order 1/);
for (let i = 0; i < 20 && !(await effects()).orders.length; i++) await wait(500);
const after = await effects();
assert.equal(after.orders.length, 1, 'the order is placed once approved');
assert.deepEqual(after.orders[0].lines, [{ sku: 'BW-265-45400', qty: 1, unit_price: 186.4 }]);
const ledger = await n8n.rows((await n8n.tableByName('ops_ledger')).id);
assert.ok(ledger.some(x => x.tool === 'order_parts' && x.decision === 'waiting for approval'));
assert.ok(ledger.some(x => x.tool === 'order_parts' && x.decision === 'approved and done' && x.approver === 'Priya Shah'));
console.log('n8n end to end: order queued, nothing ordered until approval, ordered once approved, both in the ledger');
