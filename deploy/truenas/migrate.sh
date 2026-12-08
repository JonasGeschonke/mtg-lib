#!/bin/sh
# Applies supabase/migrations/ in order and records each version in
# supabase_migrations.schema_migrations, matching the Supabase CLI's bookkeeping.
#
# The migrate service is a one-shot container. It is safe to run on every `docker compose up`:
# already-applied versions are skipped, and a later `supabase db push` also sees them as applied.
#
# This deliberately does not run supabase/seed.sql. The seed contains development fixtures, not
# production data.

set -eu

: "${PGHOST:?PGHOST is required}"
: "${PGPORT:=5432}"
: "${PGDATABASE:=postgres}"
: "${PGUSER:=postgres}"
: "${PGPASSWORD:?PGPASSWORD is required}"

export PGPASSWORD

echo "[migrate] waiting for database ${PGDATABASE} at ${PGHOST}:${PGPORT}"
until pg_isready -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" >/dev/null 2>&1; do
  sleep 2
done

echo "[migrate] ensuring migration bookkeeping"
psql -v ON_ERROR_STOP=1 --quiet <<'SQL'
create schema if not exists supabase_migrations;

-- Columns match the Supabase CLI; a later CLI run can continue using this table.
create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text,
  created_by text,
  idempotency_key text,
  rollback text[]
);
SQL

applied_version() {
  psql -tAc "select 1 from supabase_migrations.schema_migrations where version = '$1'"
}

for file in /migrations/*.sql; do
  [ -e "$file" ] || continue

  filename=$(basename "$file")
  version=${filename%%_*}
  name=${filename#*_}
  name=${name%.sql}

  if [ "$(applied_version "$version")" = "1" ]; then
    echo "[migrate] skip ${version} ${name}"
    continue
  fi

  echo "[migrate] apply ${version} ${name}"
  psql -v ON_ERROR_STOP=1 --single-transaction -f "$file"

  psql -v ON_ERROR_STOP=1 --quiet -c \
    "insert into supabase_migrations.schema_migrations (version, name, statements, created_by) values ('${version}', '${name}', '{}', 'mtg-lib-compose')"
done

echo "[migrate] done"
