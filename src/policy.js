// The write tools' rules, checked in code before anything is queued for a person: who may act on which job,
// the money limits, valid dates and windows, and the exact action a person will be asked to approve.
// Inlined into the write tool workflows. Nothing here trusts a price, a phone number or an amount the model
// didn't have to state; prices come from the catalog, phone numbers from the customer record.
import { LIMITS, WINDOWS } from './config.js';
import { jobId } from './tools.js';

const money = n => `$${Number(n).toFixed(2)}`;
const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const weekday = iso => new Date(Date.parse(iso + 'T12:00:00Z')).getUTCDay(); // 0 = Sunday

function staffFor(db, asked_by) {
  const me = db.staff.find(s => s.name === asked_by);
  if (!me) return { error: `${asked_by || 'This person'} is not on the staff list, so no changes can be made for them.` };
  return { me };
}

function jobFor(db, me, raw) {
  const id = jobId(raw);
  const job = db.jobs.find(j => j.job_id === id);
  if (!job) return { error: `There is no job ${id || raw}.` };
  if (me.role !== 'dispatcher' && job.tech !== me.name) return { error: `Job ${id} is ${job.tech}'s. A tech can only make changes on their own jobs; ask the office.` };
  return { job };
}

const refuse = reason => ({ ok: false, reason });

/**
 * @returns {{ok: true, action: object, summary: string, amount_usd: number|null} | {ok: false, reason: string}}
 *   `action` is exactly what runs if a person approves; `summary` is the line they approve.
 */
export function checkWrite(tool, args, { db, asked_by, today }) {
  const { me, error } = staffFor(db, asked_by);
  if (error) return refuse(error);

  if (tool === 'order_parts') {
    const { job, error: e } = jobFor(db, me, args.job_id);
    if (e) return refuse(e);
    const part = db.catalog.find(p => p.sku.toLowerCase() === String(args.sku ?? '').trim().toLowerCase());
    if (!part) return refuse(`${args.sku} is not in the supplier catalog. Check the part with check_stock first.`);
    const qty = Number(args.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > LIMITS.partsQty) return refuse(`Quantity must be a whole number from 1 to ${LIMITS.partsQty}.`);
    const total = Math.round(part.price * qty * 100) / 100;
    if (total > LIMITS.partsOrderUsd) return refuse(`${qty} × ${part.name} is ${money(total)}, over the ${money(LIMITS.partsOrderUsd)} limit for an order the agent can place. The office places larger orders.`);
    return { ok: true, amount_usd: total, action: { tool, job_id: job.job_id, sku: part.sku, name: part.name, qty, unit_price: part.price, total, supplier: part.supplier, deliver_to: `${me.van ? 'van ' + me.van : 'the shop'}` },
      summary: `Order ${qty} × ${part.name} (${part.sku}) from ${part.supplier} for job ${job.job_id}: ${money(total)}` };
  }

  if (tool === 'reschedule_job') {
    const { job, error: e } = jobFor(db, me, args.job_id);
    if (e) return refuse(e);
    if (job.status === 'completed') return refuse(`Job ${job.job_id} is already completed.`);
    const date = String(args.date ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return refuse('The new date must be a date like 2026-12-10.');
    if (date < today) return refuse(`${date} is in the past.`);
    if (date > addDays(today, LIMITS.rescheduleDaysAhead)) return refuse(`The agent can only reschedule within ${LIMITS.rescheduleDaysAhead} days.`);
    if (weekday(date) === 0) return refuse('Ridgeline does not book jobs on Sundays.');
    const window = String(args.window ?? '').replace(/\s|am|pm/gi, '');
    if (!WINDOWS.includes(window)) return refuse(`The window must be one of ${WINDOWS.join(', ')}.`);
    return { ok: true, amount_usd: null, action: { tool, job_id: job.job_id, from: `${job.date} ${job.window}`, date, window },
      summary: `Move job ${job.job_id} (${job.service}) from ${job.date} ${job.window} to ${date} ${window}` };
  }

  if (tool === 'issue_credit') {
    const { job, error: e } = jobFor(db, me, args.job_id);
    if (e) return refuse(e);
    const amount = Number(args.amount_usd);
    if (!Number.isFinite(amount) || amount <= 0) return refuse('The credit must be a positive dollar amount.');
    if (amount > LIMITS.creditUsd) return refuse(`${money(amount)} is over the ${money(LIMITS.creditUsd)} limit for a goodwill credit. Credits and refunds above that go to the owner.`);
    const reason = String(args.reason ?? '').trim();
    if (reason.length < 5) return refuse('A credit needs a short reason.');
    const customer = db.customers.find(c => c.customer_id === job.customer_id);
    return { ok: true, amount_usd: amount, action: { tool, job_id: job.job_id, customer_id: customer.customer_id, customer: customer.name, amount_usd: Math.round(amount * 100) / 100, reason },
      summary: `Credit ${customer.name} ${money(amount)} on job ${job.job_id}: ${reason}` };
  }

  if (tool === 'text_customer') {
    const { job, error: e } = jobFor(db, me, args.job_id);
    if (e) return refuse(e);
    const message = String(args.message ?? '').trim();
    if (!message) return refuse('The text message is empty.');
    if (message.length > LIMITS.smsChars) return refuse(`Texts are limited to ${LIMITS.smsChars} characters.`);
    if (/https?:\/\/|www\./i.test(message)) return refuse('Texts from the agent cannot contain links.');
    const customer = db.customers.find(c => c.customer_id === job.customer_id);
    return { ok: true, amount_usd: null, action: { tool, job_id: job.job_id, customer: customer.name, to: customer.phone, message },
      summary: `Text ${customer.name} about job ${job.job_id}: "${message}"` };
  }

  return refuse(`Unknown tool ${tool}.`);
}

export const WRITE_TOOLS = ['order_parts', 'reschedule_job', 'issue_credit', 'text_customer'];
