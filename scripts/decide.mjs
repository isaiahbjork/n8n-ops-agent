// Plays the office: opens the newest approval emails in Mailpit and clicks Approve or Decline, exactly as a
// person would (the link resumes the waiting n8n execution). Used for the recorded session. n8n ignores requests
// that look like link-preview bots (so a mail scanner can't approve anything), so this sends a browser user agent.
//   node scripts/decide.mjs approve [subject words]     node scripts/decide.mjs decline "credit"
//   --newest   only the most recent matching email
import { readEnv } from './n8n-api.mjs';

const env = readEnv();
const newest = process.argv.includes('--newest');
const [decision = 'approve', ...words] = process.argv.slice(2).filter(a => a !== '--newest');
const mp = `http://localhost:${process.env.MAILPIT_PORT_OVERRIDE ?? env.MAILPIT_PORT}`;
const list = await (await fetch(`${mp}/api/v1/search?query=${encodeURIComponent(['subject:Approve?', ...words].join(' '))}`)).json();
let n = 0;
for (const m of (list.messages ?? []).slice(0, newest ? 1 : undefined)) {
  const msg = await (await fetch(`${mp}/api/v1/message/${m.ID}`)).json();
  const links = [...msg.HTML.matchAll(/href="([^"]+)"/g)].map(x => x[1].replace(/&amp;/g, '&'));
  const link = links.find(l => (decision === 'approve' ? /approved=true/ : /approved=false/).test(l));
  if (!link) continue;
  const r = await fetch(link, { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' } });
  console.log(`${decision}: ${m.Subject} -> ${r.status}`);
  n++;
}
if (!n) console.log('No matching approval emails.');
