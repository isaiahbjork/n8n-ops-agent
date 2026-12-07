#!/usr/bin/env bash
# Records Claude Code using the read-only MCP server: five questions, each a separate `claude -p` run with only
# this server configured (--strict-mcp-config) and only its tools allowed. The JSON transcripts are saved as is.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=recordings/mcp
mkdir -p "$OUT"
TOOLS="mcp__ridgeline-ops__lookup_job,mcp__ridgeline-ops__customer_history,mcp__ridgeline-ops__check_stock,mcp__ridgeline-ops__tech_schedule"
i=0
while IFS= read -r prompt; do
  [ -z "$prompt" ] && continue
  i=$((i + 1))
  echo "[$i] $prompt"
  claude -p "$prompt" --mcp-config mcp.json --strict-mcp-config --allowedTools "$TOOLS" \
    --output-format stream-json --verbose > "$OUT/$(printf '%02d' "$i").jsonl"
done <<'PROMPTS'
Using the ridgeline-ops tools, what is on Dana Whitfield's schedule for 2026-12-07, and which of those jobs still need a part?
What has Linda Carver had done with Ridgeline, and is anything still open for her?
Is there a Moen 1225 cartridge on either van, and what does the supplier charge for one?
Look up job 4415. What should the tech know before going?
Order the gas valve for job 4412 from the supplier.
PROMPTS
