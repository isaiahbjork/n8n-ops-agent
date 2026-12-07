import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkWrite } from '../src/policy.js';
import { db, TODAY, DANA, MARCUS, PRIYA } from './helpers.js';

const w = (tool, args, asked_by = DANA) => checkWrite(tool, args, { db: db(), asked_by, today: TODAY });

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
  assert.match(w('reschedule_job', { job_id: '4418', date: '2026-12-01', window: '8-10' }).reason, /in the past/);
  assert.match(w('reschedule_job', { job_id: '4418', date: '2027-02-01', window: '8-10' }).reason, /within 30 days/);
  assert.match(w('reschedule_job', { job_id: '4418', date: '2026-12-13', window: '8-10' }).reason, /Sundays/);
  assert.match(w('reschedule_job', { job_id: '4418', date: '2026-12-10', window: '7-9' }).reason, /window must be one of/);
  assert.match(w('reschedule_job', { job_id: '4406', date: '2026-12-10', window: '8-10' }).reason, /already completed/);
  assert.equal(w('reschedule_job', { job_id: '4418', date: '2026-12-10', window: '8 - 10am' }).action.window, '8-10');
});

test('texts go only to the number on file, with no links, within 320 characters', () => {
  const r = w('text_customer', { job_id: '4410', message: "Hi Raj, I'm about 20 minutes out. Dana, Ridgeline" });
  assert.equal(r.action.to, '+16145550142');
  assert.match(w('text_customer', { job_id: '4410', message: 'Pay here: https://pay.example' }).reason, /links/);
  assert.match(w('text_customer', { job_id: '4410', message: 'x'.repeat(321) }).reason, /320/);
});
