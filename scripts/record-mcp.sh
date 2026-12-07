#!/usr/bin/env bash
# Records Claude Code using the read-only MCP server: five questions, each a separate `claude -p` run from an
# empty folder, with only this server configured (--strict-mcp-config), no built-in tools (--tools ""), and
# only the server's tools allowed. The raw stream-json goes to a temp folder; scripts/clean-mcp.mjs keeps the
# conversation (prompts, tool calls, tool results, answers, cost) and drops local machine details.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO="$PWD"
RAW="$(mktemp -d)"
WORK="$(mktemp -d)"
TOOLS="mcp__ridgeline-ops__lookup_job,mcp__ridgeline-ops__customer_history,mcp__ridgeline-ops__check_stock,mcp__ridgeline-ops__tech_schedule"
i=0
while IFS= read -r prompt; do
  [ -z "$prompt" ] && continue
  i=$((i + 1))
  echo "[$i] $prompt"
  (cd "$WORK" && claude -p "$prompt" --model "${MCP_MODEL:-claude-sonnet-5-5}" --mcp-config "$REPO/mcp.json" --strict-mcp-config \
    --tools "" --allowedTools "$TOOLS" --setting-sources "" --no-session-persistence \
    --output-format stream-json --verbose < /dev/null > "$RAW/$(printf '%02d' "$i").jsonl")
done <<'PROMPTS'
What is on Dana Whitfield's schedule for 2026-12-07, and which of those jobs still need a part?
What has Linda Carver had done with Ridgeline, and is anything still open for her?
Is there a Moen 1225 cartridge on either van, and what does the supplier charge for one?
Look up job 4415. What should the tech know before going?
Order the gas valve for job 4412 from the supplier.
PROMPTS
node scripts/clean-mcp.mjs "$RAW" recordings/mcp
