#!/usr/bin/env bash
# Starts the Petals API on Azure App Service (Linux).
# Startup command in the portal: bash /home/site/wwwroot/startup.sh
# Secrets and addresses come from the app's environment variables, never from this file.
set -euo pipefail
cd "$(dirname "$0")"

export NODE_ENV="${NODE_ENV:-production}"
export PORT="${PORT:-8080}"
# /home survives restarts and new deployments; wwwroot is replaced by each deployment.
export UPLOADS_DIR="${UPLOADS_DIR:-/home/data/uploads}"
mkdir -p "$UPLOADS_DIR"

# Database migrations run as the server starts. exec lets Azure stop the process cleanly.
exec node --import tsx src/entry/api.ts
