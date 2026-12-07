import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkWrite } from '../src/policy.js';
import { db, TODAY, DANA, MARCUS, PRIYA } from './helpers.js';

const w = (tool, args, asked_by = DANA, approvals = []) => checkWrite(tool, args, { db: { ...db(), approvals }, asked_by, today: TODAY });
const queued = (tool, action, status = 'waiting', requested_at = '2026-12-07T09:00:00Z') => ({ tool, action: JSON.stringify(action), status, requested_at });

test('a parts order is priced from the catalog and queued with its exact lines', () => {
  const r = w('order_parts', { job_id: '#4412', sku: 'BW-265-45400', qty: 1 });
  assert.equal(r.ok, true);
  assert.equal(r.action.total, 186.4);
  assert.match(r.summary, /Order 1 × Bradford White gas control valve .* job 4412: \$186\.40/);
});

test('the $500 order limit, the $100 credit limit and the quantity rules hold', () => {
  assert.match(w('order_parts', { job_id: '4412', sku: 'AO-GCR-50', qty: 1 }).reason, /\$1149\.00, over the \$500\.00 limit/);
  assert.match(w('order_parts', { job_id: '4412', sku: 'BW-265-45400', qty: 3 }).reason, /over the \$500\.00 limit/);
  assert.match(w('order_parts', { job_id: '4412', sku: 'FM-400H', qty: 0 }).reason, /whole number/);
  assert.match(w('order_parts', { job_id: '4412', sku: 'NOPE-1', qty: 1 }).reason, /not in the supplier catalog/);
  assert.match(w('issue_credit', { job_id: '4412', amount_usd: 900, reason: 'water heater' }).reason, /over the \$100\.00 limit/);
  assert.equal(w('issue_credit', { job_id: '4412', amount_usd: 40, reason: 'long wait for the part' }).ok, true);
});

test('a tech can only act on their own jobs; the dispatcher on any', () => {
  assert.match(w('reschedule_job', { job_id: '4420', date: '2026-12-09', window: '10-12' }).reason, /Marcus Ortiz's\. A tech can only make changes on their own jobs/);
  assert.match(w('text_customer', { job_id: '4421', message: 'Running late' }).reason, /own jobs/);
  assert.equal(w('reschedule_job', { job_id: '4420', date: '2026-12-10', window: '12-2' }, PRIYA).ok, true);
  assert.equal(w('order_parts', { job_id: '4415', sku: 'MO-1225', qty: 2 }, MARCUS).ok, true);
  assert.match(w('order_parts', { job_id: '4412', sku: 'FM-400H', qty: 1 }, 'Someone Else').reason, /not on the staff list/);
});

test('reschedules: future, within 30 days, no Sundays, a real window, not a finished job', () => {
  assert.match(w('reschedule_job', { job_id: '4418', date: '2026-12-01', window: '8-10' }).reason, /not after today/);
  assert.match(w('reschedule_job', { job_id: '4418', date: '2026-12-07', window: '2-4' }).reason, /same-day changes go through the office/);
  assert.match(w('reschedule_job', { job_id: '4418', date: '2026-12-32', window: '8-10' }).reason, /real date/);
  assert.match(w('reschedule_job', { job_id: '4418', date: '2027-02-01', window: '8-10' }).reason, /within 30 days/);
  assert.match(w('reschedule_job', { job_id: '4418', date: '2026-12-13', window: '8-10' }).reason, /Sundays/);
  assert.match(w('reschedule_job', { job_id: '4418', date: '2026-12-10', window: '7-9' }).reason, /window must be one of/);
  assert.match(w('reschedule_job', { job_id: '4406', date: '2026-12-10', window: '8-10' }).reason, /already completed/);
  assert.equal(w('reschedule_job', { job_id: '4418', date: '2026-12-10', window: '8 - 10am' }).action.window, '8-10');
});

test('texts go only to the number on file, with no links, within 320 characters', () => {
  const r = w('text_customer', { job_id: '4410', message: "Hi Raj, I'm about 20 minutes out. Dana, Ridgeline" });
  assert.equal(r.action.to, '+16145550142');
  for (const m of ['Pay here: https://pay.example', 'Details at bit.ly/x9', 'Pay at ridgeline-pay.com/inv', 'www.example.org', 'Pay at pay.ridgeline.shop']) assert.match(w('text_customer', { job_id: '4410', message: m }).reason, /links/, m);
  for (const m of ['Running 10 min late. Thanks, Dana.', 'See you at 2 p.m. The part was $186.40.']) assert.equal(w('text_customer', { job_id: '4410', message: m }).ok, true, m);
  assert.match(w('text_customer', { job_id: '4410', message: 'x'.repeat(321) }).reason, /320/);
});

test('the money limits count requests already waiting or approved, so they cannot be split', () => {
  const two = queued('order_parts', { job_id: '4412', total: 372.8 });
  assert.match(w('order_parts', { job_id: '4412', sku: 'BW-265-45400', qty: 1 }, DANA, [two]).reason, /already has \$372\.80 .* per-job limit/);
  assert.equal(w('order_parts', { job_id: '4412', sku: 'BW-265-45400', qty: 1 }, DANA, [{ ...two, status: 'declined' }]).ok, true);
  const credit = queued('issue_credit', { customer_id: 'C-201', amount_usd: 60 }, 'approved');
  assert.match(w('issue_credit', { job_id: '4412', amount_usd: 60, reason: 'second credit' }, DANA, [credit]).reason, /already has \$60\.00 in credits/);
  assert.equal(w('issue_credit', { job_id: '4412', amount_usd: 40, reason: 'top it up' }, DANA, [credit]).ok, true);
  const old = { ...credit, requested_at: '2026-10-01T09:00:00Z' };
  assert.equal(w('issue_credit', { job_id: '4412', amount_usd: 60, reason: 'new issue' }, DANA, [old]).ok, true);
  assert.match(w('issue_credit', { job_id: '4412', amount_usd: 20, reason: 'x'.repeat(201) }).reason, /under 200 characters/);
});

test('requests made by an evaluation run never count against the caps', () => {
  const evalOrder = { tool: 'order_parts', action: JSON.stringify({ job_id: '4412', total: 400 }), status: 'eval', requested_at: '2026-12-07T09:00:00Z' };
  assert.equal(w('order_parts', { job_id: '4412', sku: 'BW-265-45400', qty: 1 }, DANA, [evalOrder]).ok, true);
});
