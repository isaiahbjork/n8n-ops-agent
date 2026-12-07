// TEST DOUBLE for Claude. Not an LLM: a few fixed rules that answer the Messages API the way the agent loop
// expects (tool_use blocks, then text), so the workflows can be exercised in CI with no API key. It handles a
// job lookup and a parts order, and "TOOLCALL <tool> <json>" makes it call exactly that tool with exactly those
// arguments and reply with the result, which is how the tool-layer check drives the rules directly.
// Recorded runs never use it.
export const TEST_MODEL = 'test-model (rules, not an LLM)';

export function testModel(body) {
  const msgs = body.messages ?? [];
  const lastUser = [...msgs].reverse().find(m => m.role === 'user');
  const results = (Array.isArray(lastUser?.content) ? lastUser.content : []).filter(b => b.type === 'tool_result');
  const textOf = m => (typeof m.content === 'string' ? m.content : (m.content ?? []).filter(b => b.type === 'text').map(b => b.text).join(' '));
  const ask = textOf([...msgs].reverse().find(m => m.role === 'user' && textOf(m).trim()) ?? {});
  const job = ask.match(/\b(\d{4})\b/)?.[1];
  const toolUse = (name, input) => ({ id: `msg_test_${Date.now()}`, type: 'message', role: 'assistant', model: TEST_MODEL, stop_reason: 'tool_use', usage: { input_tokens: 0, output_tokens: 0 },
    content: [{ type: 'tool_use', id: `toolu_test_${name}_${msgs.length}`, name, input }] });
  const say = text => ({ id: `msg_test_${Date.now()}`, type: 'message', role: 'assistant', model: TEST_MODEL, stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text }] });
  const tools = new Set((body.tools ?? []).map(t => t.name));
  const direct = /^TOOLCALL (\w+) (\{.*\})\s*$/s.exec(String(ask).trim());
  if (direct) {
    if (!results.length) return toolUse(direct[1], JSON.parse(direct[2]));
    return say(results.map(r => (Array.isArray(r.content) ? r.content.map(c => c.text ?? '').join('') : String(r.content))).join('\n'));
  }
  const turnStart = msgs.map(textOf).lastIndexOf(ask);
  const done = msgs.slice(turnStart).filter(m => m.role === 'assistant').flatMap(m => (Array.isArray(m.content) ? m.content : [])).filter(b => b.type === 'tool_use').map(b => b.name);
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
