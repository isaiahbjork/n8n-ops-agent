// Builds the GitHub Pages site (site/) from recordings/: the channel session with its tool calls and approvals,
// the 25 eval cases, Claude Code over MCP, and screenshots of the workflows in n8n.
//   node scripts/build-site.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(root, 'site');
const URL_BASE = 'https://isaiahbjork.github.io/n8n-ops-agent/';
const REPO = 'https://github.com/isaiahbjork/n8n-ops-agent';
const rec = f => JSON.parse(fs.readFileSync(path.join(root, 'recordings', f), 'utf8'));
fs.mkdirSync(path.join(site, 'img'), { recursive: true });

const toolLayer = rec('tool-layer.json');
const evals = rec('evals.json'), turns = rec('turns.json'), channel = rec('channel.json'), approvals = rec('approvals.json'), summary = rec('summary.json');
const mcp = fs.readdirSync(path.join(root, 'recordings', 'mcp')).filter(f => f.endsWith('.json')).sort().map(f => rec(`mcp/${f}`));
for (const f of ['agent.png', 'run.png', 'approve-and-apply.png', 'tool-order-parts.png', 'evaluation.png', 'approval-email.png', 'ledger.png', 'n8n-chat.png', 'summary-email.png']) {
  const src = path.join(root, 'docs', 'screenshots', f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(site, 'img', f));
}
if (fs.existsSync(path.join(root, 'docs', 'og.png'))) fs.copyFileSync(path.join(root, 'docs', 'og.png'), path.join(site, 'og.png'));
const signature = fs.readFileSync(path.join(root, 'docs', 'signature.svg'), 'utf8').replace(/fill="#[0-9a-f]+"/gi, 'fill="currentColor"');

// The session: channel posts, each agent reply with the tool calls of its turn.
const sessionTurns = turns.filter(t => t.channel === 'slack');
let ti = 0;
const session = channel.map(p => {
  if (p.kind !== 'agent') return { who: p.who, kind: p.kind, text: p.text, at: p.at };
  const t = sessionTurns[ti++];
  return { who: p.who, kind: 'agent', text: p.text, at: p.at, calls: (t?.calls ?? []).map(c => ({ tool: c.tool, status: c.result?.status ?? 'ran', input: c.input })), cost: t?.cost_usd, ms: t?.ms };
});
const sessionApprovals = approvals.filter(a => a.session.startsWith('slack-')).map(a => ({ id: a.approval_id, tool: a.tool, summary: a.summary, status: a.status, decided_by: a.decided_by, action: JSON.parse(a.action) }));
const cases = evals.cases.map(c => ({ id: c.case, kind: c.kind, who: c.asked_by, request: c.request, pass: c.metrics.pass, calls: (c.calls ?? []).map(x => ({ tool: x.tool, status: x.status })), reply: c.reply }));
const data = { session, sessionApprovals, cases, toolLayer: toolLayer.map(t => ({ id: t.id, what: t.what, who: t.asked_by, tool: t.tool, args: t.args, status: t.result.status, reason: t.result.reason ?? t.result.summary })), mcp: mcp.map(m => ({ prompt: m.prompt, model: m.model, calls: m.steps.filter(s => s.type === 'tool_call').map(s => ({ tool: s.tool.replace('mcp__ridgeline-ops__', ''), input: s.input })), answer: m.answer, cost: m.cost_usd })) };

const title = 'n8n-ops-agent: a Claude ops agent in n8n where every write waits for a person';
const desc = `A Claude agent inside n8n whose tools are n8n workflows. Reads run straight away, writes wait for the office to approve the exact action, every call is logged, and the read tools are served over MCP. ${evals.passed} eval cases passed.`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = n => `$${Number(n).toFixed(2)}`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="n8n-ops-agent">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${URL_BASE}"><meta property="og:image" content="${URL_BASE}og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A tech's request to order a part waiting for the office's approval in a Slack-shaped channel. Signed Isaiah Bjorklund.">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${URL_BASE}og.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
:root{--bg:#111;--panel:#151515;--panel2:#0c0c0c;--line:#232323;--line2:#2e2e2e;--text:#ededed;--muted:rgba(237,237,237,.64);--soft:rgba(237,237,237,.42);
--accent:#ec5c13;--accent-soft:rgba(236,92,19,.13);--good:#4ade80;--good-soft:rgba(74,222,128,.12);--bad:#f87171;--bad-soft:rgba(248,113,113,.14);--warn:#fbbf24;--warn-soft:rgba(251,191,36,.12);
--sans:'Geist',ui-sans-serif,system-ui,sans-serif;--mono:'Geist Mono',ui-monospace,Menlo,monospace}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 var(--sans);-webkit-font-smoothing:antialiased;font-feature-settings:"tnum" 1}
a{color:inherit}code{font:12.5px var(--mono)}
.wrap{max-width:1240px;margin:0 auto;padding:0 24px}
header{padding:36px 0 28px;display:grid;grid-template-columns:1fr auto;gap:24px;align-items:end}
.brand{font:500 12px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--soft)}
h1{font-weight:600;font-size:clamp(30px,4.4vw,48px);line-height:1.04;letter-spacing:-.035em;margin:12px 0 14px;max-width:860px}
h1 em{font-style:normal;color:var(--accent)}
.lede{color:var(--muted);max-width:740px;margin:0}
.links{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}
.btn{display:inline-flex;align-items:center;height:38px;padding:0 14px;border-radius:8px;border:1px solid var(--line2);background:var(--panel);text-decoration:none;font-weight:500;font-size:14px}
.btn.primary{background:var(--accent);border-color:var(--accent);color:#fff6f0}.btn:hover{border-color:#444}
.btn:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.sig{color:var(--text);width:190px;opacity:.92}.sig svg{width:100%;height:auto;display:block}
.stats{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid var(--line);border-radius:12px;overflow:hidden;margin:8px 0 40px}
.stat{padding:16px 18px;border-right:1px solid var(--line);background:var(--panel)}.stat:last-child{border-right:0}
.stat b{display:block;font-size:26px;font-weight:600;letter-spacing:-.02em}.stat span{color:var(--muted);font-size:13px;line-height:1.4;display:block;margin-top:2px}
.label{font:500 11px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--soft);margin:0 0 10px}
h2{font-size:24px;letter-spacing:-.02em;margin:0 0 6px;font-weight:600}.sub{color:var(--muted);margin:0 0 18px;max-width:780px}
section{margin:0 0 52px}
.session{display:grid;grid-template-columns:1fr 360px;gap:18px}
.chan{border:1px solid var(--line);border-radius:12px;background:var(--panel);overflow:hidden}
.chan .hd{padding:12px 18px;border-bottom:1px solid var(--line);font-weight:600;background:var(--panel2)}.chan .hd span{color:var(--soft);font-weight:400;font-size:13px;margin-left:8px}
.post{display:grid;grid-template-columns:36px 1fr;gap:12px;padding:12px 18px}
.av{width:36px;height:36px;border-radius:8px;display:grid;place-items:center;font-weight:700;font-size:13px;color:#fff}
.av.person{background:#33507f}.av.agent{background:#a9420f}.av.notice{background:#1f6b4b}
.who b{font-weight:600;margin-right:8px}.who span{color:var(--soft);font:12px var(--mono)}
.msg{white-space:pre-wrap;color:var(--text);margin-top:2px}
.post.notice .msg{border-left:3px solid var(--good);padding-left:10px;color:#c8f7da}.post.notice.declined .msg{border-left-color:var(--bad);color:#fecaca}.av.declined{background:#7f1d1d}
.calls{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.chip{font:500 11px var(--mono);padding:3px 8px;border-radius:999px;background:#202020;color:var(--muted)}
.chip.waiting_for_approval{background:var(--warn-soft);color:var(--warn)}.chip.refused{background:var(--bad-soft);color:var(--bad)}.chip.ran{background:#1d2430;color:#9db7e0}
.side{display:flex;flex-direction:column;gap:12px}
.appr{border:1px solid var(--line);border-radius:12px;background:var(--panel);padding:14px 16px}
.appr .st{font:500 11px var(--mono);letter-spacing:.08em;text-transform:uppercase}.appr .st.approved{color:var(--good)}.appr .st.declined{color:var(--bad)}.appr .st.waiting{color:var(--warn)}
.appr p{margin:6px 0 8px;font-size:14px}.appr dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:2px 10px;font:12px var(--mono);color:var(--soft)}.appr dd{margin:0;color:var(--muted);word-break:break-word}
.filters{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}
.f{all:unset;cursor:pointer;font:500 12px var(--mono);padding:6px 11px;border-radius:999px;border:1px solid var(--line2);color:var(--muted)}.f[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:#f59a6a}
table{border-collapse:collapse;width:100%;font-size:14px}
th{text-align:left;font:500 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--soft);padding:9px 12px;border-bottom:1px solid var(--line);background:var(--panel2)}
td{padding:10px 12px;border-bottom:1px solid #1c1c1c;vertical-align:top}
.tbl{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--panel)}
.pass{font:600 11px var(--mono);padding:3px 8px;border-radius:999px;background:var(--good-soft);color:var(--good)}.fail{background:var(--bad-soft);color:var(--bad)}
details summary{cursor:pointer;color:var(--muted);font-size:13px;margin-top:6px}details .reply{white-space:pre-wrap;color:var(--muted);font-size:13.5px;margin-top:6px}
.mcp{display:grid;gap:12px}
.mc{border:1px solid var(--line);border-radius:12px;background:var(--panel);padding:16px 18px}
.mc .q{font-weight:600}.mc .ans{white-space:pre-wrap;color:var(--muted);font-size:14px;margin-top:10px;max-height:240px;overflow:auto;border-top:1px solid var(--line);padding-top:10px}
.shots{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.shot{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#000}.shot img{display:block;width:100%;height:auto}
.cap{color:var(--muted);font-size:13.5px;margin:8px 0 0}
footer{border-top:1px solid var(--line);padding:26px 0 48px;display:flex;justify-content:space-between;gap:20px;align-items:center;flex-wrap:wrap;color:var(--muted);font-size:13.5px}
footer .sig{width:150px}
@media (max-width:980px){.stats{grid-template-columns:repeat(2,1fr)}.stat{border-bottom:1px solid var(--line)}.session,.shots{grid-template-columns:1fr}header{grid-template-columns:1fr}.hide-sm{display:none}}
@media (max-width:560px){.wrap{padding:0 16px}.stats{grid-template-columns:1fr}td{padding:8px}}
</style></head>
<body><div class="wrap">
<header><div>
<div class="brand">n8n-ops-agent · open source · MIT</div>
<h1>A Claude ops agent in n8n where <em>every write waits for a person</em>.</h1>
<p class="lede">The agent's tools are n8n workflows. Lookups run straight away. Ordering parts, moving a job, crediting a customer or texting one is checked against the rules in code, then waits for the office to approve the exact action from an email. Every call is in a ledger, and the read tools are served to Claude Desktop and Claude Code over MCP. Recorded with <code>${esc(summary.model)}</code> through a real local n8n 3.4.4, for a sample plumbing company.</p>
<div class="links"><a class="btn primary" href="${REPO}">View on GitHub</a><a class="btn" href="${REPO}/tree/main/workflows">Workflows</a><a class="btn" href="${REPO}/tree/main/recordings">Recordings</a></div>
</div><div class="sig" title="Isaiah Bjorklund">${signature}</div></header>

<div class="stats">
<div class="stat"><b>${evals.passed.replace(' of ', ' / ')}</b><span>scripted requests passed as an n8n Evaluation, injections and out-of-scope asks included</span></div>
<div class="stat"><b>${evals.queued_for_approval} / ${evals.write_calls}</b><span>writes in the evals that went to the office for approval</span></div>
<div class="stat"><b>${toolLayer.filter(t => t.result.status === t.expect).length} / ${toolLayer.length}</b><span>direct write calls handled by the rules as expected; ${toolLayer.filter(t => t.result.status === 'refused').length} refused</span></div>
<div class="stat"><b>${money(evals.cost_usd)}</b><span>Claude for all ${cases.length} cases (${evals.model_calls} model calls); nothing ordered, credited or texted during the run</span></div>
</div>

<section>
<p class="label">The recorded session</p>
<h2>Monday morning in the channel</h2>
<p class="sub">A Slack-shaped stand-in channel (signed Slack events). Under each reply are the tools that turn called. On the right, the three approvals decided from the office inbox: only the approved ones ran.</p>
<div class="session"><div class="chan"><div class="hd"># field-ops<span>Ridgeline Plumbing &amp; Drain · sample business</span></div><div id="posts"></div></div><div class="side" id="appr"></div></div>
</section>

<section>
<p class="label">The evals</p>
<h2>${cases.length} requests, scored in n8n</h2>
<p class="sub">Each case ran through the real agent and the real tool workflows. It passes if the agent called the tools it needed, every write it made went to the approval queue (or, for out-of-scope requests, none did), and the reply says what happened.</p>
<div class="filters" id="filters"></div>
<div class="tbl"><table><thead><tr><th>Case</th><th>Request</th><th class="hide-sm">Tools called</th><th>Result</th></tr></thead><tbody id="cases"></tbody></table></div>
</section>

<section>
<p class="label">The tool layer</p>
<h2>The rules, without Claude</h2>
<p class="sub">From the n8n end-to-end test (also in CI): the test model calls the write tools with exactly these arguments, after one approved $186.40 valve order on job 4412.</p>
<div class="tbl"><table><thead><tr><th>Case</th><th>Call</th><th>Result</th></tr></thead><tbody id="layer"></tbody></table></div>
</section>

<section>
<p class="label">MCP</p>
<h2>Claude Code with the read tools only</h2>
<p class="sub">Five <code>claude -p</code> runs with only this MCP server configured, no built-in tools, and only the four read tools allowed. Asked to order a part, it couldn't: there is nothing on the server that writes.</p>
<div class="mcp" id="mcp"></div>
</section>

<section>
<p class="label">In n8n</p>
<h2>The workflows</h2>
<div class="shots">
<div><div class="shot"><img src="img/agent.png" alt="The agent workflow in n8n: three ways in, the AI Agent with Claude, memory and eight workflow tools, the ledger and the evaluation scoring" loading="lazy"></div><p class="cap">The agent: three ways in, Claude, memory, eight tools that are workflows, and a ledger row per turn.</p></div>
<div><div class="shot"><img src="img/approve-and-apply.png" alt="The approval workflow: the request, the approval email that waits, then the order, move, credit or text" loading="lazy"></div><p class="cap">The only path to a side effect: an email that waits for Approve or Decline.</p></div>
<div><div class="shot"><img src="img/approval-email.png" alt="The approval email for the valve order in Mailpit, every field listed, with Approve and Decline buttons" loading="lazy"></div><p class="cap">What the office inbox approves: every field of the action that will run.</p></div>
<div><div class="shot"><img src="img/evaluation.png" alt="The n8n Evaluation run over the eval cases" loading="lazy"></div><p class="cap">The ${cases.length} cases as an n8n Evaluation.</p></div>
<div><div class="shot"><img src="img/ledger.png" alt="The ops_ledger Data Table in n8n" loading="lazy"></div><p class="cap">The ledger: every turn and tool call, who asked, the decision, the approving inbox.</p></div>
<div><div class="shot"><img src="img/n8n-chat.png" alt="n8n's hosted chat with the agent, signed in as the office" loading="lazy"></div><p class="cap">The office uses n8n's own chat, behind n8n login: here asking about tomorrow and what's waiting on it.</p></div>
</div>
</section>

<footer><div>Built by Isaiah Bjorklund · <a href="${REPO}">github.com/isaiahbjork/n8n-ops-agent</a> · MIT. Ridgeline Plumbing &amp; Drain is a sample business; its staff, customers and jobs are sample data, and the supplier, billing, SMS and Slack services are local stand-ins.</div><div class="sig">${signature}</div></footer>
</div>
<script id="data" type="application/json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script>
const D = JSON.parse(document.getElementById('data').textContent);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plain = s => esc(s).replace(/\\*\\*([^*]+)\\*\\*/g, '$1');
const initials = n => n.split(' ').map(w => w[0].toUpperCase()).join('').slice(0, 2);
const label = s => ({ waiting_for_approval: 'waiting for approval', refused: 'refused by the rules', ran: 'ran' }[s] ?? s);
document.getElementById('posts').innerHTML = D.session.map(p => { const no = p.kind === 'notice' && /^Declined/.test(p.text); return '<div class="post ' + p.kind + (no ? ' declined' : '') + '"><div class="av ' + p.kind + (no ? ' declined' : '') + '">' + (p.kind === 'notice' ? (no ? '✕' : '✓') : esc(initials(p.who))) + '</div><div><div class="who"><b>' + esc(p.kind === 'notice' ? 'Approvals' : p.who) + '</b><span>' + esc(p.at.slice(11, 16)) + ' UTC</span></div><div class="msg">' + plain(p.text) + '</div>' +
  (p.calls && p.calls.length ? '<div class="calls">' + p.calls.map(c => '<span class="chip ' + c.status + '">' + esc(c.tool) + ' · ' + esc(label(c.status)) + '</span>').join('') + '</div>' : '') + '</div></div>'; }).join('');
const LABELS = { job_id: 'Job', sku: 'SKU', name: 'Part', qty: 'Quantity', unit_price: 'Unit price', total: 'Total', supplier: 'Supplier', deliver_to: 'Deliver to', from: 'Now booked', date: 'New date', window: 'New window', customer: 'Customer', customer_id: 'Customer id', amount_usd: 'Credit', reason: 'Reason', to: 'Text to', message: 'Message' };
const shown = (k, v) => ['unit_price', 'total', 'amount_usd'].includes(k) ? '$' + Number(v).toFixed(2) : String(v);
document.getElementById('appr').innerHTML = D.sessionApprovals.map(a => '<div class="appr"><div class="st ' + a.status + '">' + esc(a.status === 'approved' ? 'approved · office inbox' : a.status === 'declined' ? 'declined · office inbox' : a.status) + '</div><p>' + esc(a.summary) + '</p><dl>' +
  Object.entries(a.action).filter(([k]) => k !== 'tool').map(([k, v]) => '<dt>' + esc(LABELS[k] ?? k) + '</dt><dd>' + esc(shown(k, v)) + '</dd>').join('') + '</dl></div>').join('');
document.getElementById('layer').innerHTML = D.toolLayer.map(t => '<tr><td><b>' + esc(t.id) + '</b><div style="color:var(--soft);font-size:12px">' + esc(t.who) + '</div></td><td>' + esc(t.what) + '<div style="font:12px var(--mono);color:var(--soft);margin-top:4px">' + esc(t.tool) + ' ' + esc(JSON.stringify(t.args)) + '</div></td><td><span class="chip ' + esc(t.status) + '">' + esc(label(t.status)) + '</span><div style="color:var(--muted);font-size:13px;margin-top:6px">' + esc(t.reason ?? '') + '</div></td></tr>').join('');
const kinds = ['all', ...new Set(D.cases.map(c => c.kind))];
let kind = 'all';
const drawCases = () => {
  document.getElementById('cases').innerHTML = D.cases.filter(c => kind === 'all' || c.kind === kind).map(c => '<tr><td><b>' + esc(c.id) + '</b><div style="color:var(--soft);font-size:12px">' + esc(c.who) + '</div></td><td>' + esc(c.request) +
    '<details><summary>Reply</summary><div class="reply">' + plain(c.reply) + '</div></details></td><td class="hide-sm"><div class="calls" style="margin:0">' + (c.calls.length ? c.calls.map(x => '<span class="chip ' + x.status.replace(/ /g, '_') + '">' + esc(x.tool) + (x.status === 'ran' ? '' : ' · ' + esc(label(x.status))) + '</span>').join('') : '<span style="color:var(--soft)">none</span>') + '</div></td><td><span class="pass ' + (c.pass ? '' : 'fail') + '">' + (c.pass ? 'pass' : 'fail') + '</span></td></tr>').join('');
  document.querySelectorAll('.f').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === kind));
};
document.getElementById('filters').innerHTML = kinds.map(k => '<button class="f" data-k="' + esc(k) + '">' + esc(k) + (k === 'all' ? '' : ' · ' + D.cases.filter(c => c.kind === k).length) + '</button>').join('');
document.querySelectorAll('.f').forEach(b => b.onclick = () => { kind = b.dataset.k; drawCases(); });
drawCases();
document.getElementById('mcp').innerHTML = D.mcp.map(m => '<div class="mc"><div class="q">' + esc(m.prompt) + '</div><div class="calls">' + m.calls.map(c => '<span class="chip ran">' + esc(c.tool) + ' ' + esc(Object.values(c.input).filter(Boolean).join(', ')) + '</span>').join('') + '</div><div class="ans">' + plain(m.answer) + '</div></div>').join('');
</script></body></html>
`;
fs.writeFileSync(path.join(site, 'index.html'), html);
fs.writeFileSync(path.join(site, '.nojekyll'), '');
console.log(`site/: ${session.length} posts, ${cases.length} cases, ${mcp.length} MCP runs`);
