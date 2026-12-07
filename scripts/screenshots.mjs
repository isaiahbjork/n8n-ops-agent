// Screenshots of the running stack for the README and the site: the agent in n8n, a run with its tool calls,
// the approval workflow, an approval email, the channel, the ledger, the n8n Evaluation and the n8n chat.
//   npm i --no-save playwright-core && npx playwright install chromium   (or set CHROMIUM_PATH)
//   node scripts/screenshots.mjs [names...]      e.g. node scripts/screenshots.mjs chat summary
import fs from 'node:fs';
import path from 'node:path';
import { n8nClient, readEnv, root } from './n8n-api.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const only = process.argv.slice(2);
const want = n => !only.length || only.includes(n);
const env = readEnv();
const out = path.join(root, 'docs', 'screenshots');
fs.mkdirSync(out, { recursive: true });
const n8n = await n8nClient();
const base = n8n.base;
const mp = `http://localhost:${env.MAILPIT_PORT}`;
const standins = `http://localhost:${env.STANDINS_PORT}`;
const wfs = await n8n.api('GET', '/workflows');
const byName = n => wfs.find(w => w.name === n);
const agent = byName('Ridgeline · Ops agent');
const turns = fs.existsSync(path.join(root, 'recordings', 'turns.json')) ? JSON.parse(fs.readFileSync(path.join(root, 'recordings', 'turns.json'), 'utf8')) : [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto(`${base}/signin`);
await page.fill('input[type=email], input[name=email], input[name=emailOrLdapLoginId]', env.N8N_OWNER_EMAIL);
await page.fill('input[type=password]', env.N8N_OWNER_PASSWORD);
await page.keyboard.press('Enter');
await page.waitForURL(u => !/signin/.test(String(u)), { timeout: 20000 });
// n8n's "Production checklist" opens as a popover over the canvas
const clean = async () => { await page.waitForTimeout(2000); await page.addStyleTag({ content: '[class*="popoverContent"]{display:none!important}' }); await page.keyboard.press('Escape'); };
const canvas = async () => { await page.waitForSelector('.vue-flow__node', { timeout: 20000 }); await page.waitForTimeout(1200); };
const shot = name => page.screenshot({ path: path.join(out, `${name}.png`) });

if (want('agent')) { await page.goto(`${base}/workflow/${agent.id}`); await clean(); await canvas(); await page.keyboard.press('Shift+1'); await page.waitForTimeout(800); await shot('agent'); }
if (want('run')) {
  const t = turns.find(x => x.channel === 'channel' && /Order the part/.test(x.message));
  if (t) { await page.goto(`${base}/workflow/${agent.id}/executions/${t.execution_id}`); await clean(); await canvas(); await shot('run'); }
}
if (want('tool')) { await page.goto(`${base}/workflow/${byName('Ridgeline · tool · order_parts').id}`); await clean(); await canvas(); await page.keyboard.press('Shift+1'); await page.waitForTimeout(800); await shot('tool-order-parts'); }
if (want('approval')) { await page.goto(`${base}/workflow/${byName('Ridgeline · Approve and apply').id}`); await clean(); await canvas(); await page.keyboard.press('Shift+1'); await page.waitForTimeout(800); await shot('approve-and-apply'); }
if (want('evaluation')) {
  await page.setViewportSize({ width: 1900, height: 1100 });
  await page.goto(`${base}/workflow/${agent.id}/evaluation`); await clean(); await page.waitForTimeout(1500);
  try { await page.getByText(/^#\d+$/).first().click(); await page.waitForTimeout(2500); } catch {}
  await shot('evaluation');
  await page.setViewportSize({ width: 1600, height: 1000 });
}
if (want('ledger')) { await page.setViewportSize({ width: 1900, height: 1000 }); await page.goto(`${base}/projects/${n8n.project.id}/datatables/${(await n8n.tableByName('ops_ledger')).id}`); await clean(); await shot('ledger'); await page.setViewportSize({ width: 1600, height: 1000 }); }
if (want('mail')) {
  const find = async q => (await (await fetch(`${mp}/api/v1/search?query=${encodeURIComponent(q)}`)).json()).messages?.[0];
  const approval = await find('subject:"Approve? Order 1"');
  if (approval) { await page.setViewportSize({ width: 1400, height: 900 }); await page.goto(`${mp}/view/${approval.ID}`); await page.waitForTimeout(1500); await shot('approval-email'); }
}
if (want('summary')) {
  const s = (await (await fetch(`${mp}/api/v1/search?query=${encodeURIComponent('subject:ledger')}`)).json()).messages?.[0];
  if (s) { await page.setViewportSize({ width: 1400, height: 900 }); await page.goto(`${mp}/view/${s.ID}`); await page.waitForTimeout(1500); await shot('summary-email'); }
}
if (want('channel')) { await page.setViewportSize({ width: 1100, height: 1300 }); await page.goto(`${standins}/channel`); await page.waitForTimeout(600); await shot('channel'); }
if (want('chat')) {
  const chat = JSON.parse(fs.readFileSync(path.join(root, 'workflows', 'ops-agent.json'), 'utf8')).nodes.find(n => n.type === '@n8n/n8n-nodes-langchain.chatTrigger');
  await page.setViewportSize({ width: 1000, height: 1100 });
  await page.goto(`${base}/webhook/${chat.webhookId}/chat`); await page.waitForTimeout(2500);
  // the chat runs as the signed-in n8n user, so n8n asks that user to allow it once
  const allow = page.getByRole('button', { name: 'Allow access' });
  if (await allow.count()) { await allow.click(); await page.waitForTimeout(4000); }
  // behind n8n login, the chat renders in a frame under n8n's own bar
  const frame = (await page.locator('#n8n-chat-frame').count()) ? page.frameLocator('#n8n-chat-frame') : page;
  const box = frame.getByPlaceholder('Ask about a job, a part or a schedule');
  await box.fill('What does Dana have tomorrow, and is anything waiting on me to approve?');
  await box.press('Enter');
  await page.waitForTimeout(25000);
  await shot('n8n-chat');
}
await browser.close();
console.log(fs.readdirSync(out).join('\n'));
