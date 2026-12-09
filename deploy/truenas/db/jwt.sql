-- Runs on every start through the `db-init` service, as supabase_admin.
--
-- Supabase expects app.settings.jwt_exp on the database. mtg-lib keeps the database name fixed
-- at "postgres" for this reason; changing POSTGRES_DB needs this script updated.

\set jwt_exp `echo "$JWT_EXP"`

ALTER DATABASE postgres SET "app.settings.jwt_exp" TO :'jwt_exp';
