#!/usr/bin/env bash
# The agent end to end inside a real n8n 3.4.4 (Docker), with the test model in place of Claude: a tech asks for a
# part to be ordered, the write tool queues it, the office approves from the email, and only then is it ordered.
# Uses its own stack name and ports, so it can run next to a working copy.  bash test/n8n.e2e.sh
set -euo pipefail
cd "$(dirname "$0")/.."
export STACK=ops-ci N8N_PORT_OVERRIDE="${N8N_PORT_OVERRIDE:-45680}" MAILPIT_PORT_OVERRIDE="${MAILPIT_PORT_OVERRIDE:-45727}" STANDINS_PORT_OVERRIDE="${STANDINS_PORT_OVERRIDE:-45712}" OPS_TODAY=2026-12-07
node standins/server.mjs --port "$STANDINS_PORT_OVERRIDE" & SPID=$!
cleanup() { kill "$SPID" 2>/dev/null || true; ./scripts/down.sh --purge >/dev/null; }
trap cleanup EXIT
./scripts/up.sh
node scripts/provision.mjs --reset > /dev/null
node test/n8n-e2e-check.mjs
