# Angular and Supabase only — no custom application server

Privileged work exists (Scryfall sync, account creation, import batches), but self-hosting should remain one stack. The Angular app talks to Supabase directly under RLS; Supabase Edge Functions perform privileged operations and `pg_cron` schedules the catalog sync. No separate Node or Go service is deployed. Consequences: logic needing elevated privileges lives in Edge Functions, which are harder to unit test and constrained by the self-hosted Edge Runtime.
