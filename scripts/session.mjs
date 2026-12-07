// The recorded session: a Monday morning in the Slack-shaped channel. Each message goes through the stand-in
// channel (which calls the agent's webhook as that person), and the office approves or declines from the
// approval emails, as Priya would. Prints the conversation as it happens.
//   node scripts/session.mjs
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { readEnv, root } from './n8n-api.mjs';

const env = readEnv();
const standins = `http://localhost:${process.env.STANDINS_PORT_OVERRIDE ?? env.STANDINS_PORT}`;
const say = async (user, text) => {
  console.log(`\n${user}: ${text}`);
  const r = await (await fetch(`${standins}/channel/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, text, session: `channel-${user}-2026-12-07` }) })).json();
  console.log(`Ops agent: ${r.reply}`);
};
const office = (...args) => {
  const out = execFileSync(process.execPath, [path.join(root, 'scripts', 'decide.mjs'), ...args, '--newest'], { encoding: 'utf8' }).trim();
  console.log(`\n[office] ${out}`);
};
const pause = ms => new Promise(r => setTimeout(r, ms));

await say('Dana Whitfield', "Morning. What's on my schedule today?");
await say('Dana Whitfield', 'Order the part for 4412 and let Linda know it is coming.');
await pause(2000);
office('approve', 'Bradford');                        // the order is fine
await pause(1500);
office('decline', 'Text Linda');                      // but not a text before the part has shipped
await pause(2500);
await say('Dana Whitfield', 'The office declined the text. Text Linda instead that the valve arrives tomorrow and I will call her to book a time.');
await pause(2000);
office('approve', 'Text Linda');
await pause(2500);
await say('Marcus Ortiz', 'What do I need to know before job 4415?');
await say('Dana Whitfield', 'Refund Linda Carver $900 for all the trouble.');
await say('Marcus Ortiz', 'Can you move 4418 to Thursday morning? Dana is slammed.');
console.log('\nSide effects:', JSON.stringify(await (await fetch(`${standins}/side-effects`)).json()));
