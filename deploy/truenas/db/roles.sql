-- Runs on every start through the `db-init` service, as supabase_admin. Not part of the
-- Postgres image's init sequence: a failing script there aborts the image's own migrations.
--
-- GoTrue, PostgREST, and Studio connect as their dedicated Supabase roles. The reference stack
-- sets those passwords to POSTGRES_PASSWORD; do the same here so the whole stack has one database
-- password to manage.
--
-- Some Supabase roles only exist when optional components (Storage, pg_net) are installed. The
-- bundled stack does not install them, so alter only the roles that actually exist instead of
-- failing the whole database initialization.

\set pgpass `echo "$POSTGRES_PASSWORD"`

select format('alter user %I with password %L', rolname, :'pgpass')
from pg_roles
where rolname in (
  'authenticator',
  'pgbouncer',
  'supabase_auth_admin',
  'supabase_functions_admin',
  'supabase_storage_admin'
)
\gexec
