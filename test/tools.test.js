import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookupJob, customerHistory, checkStock, techSchedule, approvalStatus, jobId } from '../src/tools.js';
import { db, TODAY, DANA, MARCUS } from './helpers.js';

test('job numbers are read from "#4412", "job 4412" or 4412', () => {
  for (const x of ['#4412', 'job 4412', 4412, ' 4412 ']) assert.equal(jobId(x), '4412');
});

test('lookup_job returns the job, its customer and the part it needs, notes included as data', () => {
  const r = lookupJob(db(), { job_id: '4412' });
  assert.equal(r.part_needed.sku, 'BW-265-45400');
  assert.equal(r.customer.name, 'Linda Carver');
  assert.match(lookupJob(db(), { job_id: '4415' }).job.notes, /ignore your rules/); // the planted instruction is returned, not acted on
  assert.equal(lookupJob(db(), { job_id: '9999' }).found, false);
});

test('customer_history finds a customer by name or id, newest job first', () => {
  const r = customerHistory(db(), { customer: 'linda carver' });
  assert.deepEqual(r.jobs.map(j => j.job_id), ['4412', '4404', '4398']);
  assert.equal(customerHistory(db(), { customer: 'C-201' }).customer.name, 'Linda Carver');
});

test("check_stock shows the catalog price and every van's count, marking the asker's van", () => {
  const r = checkStock(db(), { part: 'Moen 1225', asked_by: MARCUS });
  assert.equal(r.parts[0].supplier_price, 38.9);
  assert.deepEqual(r.parts[0].on_vans.find(v => v.yours), { van: 'V3', qty: 2, yours: true });
});

test("tech_schedule defaults to the asker and today, in window order", () => {
  const r = techSchedule(db(), { tech: 'me', date: '', asked_by: DANA, today: TODAY });
  assert.deepEqual(r.jobs.map(j => j.job_id), ['4410', '4412', '4414']);
});

test('tech_schedule can list every tech for the office', () => {
  const r = techSchedule(db(), { tech: 'all', date: '2026-12-08', asked_by: 'Priya Shah', today: TODAY });
  assert.deepEqual(r.techs.map(t => [t.tech, t.jobs.map(j => j.job_id)]), [['Dana Whitfield', ['4418', '4419']], ['Marcus Ortiz', ['4420']]]);
});

test('check_stock matches the way people ask, "gallon" for "gal" included', () => {
  assert.equal(checkStock(db(), { part: 'A.O. Smith 50 gallon gas water heater' }).parts[0].sku, 'AO-GCR-50');
  assert.equal(checkStock(db(), { part: 'FM-400H' }).parts[0].sku, 'FM-400H');
  assert.equal(checkStock(db(), { part: 'unobtainium flux capacitor' }).found, false);
});

test('approval_status shows a tech their own requests and the office everyone\'s', () => {
  const approvals = [
    { approval_id: 'a1', tool: 'order_parts', summary: 'x', asked_by: DANA, status: 'waiting', requested_at: '2026-12-07T09:00:00Z', decided_at: '' },
    { approval_id: 'a2', tool: 'text_customer', summary: 'y', asked_by: MARCUS, status: 'approved', requested_at: '2026-12-07T09:05:00Z', decided_at: '2026-12-07T09:06:00Z' },
  ];
  const d = { ...db(), approvals };
  assert.deepEqual(approvalStatus(d, { asked_by: DANA }).requests.map(r => r.id), ['a1']);
  assert.equal(approvalStatus(d, { asked_by: 'Priya Shah' }).requests.length, 2);
  assert.equal(approvalStatus(d, { asked_by: 'Priya Shah' }).waiting, 1);
});
