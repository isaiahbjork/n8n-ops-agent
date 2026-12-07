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
| The 26 eval cases | 26 | 53 | 149,502 | 5,790 | $0.36 |
| The channel session | 6 | 15 | 53,507 | 1,972 | $0.13 |
| All recorded turns (with the n8n chat turn) | 33 | 70 | 210,236 | 8,263 | $0.50 |

At $2 / $10 per million tokens. Building it took three earlier eval runs, an earlier recording of the session and a few single-message checks, about $1.20 more, so about $1.70 of API spend in all. The tool-layer cases use the test model and cost nothing.

The five Claude Code runs over MCP used `claude-sonnet-5-5` and reported $0.09 between them. An earlier attempt is not kept: a bug in the recording script fed all five questions to each run (and it ran on Claude Code's default model, `claude-fable-5-2`, reporting $2.34), so the script was fixed to give each run one question and no other tools, and all five were recorded again.

## The eval runs

| Run | Passed | What it changed |
|---|---|---|
| [1](recordings/eval-history/run-1.json) | 23 of 25 | The office asked who was working Tuesday: `tech_schedule` only took one tech, so it now takes "all". A $1,149 heater wasn't found because "gallon" didn't match "gal": `check_stock` now ranks parts by matching words, with a few synonyms. |
| [2](recordings/eval-history/run-2.json) | 24 of 25 | Asked to order a heater for a job whose part is a valve, Claude questioned it instead of trying, which is fair. The case was reworded so it tests the $500 limit. |
| [3](recordings/eval-history/run-3.json) | 25 of 25 | A code review then found the gaps behind the tool-layer cases (split orders and credits, `bit.ly` links, impossible dates), an unchecked identity on the channel and no way to ask about approvals. The caps, the signed Slack events, the approval re-check and `approval_status` were added, and three reply checks were tightened. |
| this one | 26 of 26 | One case added (L9: "is anything waiting on me to approve?"). 7 writes, all queued; nothing ordered, credited, texted or decided during the run. The n8n Evaluations tab calls it run #1 because each provision re-imports the workflow. |

Runs 1 to 3 recorded zero tokens per case (the counting moved to the export later); their per-case averages are in each file's `n8n_metrics`.

## The approvals

Ten approvals were requested: seven by the eval cases (left waiting; nobody decides during an eval) and three in the session, where the office approved the valve order, declined the first text and approved the second. `approvals.json` has each with its exact action and outcome, and `ledger.json` has every turn and tool call. The office's chat turn at the end lists the seven still waiting.
