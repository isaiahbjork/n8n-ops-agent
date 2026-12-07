// Prints the newest executions with their status and, for failures, the failing node and message.
import { n8nClient } from './n8n-api.mjs';
const n8n = await n8nClient();
const list = await n8n.api('GET', '/executions?limit=' + (process.argv[2] ?? 5));
for (const e of (list.results ?? list)) {
  const full = await n8n.api('GET', `/executions/${e.id}`);
  const data = JSON.parse(full.data);
  // flatted: find error messages
  const errs = data.filter(x => typeof x === 'string' && /error|Error|failed|denied|invalid/i.test(x) && x.length < 400).slice(0, 6);
  console.log(`#${e.id} ${e.status} wf=${e.workflowId} ${e.workflowName ?? ''}`);
  if (e.status !== 'success') console.log('   ', errs.join('\n    '));
}
