#!/bin/sh
# Runs in the db-init one-shot container after Postgres reports healthy.
#
# Applied on every start, so an existing data volume is repaired rather than requiring deletion.
# Connection settings come from the environment (PGHOST, PGDATABASE, PGUSER, PGPASSWORD).

set -eu

psql -v ON_ERROR_STOP=1 --no-psqlrc -f /roles.sql
psql -v ON_ERROR_STOP=1 --no-psqlrc -f /jwt.sql
