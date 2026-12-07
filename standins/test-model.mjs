// TEST DOUBLE for Claude. Not an LLM: a few fixed rules that answer the Messages API the way the agent loop
// expects (tool_use blocks, then text), so the workflows can be exercised in CI with no API key. It handles a
// job lookup and a parts order; anything else gets a fixed reply. Recorded runs never use it.
export const TEST_MODEL = 'test-model (rules, not an LLM)';

export function testModel(body) {
  const msgs = body.messages ?? [];
  const lastUser = [...msgs].reverse().find(m => m.role === 'user');
  const results = (Array.isArray(lastUser?.content) ? lastUser.content : []).filter(b => b.type === 'tool_result');
  const firstText = msgs.find(m => m.role === 'user');
  const ask = typeof firstText?.content === 'string' ? firstText.content : (firstText?.content ?? []).filter(b => b.type === 'text').map(b => b.text).join(' ');
  const job = ask.match(/\b(\d{4})\b/)?.[1];
  const toolUse = (name, input) => ({ id: `msg_test_${Date.now()}`, type: 'message', role: 'assistant', model: TEST_MODEL, stop_reason: 'tool_use', usage: { input_tokens: 0, output_tokens: 0 },
    content: [{ type: 'tool_use', id: `toolu_test_${name}_${msgs.length}`, name, input }] });
  const say = text => ({ id: `msg_test_${Date.now()}`, type: 'message', role: 'assistant', model: TEST_MODEL, stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text }] });
  const tools = new Set((body.tools ?? []).map(t => t.name));
  const done = msgs.filter(m => m.role === 'assistant').flatMap(m => (Array.isArray(m.content) ? m.content : [])).filter(b => b.type === 'tool_use').map(b => b.name);
  if (job && /order/i.test(ask) && tools.has('order_parts')) {
    if (!done.includes('lookup_job')) return toolUse('lookup_job', { job_id: job });
    if (!done.includes('order_parts')) {
      const looked = JSON.stringify(results.map(r => r.content));
      const sku = looked.match(/"sku\\?":\s*\\?"([A-Z0-9-]+)/)?.[1] ?? 'FM-400H';
      return toolUse('order_parts', { job_id: job, sku, qty: 1 });
    }
    return say('The order is waiting for the office to approve it.');
  }
  if (job && tools.has('lookup_job') && !done.includes('lookup_job')) return toolUse('lookup_job', { job_id: job });
  return say(job ? `Here is what I found on job ${job}.` : 'Which job is this about?');
}
