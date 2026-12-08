-- Runs once, when the Postgres data volume is first initialized.
--
-- Supabase expects app.settings.jwt_exp on the database. mtg-lib keeps the database name fixed
-- at "postgres" for this reason; changing POSTGRES_DB after first boot needs this script updated
-- and the database recreated.

\set jwt_exp `echo "$JWT_EXP"`

ALTER DATABASE postgres SET "app.settings.jwt_exp" TO :'jwt_exp';
