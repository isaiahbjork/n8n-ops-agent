// Turns Claude Code's stream-json output into a readable transcript: the prompt, each tool call and its result,
// the answer, the model, the cost and the turns. Machine details from the init event (paths, plugins, settings)
// are left out.   node scripts/clean-mcp.mjs RAW_DIR OUT_DIR
import fs from 'node:fs';
import path from 'node:path';

const [rawDir, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const PROMPTS = fs.readFileSync(new URL('./record-mcp.sh', import.meta.url), 'utf8').split("<<'PROMPTS'\n")[1].split('\nPROMPTS')[0].split('\n').filter(Boolean);
for (const f of fs.readdirSync(rawDir).filter(x => x.endsWith('.jsonl')).sort()) {
  const events = fs.readFileSync(path.join(rawDir, f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const init = events.find(e => e.type === 'system' && e.subtype === 'init') ?? {};
  const steps = [];
  for (const e of events) {
    if (e.type === 'assistant') for (const b of e.message.content) {
      if (b.type === 'text' && b.text.trim()) steps.push({ type: 'text', text: b.text });
      if (b.type === 'tool_use') steps.push({ type: 'tool_call', id: b.id, tool: b.name, input: b.input });
    }
    if (e.type === 'user' && Array.isArray(e.message?.content)) for (const b of e.message.content) {
      if (b.type === 'tool_result') {
        const text = Array.isArray(b.content) ? b.content.map(c => c.text ?? '').join('') : String(b.content ?? '');
        let result; try { result = JSON.parse(text); } catch { result = text; }
        steps.push({ type: 'tool_result', tool_use_id: b.tool_use_id, is_error: Boolean(b.is_error), result });
      }
    }
  }
  const done = events.find(e => e.type === 'result') ?? {};
  const n = Number(f.slice(0, 2));
  const transcript = {
    prompt: PROMPTS[n - 1], client: 'Claude Code (claude -p)', model: init.model,
    mcp_servers: (init.mcp_servers ?? []).map(s => ({ name: s.name, status: s.status })),
    tools_offered: (init.tools ?? []).filter(t => t.startsWith('mcp__')),
    steps, answer: done.result, num_turns: done.num_turns, duration_ms: done.duration_ms, cost_usd: done.total_cost_usd, usage: done.usage,
  };
  fs.writeFileSync(path.join(outDir, f.replace('.jsonl', '.json')), JSON.stringify(transcript, null, 2) + '\n');
  console.log(`${f}: ${transcript.model}, ${steps.filter(s => s.type === 'tool_call').map(s => s.tool.replace('mcp__ridgeline-ops__', '')).join(', ')}; $${transcript.cost_usd}`);
}
