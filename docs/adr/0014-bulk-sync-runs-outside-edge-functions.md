# The bulk catalog sync runs outside Edge Functions

Supabase Edge Functions cap CPU time at 2 seconds per request and memory at 256 MB. Streaming Scryfall's `default_cards` file means decompressing roughly 650 MB of JSONL and writing about 118k Cards, Printings, and faces, which cannot fit that budget; the hosted target does not allow raising the limits, and splitting the work into per-request invocations would need a driver, which is exactly the portable scheduler the project does not have (ADR 0013).

The daily mirror therefore runs as a Bun script (`scripts/scryfall-sync.ts`) started by the host's own scheduler (cron, a systemd timer, or an external scheduler on Cloud). It talks to Postgres through the Data API with the service role, so the same code works against a self-hosted stack and Supabase Cloud, and it keeps its progress in `catalog_sync_state` so an interrupted run resumes. Edge Functions remain responsible only for small, user-triggered Scryfall calls: the on-demand foreign-printing fetch.

Consequences: the deployment must provide a scheduler and a Bun runtime next to the database; the browser cannot trigger a full sync; and sync health is visible through the `catalog_sync_status` view and run log rather than the Edge Function dashboard.
