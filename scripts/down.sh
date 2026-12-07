#!/usr/bin/env bash
# Stops the stack. --purge also removes the n8n volume (workflows, data tables, executions).
set -euo pipefail
STACK="${STACK:-ops-agent}"
docker rm -f "$STACK-n8n" "$STACK-mailpit" >/dev/null 2>&1 || true
if [ "${1:-}" = "--purge" ]; then docker volume rm "$STACK-n8n-data" >/dev/null 2>&1 || true; docker network rm "$STACK" >/dev/null 2>&1 || true; fi
echo stopped
