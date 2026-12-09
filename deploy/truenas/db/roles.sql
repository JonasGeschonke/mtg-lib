-- Runs on first boot through the db image's init scripts, and on every start through the
-- `db-init` service, so a data volume from an earlier attempt is repaired instead of failing.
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
