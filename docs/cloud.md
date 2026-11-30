# Supabase Cloud deployment

Supabase Cloud is the managed alternative to the reference self-hosted stack. It uses the same
migrations, Edge Functions, bootstrap command, scheduled catalog sync, and app image (ADR 0013).
Choose Cloud when you want managed Postgres, Auth, and backups and do not want to operate the
Supabase containers.

The app itself still runs on the LAN, under a stable hostname, as described in
[Deployment](deployment.md#lan-hostname-and-dhcp). Only the data layer moves to Cloud.

## 1. Create the project

1. Create a project in the [Supabase dashboard](https://supabase.com/dashboard). Pick the region
   closest to the LAN host.
2. Record the **Project URL** (`https://<project-ref>.supabase.co`) and the **publishable** (or
   legacy anon) key from **Project Settings → API**.
3. Record the **secret** (or legacy `service_role`) key too. It is used only by bootstrap, catalog
   sync, and the smoke test; never ship it to the browser.

Save the database password when the project is created. It is needed for `pg_dump` and, if you do
not use `supabase link`, for `db push`.

## 2. Auth settings

In **Authentication → Sign In / Providers → Email**:

- turn **Allow new users to sign up** off;
- keep **Email** enabled, because it is the only provider;
- turn **Confirm email** off.

In **Authentication → Emails**:

- do not configure custom SMTP. Password recovery and invitations then cannot be delivered, and
  the app has no link that requests them.

Set **Authentication → URL Configuration**:

- **Site URL**: `http://mtg.home.arpa:8080` (the LAN app URL; replace with your hostname);
- **Redirect URLs**: the same URL.

The app only uses email/password sign-in, so no OAuth provider or callback URL is required. These
settings match the self-hosted defaults in [Auth](auth.md).

If the project is recreated, configure auth again before running the smoke test.

## 3. Apply the schema

From this repository on a trusted host:

```bash
bunx supabase@3 login
bunx supabase@3 link --project-ref <project-ref>
bunx supabase@3 db push
```

`db push` applies `supabase/migrations/` in order. Use the same command for every upgrade; applied
migrations are skipped. Do not run `db reset` against Cloud, except in a disposable test project.

## 4. Deploy the Edge Functions

```bash
bunx supabase@3 functions deploy admin-users --project-ref <project-ref>
bunx supabase@3 functions deploy scryfall-printing --project-ref <project-ref>
```

Both functions are deployed with JWT verification on and validate the caller again. The platform
injects `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; do not set a service-role secret in the app
container.

`scryfall-printing` identifies itself to Scryfall with the project User-Agent. To override it:

```bash
bunx supabase@3 secrets set SCRYFALL_USER_AGENT='mtg-lib/<instance-name>' --project-ref <project-ref>
```

## 5. Configure the app container

On the LAN host, create `.env` from `.env.example`:

```dotenv
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<publishable or legacy anon key>
SUPABASE_SERVICE_ROLE_KEY=<secret or legacy service_role key>
PUBLIC_BASE_URL=http://mtg.home.arpa:8080
APP_PORT=8080
```

Then:

```bash
bun install --frozen-lockfile
docker compose build app
docker compose up -d app
curl -fsS http://mtg.home.arpa:8080/config.json
```

The same image also runs against self-hosted Supabase; only `config.json` changes. To switch an
existing deployment, edit `.env` and run `docker compose up -d --force-recreate app`.

## 6. Bootstrap the first Administrator

Public signup is off in Cloud as well, so the first account comes from the trusted host:

```bash
BOOTSTRAP_ADMIN_EMAIL=admin@example.com \
BOOTSTRAP_ADMIN_PASSWORD='a long password' \
bun run bootstrap:admin
```

The command uses `SUPABASE_SERVICE_ROLE_KEY`; it works identically on Cloud and self-hosted. The
Administrator signs in at `http://mtg.home.arpa:8080` and creates the other Users under **Users**.
See [Auth](auth.md) for recovery.

## 7. Catalog sync

The bulk mirror still runs outside Edge Functions (ADR 0014). Run it from the LAN host, a small
container, or an external scheduler that can reach the Cloud project:

```bash
cd /srv/mtg-lib
bun run sync:catalog --scheduled
```

The job reads `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from `.env`, streams Scryfall's
`default_cards` file, and upserts through `catalog_upsert_scryfall_rows()`. Progress is in the
`catalog_sync_status` view and `catalog_sync_runs` table.

Schedule a daily run with cron or a systemd timer on the host, exactly as in
[Development](development.md#scheduling). Cloud does not provide a portable job scheduler for this
workload, so do not move it into an Edge Function.

## 8. Prove parity

```bash
bun run smoke:test
SMOKE_APP_URL=http://mtg.home.arpa:8080 bun run smoke:test
```

The test bootstraps a smoke Administrator, signs in, mirrors a catalog sample, creates a Location,
adds a Card Copy, creates a Deck, and records a Loan. Use a fresh or disposable project: it writes
users and rows that cannot be hard-deleted. See [Deployment](deployment.md#smoke-test).

## Backup

Cloud backup options depend on the plan:

- **Dashboard → Database → Backups** for the managed daily backups and point-in-time recovery
  available on your plan. Enable and verify the schedule.
- A portable logical dump from any host with `pg_dump`. Use the connection string from
  **Connect** (the session pooler or direct connection, depending on plan):

  ```bash
  pg_dump "$DATABASE_URL" \
    --format=custom --no-owner --no-privileges \
    > "/srv/backups/mtg-lib/cloud-db-$(date +%F).dump"
  ```

Keep the app `.env` and the Cloud project keys with the backups. The dump contains `public`, the
`auth` schema, catalog rows, and migration history; object storage is not used by mtg-lib.

Restore with `pg_restore` into a fresh project, or use the dashboard's restore flow. After a
restore, re-apply any migrations newer than the dump, redeploy the Edge Functions, point `.env` at
the restored project, and run the smoke test.

### Upgrade

```bash
# Back up first, then:
cd /srv/mtg-lib
git pull
bun install --frozen-lockfile
bunx supabase@3 db push
bunx supabase@3 functions deploy admin-users
bunx supabase@3 functions deploy scryfall-printing
docker compose build app
docker compose up -d app
bun run smoke:test
```

Apply migrations before starting the new app code, and deploy the functions before relying on new
account or printing behavior. Supabase manages the Postgres and service upgrades on Cloud.
