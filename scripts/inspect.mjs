// Prints one execution's nodes, in order, with a short view of each node's output (debugging aid).
import { unflatten } from './unflatten.mjs';
import { n8nClient } from './n8n-api.mjs';
const n8n = await n8nClient();
const id = process.argv[2];
const full = await n8n.api('GET', `/executions/${id}`);
const d = unflatten(full.data);
console.log('status', full.status, 'error:', JSON.stringify(d.resultData.error?.message ?? null));
for (const [name, runs] of Object.entries(d.resultData.runData)) for (const r of runs) {
  const out = r.data ? Object.values(r.data).flat(2).filter(Boolean).map(x => x.json) : null;
  console.log(`- ${name} [${r.executionStatus}] ${r.error ? 'ERROR ' + r.error.message : ''} ${JSON.stringify(out)?.slice(0, Number(process.argv[3] ?? 300))}`);
}
