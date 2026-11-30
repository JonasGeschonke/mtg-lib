#!/bin/sh
# Writes config.json next to index.html from the container environment.
#
# The same image therefore works against self-hosted Supabase and Supabase Cloud (ADR 0013).
# Only the public URL and the public anon/publishable key belong here; never a service-role key.

set -eu

: "${SUPABASE_URL:?SUPABASE_URL is required}"
: "${SUPABASE_ANON_KEY:?SUPABASE_ANON_KEY is required}"
: "${PUBLIC_BASE_URL:?PUBLIC_BASE_URL is required}"

json_escape() {
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

cat > /usr/share/nginx/html/config.json <<EOF
{
  "supabaseUrl": "$(json_escape "$SUPABASE_URL")",
  "supabaseAnonKey": "$(json_escape "$SUPABASE_ANON_KEY")",
  "publicBaseUrl": "$(json_escape "$PUBLIC_BASE_URL")"
}
EOF

echo "Wrote runtime config.json for ${PUBLIC_BASE_URL}"
