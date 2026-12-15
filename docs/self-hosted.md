# Self-hosted deployment

This is the reference target: the app container plus the official self-hosted Supabase stack, both
on one LAN host. It uses the upstream [self-hosting Docker
guide](https://supabase.com/docs/guides/self-hosting/docker) for Supabase and adds only the app,
schema, Edge Functions, and scheduled catalog sync.

If you want one Compose project that starts both the app and a smaller Supabase stack (Postgres,
Auth, PostgREST, and Edge Functions), use the [bundled stack on TrueNAS](truenas.md). It is
designed for a home server and does not include Storage, Realtime, Analytics, or Supavisor.

## What you need

- A Linux host with Docker Engine and Docker Compose v2, 4 GB RAM minimum (8 GB recommended), 40 GB
  disk, and a LAN address reserved by DHCP.
- Bun 1.3 on the host for bootstrap, catalog sync, and the smoke test (`bun --version`).
- OpenSSL, plus Node 16+ or Docker, for the Supabase key-generation scripts.
- Git, and a stable LAN hostname as described in [Deployment](deployment.md#lan-hostname-and-dhcp).
- A trusted LAN. Do not expose the app or Supabase to the internet.

The examples below use:

```text
/srv/supabase   self-hosted Supabase reference stack
/srv/mtg-lib    this repository
mtg.home.arpa   stable LAN hostname
8080            app port
8000            Supabase API gateway port
```

## 1. Install the Supabase reference stack

Use a pinned `self-hosted/v*` release. Replace the tag with the current one from
<https://github.com/supabase/supabase/tags>.

```bash
cd /srv
git clone --depth 1 --branch self-hosted/v0.8.6 https://github.com/supabase/supabase supabase-src
mkdir -p /srv/supabase
cp -rf /srv/supabase-src/docker/. /srv/supabase
cd /srv/supabase
cp .env.example .env
sh utils/generate-keys.sh --update-env
sh utils/add-new-auth-keys.sh --update-env
```

`generate-keys.sh` writes random database, JWT, and service secrets. `add-new-auth-keys.sh` adds the
asymmetric key pair and the publishable/secret API keys. Pass `--update-env` to both so they edit
`.env`; without it they only print the values. Review `.env` before starting; the reference stack's
placeholder values must all be replaced.

## 2. Configure Supabase for the LAN

Edit `/srv/supabase/.env`:

```dotenv
SUPABASE_PUBLIC_URL=http://mtg.home.arpa:8000
API_EXTERNAL_URL=http://mtg.home.arpa:8000/auth/v1
SITE_URL=http://mtg.home.arpa:8080
ADDITIONAL_REDIRECT_URLS=http://mtg.home.arpa:8080
API_GW_HTTP_PORT=8000

# Email/password sign-in without public signup or mail (ADR 0008).
DISABLE_SIGNUP=true
ENABLE_EMAIL_SIGNUP=true
ENABLE_EMAIL_AUTOCONFIRM=true
ENABLE_ANONYMOUS_USERS=false
# Do not add a real SMTP provider. The app never sends mail.

# The functions verify the caller themselves; keep gateway verification on as well.
FUNCTIONS_VERIFY_JWT=true
```

Leave the `SMTP_*` values as the reference stack ships them, or clear them. No account flow in the
app sends mail: signup is disabled, confirmations are off, and password resets are done by an
Administrator in the app. The same settings are explained per target in [Auth](auth.md).

> The reference stack maps the API gateway to port 8000 and Postgres through Supavisor on port 5432. Keep those defaults unless you change every URL and the firewall together.

## 3. Start Supabase

```bash
cd /srv/supabase
sh run.sh start
docker compose ps
```

Wait until the services are healthy. Open `http://mtg.home.arpa:8000` and sign in to Studio with
`DASHBOARD_USERNAME` and `DASHBOARD_PASSWORD` from `.env`.

## 4. Apply the mtg-lib schema

From this repository on the host:

```bash
cd /srv/mtg-lib
export POSTGRES_PASSWORD='<value from /srv/supabase/.env>'
bunx supabase@3 db push \
  --db-url "postgresql://postgres:${POSTGRES_PASSWORD}@mtg.home.arpa:5432/postgres"
```

`db push` applies `supabase/migrations/` in order and records them in
`supabase_migrations.schema_migrations`. Run it again on every upgrade; already-applied migrations
are skipped.

Do not run `bunx supabase@3 db reset` against a real deployment. It drops data and reloads the
development seed.

## 5. Install the Edge Functions

Self-hosted Edge Functions are files in the reference stack's `volumes/functions` directory. Copy
only the app's functions and their shared code; keep the stack's `main` and `hello` directories.

```bash
cd /srv/mtg-lib
rm -rf /srv/supabase/volumes/functions/admin-users \
       /srv/supabase/volumes/functions/scryfall-printing \
       /srv/supabase/volumes/functions/_shared
cp -R supabase/functions/admin-users \
      supabase/functions/scryfall-printing \
      supabase/functions/_shared \
      /srv/supabase/volumes/functions/
cd /srv/supabase
sh run.sh restart functions
```

`admin-users` creates, resets, and disables accounts. `scryfall-printing` fetches and caches
foreign-language or newly released Printings on demand. Both validate the caller's access token and
use the service role internally.

## 6. Configure the app

```bash
cd /srv/mtg-lib
cp .env.example .env
```

Fill in `/srv/mtg-lib/.env`:

```dotenv
SUPABASE_URL=http://mtg.home.arpa:8000
SUPABASE_ANON_KEY=<SUPABASE_PUBLISHABLE_KEY from /srv/supabase/.env>
SUPABASE_SERVICE_ROLE_KEY=<SUPABASE_SECRET_KEY from /srv/supabase/.env>
PUBLIC_BASE_URL=http://mtg.home.arpa:8080
APP_PORT=8080
```

`SUPABASE_ANON_KEY` is the browser key; `SUPABASE_SERVICE_ROLE_KEY` is used only by bootstrap,
catalog sync, and the smoke test. Older reference stacks call these `ANON_KEY` and
`SERVICE_ROLE_KEY`; either generation works.

Install the scripts' dependencies:

```bash
bun install --frozen-lockfile
```

## 7. Bootstrap the first Administrator

Public signup is off, so no account exists yet. Create the first Administrator with the service-role
key:

```bash
BOOTSTRAP_ADMIN_EMAIL=admin@example.com \
BOOTSTRAP_ADMIN_PASSWORD='a long password' \
bun run bootstrap:admin
```

This sets the only account needed to start. Sign in at `http://mtg.home.arpa:8080`, then create the
rest of the trusted group under **Users**. See [Auth](auth.md) for account recovery.

## 8. Start the app

```bash
cd /srv/mtg-lib
docker compose build app
docker compose up -d app
docker compose ps
curl -fsS http://mtg.home.arpa:8080/config.json
```

The printed `config.json` must show the LAN Supabase URL, the public key, and the LAN app URL. If
not, fix `.env` and run `docker compose up -d --force-recreate app`.

## 9. Populate the catalog

Run one sync before inviting Users so search and **Add copy** work:

```bash
cd /srv/mtg-lib
bun run sync:catalog --scheduled
```

The first full run downloads and mirrors the `default_cards` bulk file. It is resumable, so an
interrupted run continues where it stopped. A quick proof:

```bash
bun run sync:catalog --limit 500
```

Schedule the full sync daily with the host's scheduler. A cron entry:

```cron
15 6 * * * cd /srv/mtg-lib && /home/mtg/.bun/bin/bun run sync:catalog --scheduled >> /var/log/mtg-lib-sync.log 2>&1
```

The systemd timer alternative is in [Development](development.md#scheduling). The job runs outside
Supabase by design (ADR 0014); no Extensions or Edge Function scheduler are involved.

## 10. Prove parity

```bash
cd /srv/mtg-lib
SMOKE_APP_URL=http://mtg.home.arpa:8080 bun run smoke:test
```

It bootstraps a smoke Administrator, signs in, mirrors a small catalog sample, creates a Location,
adds a Card Copy, creates a Deck, and records a Loan. Run it on a fresh stack before handing the
instance to Users; see [Deployment](deployment.md#smoke-test).

Finally, open the app from another LAN device, sign in, generate a **QR Label**, and scan it with a
phone on the same network. The label must open
`http://mtg.home.arpa:8080/l/<location-id>` and require sign-in.

## Backup

Back up three things: the Postgres database, the Supabase `.env` (it holds the JWT and API keys),
and the app `.env`. Keep the copies off the host and restrict their permissions.

```bash
mkdir -p /srv/backups/mtg-lib
chmod 700 /srv/backups/mtg-lib

cd /srv/supabase
docker compose exec -T db pg_dump \
  -U postgres -d postgres --format=custom --no-owner --no-privileges \
  > "/srv/backups/mtg-lib/db-$(date +%F).dump"

install -m 600 /srv/supabase/.env "/srv/backups/mtg-lib/supabase-env-$(date +%F)"
install -m 600 /srv/mtg-lib/.env "/srv/backups/mtg-lib/app-env-$(date +%F)"
```

The dump includes `public` (Users, Card Copies, Locations, Decks, Loans, Movements), the `auth`
schema (accounts and password hashes), catalog rows, and migration history. It does not include
Docker volumes or the Supabase images.

Wrap those commands in a small script and schedule it nightly with cron or a systemd timer. Keep the
references to `.env` and the backup directory in that script, and test a restore periodically; an
untested backup is not a backup.

### Restore

Restore into a matching reference stack before starting the app. On a replacement host:

1. Install the same Supabase release and restore the backed-up `.env` and app `.env`.
2. Start only Postgres: `cd /srv/supabase && docker compose up -d db`.
3. Restore the dump:

   ```bash
   docker compose exec -T db pg_restore \
     -U postgres -d postgres --clean --if-exists --no-owner --no-privileges \
     < /srv/backups/mtg-lib/db-YYYY-MM-DD.dump
   ```

4. Start the rest of Supabase (`sh run.sh start`), rebuild the app, and run the smoke test.

`--clean` drops and recreates the objects in the dump. Restore only into a stack with the same
Supabase major version, and never restore over a live stack without a fresh backup.

## Upgrade

Order matters: back up first, apply database migrations before the new app code, then update
functions and the container.

```bash
# 1. Back up (see above), then fetch the new app release.
cd /srv/mtg-lib
git pull
bun install --frozen-lockfile

# 2. Apply new migrations.
export POSTGRES_PASSWORD='<from /srv/supabase/.env>'
bunx supabase@3 db push \
  --db-url "postgresql://postgres:${POSTGRES_PASSWORD}@mtg.home.arpa:5432/postgres"

# 3. Update Edge Functions and restart them.
rm -rf /srv/supabase/volumes/functions/admin-users \
       /srv/supabase/volumes/functions/scryfall-printing \
       /srv/supabase/volumes/functions/_shared
cp -R supabase/functions/admin-users \
      supabase/functions/scryfall-printing \
      supabase/functions/_shared \
      /srv/supabase/volumes/functions/
(cd /srv/supabase && sh run.sh restart functions)

# 4. Rebuild and replace the app. Runtime config comes from .env.
docker compose build app
docker compose up -d app

# 5. Prove the result.
bun run smoke:test
```

Supabase itself upgrades separately with the reference stack's `update.sh`. Read its changelog and
the [updating guide](https://supabase.com/docs/guides/self-hosting/updating), take a backup, and
upgrade Supabase before or after the app — not in the middle of the same maintenance window without
a restore point. Pinned images are tested together; do not mix arbitrary image tags.

After an upgrade, regenerate QR Labels only if `PUBLIC_BASE_URL` changed. Labels that still resolve
under the same base URL remain valid.
