#!/bin/sh
# Renders a self-contained Compose file for TrueNAS Apps -> Install via YAML.
#
# The TrueNAS Apps UI does not read deploy/truenas/.env and does not interpolate ${VAR}
# references. This script runs `docker compose config` with the generated .env, producing a
# literal YAML file that can be pasted into the Apps UI.
#
# Usage:
#   ./render-for-truenas.sh
#
# The output contains secrets. It is gitignored and written with mode 600.

set -eu

cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "missing .env; run ./generate-env.sh first" >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is required to render the Compose file" >&2
  exit 1
fi

docker compose --env-file .env -f docker-compose.yml config > truenas-app.yaml
chmod 600 truenas-app.yaml

cat <<'EOF'
Wrote deploy/truenas/truenas-app.yaml

In TrueNAS:
  Apps -> Discover -> Install via YAML
  Application Name: mtg-lib
  Custom Config:    paste the contents of truenas-app.yaml

This file contains real secrets. Do not commit it or paste it into a public issue.
EOF
