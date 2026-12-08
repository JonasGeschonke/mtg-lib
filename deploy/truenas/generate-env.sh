#!/bin/sh
# Generates deploy/truenas/.env with strong secrets and consistent public URLs.
#
# Usage:
#   ./generate-env.sh [--host mtg.home.arpa] [--app-port 8080] [--supabase-port 8000]
#                     [--studio-port 8001] [--force]
#
# Refuses to overwrite an existing .env unless --force is passed.

set -eu

cd "$(dirname "$0")"

HOST=mtg.home.arpa
APP_PORT=8080
SUPABASE_PORT=8000
STUDIO_PORT=8001
FORCE=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --host)
      HOST=${2:?--host expects a value}
      shift 2
      ;;
    --app-port)
      APP_PORT=${2:?--app-port expects a value}
      shift 2
      ;;
    --supabase-port)
      SUPABASE_PORT=${2:?--supabase-port expects a value}
      shift 2
      ;;
    --studio-port)
      STUDIO_PORT=${2:?--studio-port expects a value}
      shift 2
      ;;
    --force)
      FORCE=1
      shift
      ;;
    --help|-h)
      sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

if [ -f .env ] && [ "$FORCE" -ne 1 ]; then
  echo ".env already exists; pass --force to overwrite it" >&2
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl is required to generate secrets" >&2
  exit 1
fi

b64url() {
  openssl base64 -A | tr '+/' '-_' | tr -d '='
}

make_jwt() {
  role=$1
  now=$(date +%s)
  # Ten years is effectively permanent for a home instance; rotating JWT_SECRET still revokes it.
  exp=$((now + 315360000))
  header=$(printf '%s' '{"alg":"HS256","typ":"JWT"}' | b64url)
  payload=$(printf '{"role":"%s","iss":"mtg-lib","iat":%s,"exp":%s}' "$role" "$now" "$exp" | b64url)
  signature=$(printf '%s.%s' "$header" "$payload" | openssl dgst -sha256 -hmac "$JWT_SECRET" -binary | b64url)
  printf '%s.%s.%s' "$header" "$payload" "$signature"
}

POSTGRES_PASSWORD=$(openssl rand -hex 32)
JWT_SECRET=$(openssl rand -hex 32)
PG_META_CRYPTO_KEY=$(openssl rand -hex 24)
ANON_KEY=$(make_jwt anon)
SERVICE_ROLE_KEY=$(make_jwt service_role)

umask 077
sed \
  -e "s|^PUBLIC_HOST=.*|PUBLIC_HOST=${HOST}|" \
  -e "s|^APP_PORT=.*|APP_PORT=${APP_PORT}|" \
  -e "s|^SUPABASE_PORT=.*|SUPABASE_PORT=${SUPABASE_PORT}|" \
  -e "s|^STUDIO_PORT=.*|STUDIO_PORT=${STUDIO_PORT}|" \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${POSTGRES_PASSWORD}|" \
  -e "s|^JWT_SECRET=.*|JWT_SECRET=${JWT_SECRET}|" \
  -e "s|^ANON_KEY=.*|ANON_KEY=${ANON_KEY}|" \
  -e "s|^SERVICE_ROLE_KEY=.*|SERVICE_ROLE_KEY=${SERVICE_ROLE_KEY}|" \
  -e "s|^PG_META_CRYPTO_KEY=.*|PG_META_CRYPTO_KEY=${PG_META_CRYPTO_KEY}|" \
  .env.example > .env
chmod 600 .env

echo "Wrote $(pwd)/.env"
echo
echo "Next:"
echo "  docker compose build app"
echo "  docker compose up -d"
echo
echo "Bootstrap the first Administrator with:"
echo "  docker compose --profile tools run --rm tools bun run bootstrap:admin \\"
echo "    --email admin@example.com --password 'a long password'"
