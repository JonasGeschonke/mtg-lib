#!/bin/sh
# Renders a self-contained Compose file for TrueNAS Apps -> Install via YAML.
#
# The TrueNAS Apps UI does not read deploy/truenas/.env and does not interpolate ${VAR}
# references. This script runs `docker compose config` with the generated .env, producing a
# literal YAML file that can be pasted into the Apps UI.
#
# By default the app service is left build-only: the local tag `mtg-lib:local` is not a registry
# image, so TrueNAS would otherwise try to pull it and fail with "pull access denied". TrueNAS
# then builds the app from the absolute build context in the rendered file.
#
# Usage:
#   ./render-for-truenas.sh
#   ./render-for-truenas.sh --keep-app-image   # when APP_IMAGE is a real registry reference
#
# The output contains secrets. It is gitignored and written with mode 600.

set -eu

cd "$(dirname "$0")"

KEEP_APP_IMAGE=0
case "${1:-}" in
  --keep-app-image)
    KEEP_APP_IMAGE=1
    ;;
  '')
    ;;
  *)
    echo "unknown argument: $1" >&2
    exit 1
    ;;
esac

if [ ! -f .env ]; then
  echo "missing .env; run ./generate-env.sh first" >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is required to render the Compose file" >&2
  exit 1
fi

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
docker compose --env-file .env -f docker-compose.yml config > "$tmp"

if [ "$KEEP_APP_IMAGE" -eq 1 ]; then
  cp "$tmp" truenas-app.yaml
else
  # Remove only the app service's `image:` line. Other services still pull normally.
  awk '
    /^  app:$/ { in_app = 1; print; next }
    in_app && /^  [^ ]/ { in_app = 0 }
    in_app && /^    image:/ { next }
    { print }
  ' "$tmp" > truenas-app.yaml
fi

# TrueNAS supplies its own project name (`ix-<app>`). Drop the rendered top-level name and the
# fixed network/volume names so Docker Compose prefixes them with that project name instead of
# creating a separate set of `mtg-lib_*` resources that are easy to leave behind.
awk '
  NR == 1 && /^name: / { next }
  /^networks:$/ { in_resources = 1; print; next }
  /^volumes:$/ { in_resources = 1; print; next }
  /^[a-z]/ { in_resources = 0 }
  in_resources && /^    name:/ { next }
  { print }
' truenas-app.yaml > truenas-app.yaml.tmp
mv truenas-app.yaml.tmp truenas-app.yaml

chmod 600 truenas-app.yaml

cat <<'EOF'
Wrote deploy/truenas/truenas-app.yaml

In TrueNAS:
  Apps -> Discover -> Install via YAML
  Application Name: mtg-lib
  Custom Config:    paste the contents of truenas-app.yaml

The app is build-only by default, so TrueNAS builds it instead of trying to pull mtg-lib:local.
This file contains real secrets. Do not commit it or paste it into a public issue.
EOF
