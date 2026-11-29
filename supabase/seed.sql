-- Seed data for local development.
--
-- The core schema and its reference rows (formats, singleton settings, sync state) are created
-- by migrations under supabase/migrations. Add local-only fixtures here when a UI or integration
-- flow needs them; never put real instance values or secrets in this file.

-- A starting place to hold Card Copies so the manual add flow works on a clean local database.
insert into public.locations (id, name, location_type)
values ('50000000-0000-4000-8000-0000000000ff', 'Unsorted', 'box')
on conflict (id) do nothing;
