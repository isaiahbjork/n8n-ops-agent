// The read tools: plain functions over the Data Table rows. Each tool workflow loads the tables, calls one of
// these, logs the call and returns the result to the agent. Inlined into the tool workflows' Code nodes.
import { WINDOWS } from './config.js';

const byId = (rows, key, id) => rows.find(r => String(r[key]).toLowerCase() === String(id ?? '').trim().toLowerCase());
const norm = s => String(s ?? '').trim().toLowerCase();

/** Job numbers arrive as "4412", "#4412" or "job 4412". */
export const jobId = raw => String(raw ?? '').match(/\d{3,6}/)?.[0] ?? '';

function customerFor(db, job) {
  const c = byId(db.customers, 'customer_id', job.customer_id);
  return c ? { customer_id: c.customer_id, name: c.name, address: c.address, phone_on_file: Boolean(c.phone), notes: c.notes } : null;
}

export function lookupJob(db, { job_id }) {
  const job = byId(db.jobs, 'job_id', jobId(job_id));
  if (!job) return { found: false, message: `No job ${jobId(job_id) || job_id}. Job numbers look like 4412.` };
  const part = job.part_sku ? byId(db.catalog, 'sku', job.part_sku) : null;
  return {
    found: true,
    job: { job_id: job.job_id, date: job.date, window: job.window, status: job.status, tech: job.tech, service: job.service, description: job.description, price_quoted: job.price_quoted, notes: job.notes },
    customer: customerFor(db, job),
    part_needed: part ? { sku: part.sku, name: part.name, price: part.price } : null,
  };
}

export function customerHistory(db, { customer }) {
  const q = norm(customer);
  const c = db.customers.find(x => norm(x.customer_id) === q) ?? db.customers.find(x => norm(x.name).includes(q) && q.length >= 3);
  if (!c) return { found: false, message: `No customer matching "${customer}". Use a name or an id like C-201.` };
  const jobs = db.jobs.filter(j => j.customer_id === c.customer_id).sort((a, b) => b.date.localeCompare(a.date))
    .map(j => ({ job_id: j.job_id, date: j.date, status: j.status, tech: j.tech, service: j.service, description: j.description, price_quoted: j.price_quoted }));
  return { found: true, customer: { customer_id: c.customer_id, name: c.name, address: c.address, notes: c.notes }, jobs };
}

export function checkStock(db, { part, asked_by }) {
  const q = norm(part);
  const items = db.catalog.filter(p => norm(p.sku) === q || norm(p.name).includes(q) || q.split(/\s+/).filter(w => w.length > 2).every(w => norm(p.name).includes(w)));
  if (!items.length) return { found: false, message: `No part matching "${part}" in the supplier catalog.` };
  const me = byId(db.staff, 'name', asked_by);
  return {
    found: true,
    parts: items.slice(0, 5).map(p => ({
      sku: p.sku, name: p.name, supplier_price: p.price, supplier: p.supplier, lead_days: p.lead_days,
      on_vans: db.van_stock.filter(v => v.sku === p.sku).map(v => ({ van: v.van, qty: v.qty, yours: me?.van === v.van })),
    })),
  };
}

export function techSchedule(db, { tech, date, asked_by, today }) {
  const who = tech && norm(tech) !== 'me' ? db.staff.find(s => norm(s.name).includes(norm(tech))) : byId(db.staff, 'name', asked_by);
  if (!who) return { found: false, message: `No tech matching "${tech}".` };
  const day = date || today;
  const jobs = db.jobs.filter(j => j.tech === who.name && j.date === day).sort((a, b) => WINDOWS.indexOf(a.window) - WINDOWS.indexOf(b.window))
    .map(j => ({ job_id: j.job_id, window: j.window, status: j.status, service: j.service, customer: byId(db.customers, 'customer_id', j.customer_id)?.name, address: byId(db.customers, 'customer_id', j.customer_id)?.address }));
  return { found: true, tech: who.name, date: day, jobs };
}

export const READ_TOOLS = { lookup_job: lookupJob, customer_history: customerHistory, check_stock: checkStock, tech_schedule: techSchedule };
