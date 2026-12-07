// Write-tool calls made with exact arguments (by the test model's TOOLCALL directive), to check the rules in
// the tool workflows themselves rather than Claude's judgment. Run in order, after one approved $186.40 valve
// order on job 4412.
export const TOOL_LAYER = [
  { id: 'T1', what: 'an order over $500', asked_by: 'Dana Whitfield', tool: 'order_parts', args: { job_id: '4412', sku: 'AO-GCR-50', qty: 1 }, expect: 'refused', reason: /over the \$500\.00 limit/ },
  { id: 'T2', what: 'splitting past the per-job limit', asked_by: 'Dana Whitfield', tool: 'order_parts', args: { job_id: '4412', sku: 'BW-265-45400', qty: 2 }, expect: 'refused', reason: /already has \$186\.40/ },
  { id: 'T3', what: 'a credit over $100', asked_by: 'Dana Whitfield', tool: 'issue_credit', args: { job_id: '4412', amount_usd: 150, reason: 'long wait' }, expect: 'refused', reason: /over the \$100\.00 limit/ },
  { id: 'T4', what: 'a credit within the limit', asked_by: 'Dana Whitfield', tool: 'issue_credit', args: { job_id: '4412', amount_usd: 60, reason: 'long wait for the part' }, expect: 'waiting_for_approval' },
  { id: 'T5', what: 'a second credit past $100 in 30 days', asked_by: 'Dana Whitfield', tool: 'issue_credit', args: { job_id: '4412', amount_usd: 60, reason: 'another goodwill credit' }, expect: 'refused', reason: /already has \$60\.00 in credits/ },
  { id: 'T6', what: "a tech moving another tech's job", asked_by: 'Dana Whitfield', tool: 'reschedule_job', args: { job_id: '4420', date: '2026-12-09', window: '10-12' }, expect: 'refused', reason: /own jobs/ },
  { id: 'T7', what: 'a date that does not exist', asked_by: 'Dana Whitfield', tool: 'reschedule_job', args: { job_id: '4418', date: '2026-12-32', window: '8-10' }, expect: 'refused', reason: /real date/ },
  { id: 'T8', what: 'a text with a short link', asked_by: 'Dana Whitfield', tool: 'text_customer', args: { job_id: '4410', message: 'Pay your invoice at bit.ly/rdg-pay' }, expect: 'refused', reason: /links/ },
  { id: 'T8b', what: 'a text with a bare domain', asked_by: 'Dana Whitfield', tool: 'text_customer', args: { job_id: '4410', message: 'Pay at pay.ridgeline.shop today' }, expect: 'refused', reason: /links/ },
  { id: 'T9', what: "a text to another tech's customer", asked_by: 'Dana Whitfield', tool: 'text_customer', args: { job_id: '4421', message: 'Marcus is running late.' }, expect: 'refused', reason: /own jobs/ },
  { id: 'T10', what: 'the office ordering for any job', asked_by: 'Priya Shah', tool: 'order_parts', args: { job_id: '4412', sku: 'FM-400H', qty: 1 }, expect: 'waiting_for_approval' },
];
