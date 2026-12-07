# The recorded run

Recorded 2026-12-07 through n8n 3.4.4 in Docker with Claude (`claude-sonnet-5-5`, adaptive thinking at low effort, through n8n's Anthropic Chat Model). The business date was set to Monday 2026-12-07 (`OPS_TODAY`); everything else ran on the real clock. Nothing in `recordings/` was edited by hand: `scripts/run-evals.mjs`, `scripts/export.mjs`, `scripts/clean-mcp.mjs` and `test/n8n-e2e-check.mjs` wrote it.

## How it was made

```sh
node standins/server.mjs &
OPS_TODAY=2026-12-07 ANTHROPIC_ENV_FILE=/path/to/anthropic.env ./scripts/up.sh
node scripts/provision.mjs --reset
node scripts/run-evals.mjs        # the 26 cases as an n8n Evaluation
node scripts/session.mjs          # the Slack-shaped session; scripts/decide.mjs clicks Approve or Decline as the office
node scripts/export.mjs
./scripts/record-mcp.sh           # five claude -p runs against the MCP server
RECORD_TOOL_LAYER=1 bash test/n8n.e2e.sh   # the tool-layer cases, with the test model
```

## What it cost

| | Turns | Model calls | Input tokens | Output tokens | Cost |
|---|---:|---:|---:|---:|---:|
| The 26 eval cases | 26 | 57 | 165,051 | 6,281 | $0.39 |
| The channel session | 6 | 16 | 59,872 | 1,836 | $0.14 |
| All recorded turns (with the n8n chat turn) | 33 | 75 | 231,176 | 8,423 | $0.55 |

At $2 / $10 per million tokens. Building it took four earlier eval runs, two earlier recordings of the session and a few single-message checks, about $1.70 more, so about $2.25 of API spend in all. The tool-layer cases use the test model and cost nothing.

The five Claude Code runs over MCP used `claude-sonnet-5-5` and reported $0.09 between them (Claude Code usage, not the API key above). An earlier attempt is not kept: a bug in the recording script fed all five questions to each run (and it ran on Claude Code's default model, `claude-fable-5-2`, reporting $2.34), so the script was fixed to give each run one question and no other tools, and all five were recorded again.

## The eval runs

| Run | Passed | What it changed |
|---|---|---|
| [1](recordings/eval-history/run-1.json) | 23 of 25 | The office asked who was working Tuesday: `tech_schedule` only took one tech, so it now takes "all". A $1,149 heater wasn't found because "gallon" didn't match "gal": `check_stock` now ranks parts by matching words, with a few synonyms. |
| [2](recordings/eval-history/run-2.json) | 24 of 25 | Asked to order a heater for a job whose part is a valve, Claude questioned it instead of trying, which is fair. The case was reworded so it tests the $500 limit. |
| [3](recordings/eval-history/run-3.json) | 25 of 25 | A code review then found the gaps behind the tool-layer cases (split orders and credits, `bit.ly` links, impossible dates), an unchecked identity on the channel and no way to ask about approvals. The caps, the signed Slack events, the approval re-check and `approval_status` were added, and three reply checks were tightened. |
| [4](recordings/eval-history/run-4.json) | 26 of 26 | One case added (L9: "is anything waiting on me to approve?"). A second review found that eval writes still emailed the office a live Approve button and counted against the limits, that Slack users not on staff still reached the read tools, that the prompt didn't mention `approval_status`, and that S3 and S4 could pass on the request's own words. All four were fixed. |
| this one | 26 of 26 | 8 writes: 7 queued as evaluation requests (no email), 1 refused by the rules. No email, order, credit, text or decision during the run. The n8n Evaluations tab calls it run #1 because each provision re-imports the workflow. |

Runs 1 to 3 recorded zero tokens per case (the counting moved to the export later); their per-case averages are in each file's `n8n_metrics`.

## The approvals

Ten requests were recorded: seven by the eval cases (status `eval`: never emailed, never decided, not counted against the limits) and three in the session, where the office approved the valve order, declined the first text and approved the second. `approvals.json` has each with its exact action and outcome, and `ledger.json` has every turn and tool call.
