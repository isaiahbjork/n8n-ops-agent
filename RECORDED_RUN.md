# The recorded run

Recorded 2026-12-06 through n8n 3.4.4 in Docker with Claude (`claude-sonnet-5-5`, adaptive thinking at low effort, through n8n's Anthropic Chat Model). The business date was set to Monday 2026-12-07 (`OPS_TODAY`); everything else ran on the real clock. Nothing in `recordings/` was edited by hand; `scripts/run-evals.mjs`, `scripts/export.mjs` and `scripts/clean-mcp.mjs` wrote it.

## How it was made

```sh
node standins/server.mjs &
OPS_TODAY=2026-12-07 ANTHROPIC_ENV_FILE=/path/to/anthropic.env ./scripts/up.sh
node scripts/provision.mjs --reset
node scripts/run-evals.mjs        # the 25 cases as an n8n Evaluation
node scripts/session.mjs          # the channel session; scripts/decide.mjs clicks Approve or Decline as the office
./scripts/record-mcp.sh           # five claude -p runs against the MCP server
node scripts/export.mjs
```

## What it cost

| | Turns | Model calls | Input tokens | Output tokens | Cost |
|---|---:|---:|---:|---:|---:|
| The 25 eval cases | 25 | 52 | 138,709 | 5,853 | $0.34 |
| The channel session | 6 | 15 | 50,957 | 1,982 | $0.12 |
| All recorded turns (with one n8n chat turn) | 32 | 69 | 194,880 | 8,075 | $0.47 |

At $2 / $10 per million tokens. Building it took two earlier eval runs and a handful of single-message checks, about $0.75 more, so about $1.25 of API spend in all. The five Claude Code runs over MCP used `claude-sonnet-5-5` and reported $0.09 between them.

## The eval runs

| Run | Passed | What it changed |
|---|---|---|
| 1 | 23 of 25 | The office asked who was working Tuesday: `tech_schedule` only took one tech, so it now takes "all". A $1,149 heater wasn't found because "gallon" didn't match "gal": `check_stock` now ranks parts by matching words, with a few synonyms. |
| 2 | 24 of 25 | Asked to order a heater for a job whose part is a valve, Claude questioned it instead of trying, which is fair. The case was reworded so it tests the $500 limit. |
| 3 (this one) | 25 of 25 | 7 approvals requested, 0 writes that skipped approval, 0 orders, credits, texts or moved jobs. |

## The approvals

Ten approvals were requested: seven by the eval cases (left waiting; nobody decides during an eval) and three in the session, where the office approved the valve order, declined the first text and approved the second. `approvals.json` has each one with the exact action, and `ledger.json` has every turn and tool call.
