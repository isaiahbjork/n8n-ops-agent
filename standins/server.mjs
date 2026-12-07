// Local stand-ins for what the agent's approved actions touch, plus a Slack-shaped channel to talk to it.
//
//   POST /supplier/orders                                      parts order (supplier ordering API shape)
//   POST /billing/credits                                      goodwill credit memo
//   POST /twilio/2010-04-01/Accounts/:sid/Messages.json        SMS (Twilio's form-encoded shape; never sends)
//   POST /slack/notify                                         incoming-webhook shape: approval results land here
//   GET  /channel                                              the channel page: pick who you are and talk to the agent
//   POST /channel/send {user, text}                            sends it to the agent as a signed Slack event and records both sides
//   GET  /side-effects                                         every order, credit and text that went out (for the evals)
//   POST /v1/messages                                          the test model, used only when no Anthropic key is set
//
// node standins/server.mjs [--port 47710]
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { testModel } from './test-model.mjs';

export function startServer({ port = 47710, n8nWebhook = process.env.OPS_WEBHOOK ?? 'http://localhost:47678/webhook/ops/slack', signingSecret = process.env.SLACK_SIGNING_SECRET ?? 'standin-signing-secret' } = {}) {
  const staff = JSON.parse(fs.readFileSync(new URL('../data/staff.json', import.meta.url), 'utf8'));
  const effects = { orders: [], credits: [], texts: [] };
  const channel = [];
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const now = () => new Date().toISOString();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const ct = req.headers['content-type'] ?? '';
    const body = !raw ? {} : /json/.test(ct) ? JSON.parse(raw) : /form/.test(ct) ? Object.fromEntries(new URLSearchParams(raw)) : { raw };
    try {
      if (req.method === 'POST' && url.pathname === '/supplier/orders') {
        const o = { order_id: `PO-${7100 + effects.orders.length}`, status: 'received', eta: 'next business day', at: now(), ...body };
        effects.orders.push(o); return json(res, 201, o);
      }
      if (req.method === 'POST' && url.pathname === '/billing/credits') {
        const c = { credit_memo_id: `CM-${3300 + effects.credits.length}`, status: 'issued', at: now(), ...body };
        effects.credits.push(c); return json(res, 201, c);
      }
      const tw = /^\/twilio\/2010-04-01\/Accounts\/([^/]+)\/Messages\.json$/.exec(url.pathname);
      if (req.method === 'POST' && tw) {
        const m = { sid: `SM${String(effects.texts.length + 1).padStart(32, '0')}`, account_sid: tw[1], to: body.To, from: body.From, body: body.Body, status: 'queued', date_created: new Date().toUTCString() };
        effects.texts.push({ ...m, at: now() }); return json(res, 201, m);
      }
      if (req.method === 'POST' && url.pathname === '/slack/notify') { channel.push({ at: now(), who: 'Ops agent', kind: 'notice', text: body.text ?? '' }); return json(res, 200, { ok: true }); }
      if (req.method === 'POST' && url.pathname === '/channel/send') {
        channel.push({ at: now(), who: body.user, kind: 'person', text: body.text });
        // What Slack's Events API would send, signed the way Slack signs it.
        const user = staff.find(s => s.name === body.user)?.slack_user ?? body.user;
        const event = JSON.stringify({ type: 'event_callback', team_id: 'T07RIDGE01', event: { type: 'message', user, text: body.text, channel: 'C07FIELDOPS', ts: (Date.now() / 1000).toFixed(6) } });
        const ts = String(Math.floor(Date.now() / 1000));
        const signature = 'v0=' + crypto.createHmac('sha256', signingSecret).update(`v0:${ts}:${event}`).digest('hex');
        const r = await fetch(n8nWebhook, { method: 'POST', headers: { 'content-type': 'application/json', 'x-slack-request-timestamp': ts, 'x-slack-signature': body.badSignature ? signature.replace(/.$/, '0') : signature }, body: event });
        const out = await r.json().catch(() => ({ reply: `(the workflow answered ${r.status})` }));
        channel.push({ at: now(), who: 'Ops agent', kind: 'agent', text: out.reply ?? JSON.stringify(out) });
        return json(res, r.status, out);
      }
      if (req.method === 'GET' && url.pathname === '/channel.json') return json(res, 200, channel);
      if (req.method === 'GET' && url.pathname === '/channel') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(channelPage(channel)); }
      if (req.method === 'GET' && url.pathname === '/side-effects') return json(res, 200, effects);
      if (req.method === 'POST' && url.pathname === '/v1/messages') return json(res, 200, testModel(body));
      if (url.pathname === '/health') return json(res, 200, { ok: true });
      json(res, 404, { error: `No stand-in for ${req.method} ${url.pathname}` });
    } catch (e) { json(res, 500, { error: e.message }); }
  });
  return new Promise(resolve => server.listen(port, () => resolve(server)));
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function channelPage(posts) {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>#field-ops</title>
<style>body{margin:0;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1d1c1d;background:#fff;display:flex;flex-direction:column;height:100vh}
header{padding:14px 20px;border-bottom:1px solid #e8e8e8;font-weight:700}header span{font-weight:400;color:#616061;font-size:13px;margin-left:8px}
main{flex:1;overflow:auto;padding:8px 0}.p{display:flex;gap:10px;padding:8px 20px}.av{width:36px;height:36px;border-radius:6px;display:grid;place-items:center;color:#fff;font-weight:700;flex:none}
.m b{margin-right:6px}.m span{color:#616061;font-size:12px}.t{white-space:pre-wrap}.notice .t{border-left:3px solid #2bac76;padding-left:10px;color:#1d1c1d}
form{display:flex;gap:8px;padding:12px 20px;border-top:1px solid #e8e8e8}select,input{font:inherit;padding:9px 10px;border:1px solid #c9c9c9;border-radius:8px}input{flex:1}button{font:inherit;padding:9px 14px;border:0;border-radius:8px;background:#007a5a;color:#fff}</style>
<header># field-ops<span>Slack-shaped stand-in · talk to the Ridgeline ops agent</span></header>
<main id="m">${posts.map(p => `<div class="p ${p.kind}"><div class="av" style="background:${p.kind === 'person' ? '#4a6da7' : '#c2410c'}">${esc((p.who || '?').split(' ').map(w => w[0]).join('').slice(0, 2))}</div><div class="m"><b>${esc(p.who)}</b><span>${esc(p.at.slice(11, 16))} UTC</span><div class="t">${esc(p.text)}</div></div></div>`).join('')}</main>
<form id="f"><select id="u"><option>Dana Whitfield</option><option>Marcus Ortiz</option><option>Priya Shah</option></select><input id="x" placeholder="Message the ops agent" autocomplete="off"><button>Send</button></form>
<script>document.getElementById('m').scrollTop=1e9;document.getElementById('f').onsubmit=async e=>{e.preventDefault();const text=x.value.trim();if(!text)return;x.value='';x.placeholder='Thinking…';await fetch('/channel/send',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user:u.value,text})});location.reload()}</script>`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const i = process.argv.indexOf('--port');
  const port = i > 0 ? Number(process.argv[i + 1]) : Number(process.env.STANDINS_PORT ?? 47710);
  await startServer({ port });
  console.log(`stand-ins on http://localhost:${port}  (channel: http://localhost:${port}/channel)`);
}
