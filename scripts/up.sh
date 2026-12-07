#!/usr/bin/env bash
# n8n 3.4.4 + Mailpit with plain `docker run` (same stack as docker-compose.yml, for machines without the compose plugin).
#   ./scripts/up.sh                                             # Claude replaced by the test model in standins/
#   ANTHROPIC_ENV_FILE=~/keys/anthropic.env ./scripts/up.sh     # real Claude; the key goes straight into the container
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env.example; set +a
STACK="${STACK:-ops-agent}"; N8N_PORT="${N8N_PORT_OVERRIDE:-$N8N_PORT}"; MAILPIT_PORT="${MAILPIT_PORT_OVERRIDE:-$MAILPIT_PORT}"; STANDINS_PORT="${STANDINS_PORT_OVERRIDE:-$STANDINS_PORT}"
S="http://host.docker.internal:${STANDINS_PORT}"
KEY_ARGS=()
if [ -n "${ANTHROPIC_ENV_FILE:-}" ]; then KEY_ARGS=(--env-file "$ANTHROPIC_ENV_FILE"); AI_BASE=https://api.anthropic.com; else AI_BASE="$S"; fi
docker network create "$STACK" >/dev/null 2>&1 || true
docker rm -f "$STACK-n8n" "$STACK-mailpit" >/dev/null 2>&1 || true
docker run -d --name "$STACK-mailpit" --network "$STACK" -p "${MAILPIT_PORT}:8025" axllent/mailpit:v1.27 >/dev/null
docker run -d --name "$STACK-n8n" --network "$STACK" -p "${N8N_PORT}:5678" \
  --add-host host.docker.internal:host-gateway \
  -v "$STACK-n8n-data:/home/node/.n8n" \
  ${KEY_ARGS[@]+"${KEY_ARGS[@]}"} \
  -e GENERIC_TIMEZONE=America/New_York -e TZ=America/New_York \
  -e N8N_BLOCK_ENV_ACCESS_IN_NODE=false -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_PERSONALIZATION_ENABLED=false \
  -e N8N_SECURE_COOKIE=false -e WEBHOOK_URL="http://localhost:${N8N_PORT}/" \
  -e SMTP_HOST="$STACK-mailpit" -e OPS_TODAY="${OPS_TODAY:-}" \
  -e SLACK_SIGNING_SECRET="${SLACK_SIGNING_SECRET:-standin-signing-secret}" -e NODE_FUNCTION_ALLOW_BUILTIN=crypto -e N8N_DEFAULT_BINARY_DATA_MODE=default \
  -e ANTHROPIC_BASE_URL="${ANTHROPIC_BASE_URL:-$AI_BASE}" -e ANTHROPIC_MODEL="${ANTHROPIC_MODEL}" \
  -e SUPPLIER_API_BASE="${SUPPLIER_API_BASE:-$S/supplier}" -e BILLING_API_BASE="${BILLING_API_BASE:-$S/billing}" \
  -e TWILIO_API_BASE="${TWILIO_API_BASE:-$S/twilio}" -e TWILIO_ACCOUNT_SID="${TWILIO_ACCOUNT_SID:-ACstandin0000000000000000000000000}" -e TWILIO_FROM="${TWILIO_FROM:-+16145550100}" \
  -e SLACK_WEBHOOK_URL="${SLACK_WEBHOOK_URL:-$S/slack/notify}" \
  n8nio/n8n:3.4.4 >/dev/null
printf 'n8n      http://localhost:%s\nMailpit  http://localhost:%s\nClaude   %s\n' "$N8N_PORT" "$MAILPIT_PORT" "${ANTHROPIC_BASE_URL:-$AI_BASE}"
