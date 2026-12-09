# Bundled stack on TrueNAS (app + self-hosted Supabase)

`deploy/truenas/` runs the whole instance from one Compose project: the Angular app plus the
Supabase services mtg-lib uses. It is an alternative to the reference stack workflow in
[Self-hosted deployment](self-hosted.md). Both are supported; pick one per instance.

The bundled stack is deliberately smaller than Supabase's reference stack:

| Included                    | Why                                                                                       |
| --------------------------- | ----------------------------------------------------------------------------------------- |
| `app`                       | The Angular build, served by nginx with runtime `config.json`.                            |
| `gateway`                   | nginx API gateway for `/auth/v1`, `/rest/v1`, and `/functions/v1`. Replaces Envoy/Kong.   |
| `db`                        | Supabase Postgres.                                                                        |
| `db-init`                   | One-shot role-password repair. Runs on every start, before `auth` and `rest`.             |
| `auth`                      | GoTrue, the only identity provider the app uses.                                          |
| `rest`                      | PostgREST.                                                                                |
| `functions`                 | Edge Runtime with `admin-users` and `scryfall-printing` mounted from this checkout.       |
| `migrate`                   | One-shot `supabase/migrations/` runner, also seeds the initial schema for a new database. |
| `studio` (optional profile) | Supabase Studio and postgres-meta for inspecting the database.                            |
| `tools` (optional profile)  | Bun container for bootstrap, catalog sync, and the smoke test.                            |

Storage, Realtime, Analytics, and Supavisor are not included. mtg-lib does not use them
(ADR 0007, ADR 0013).

## What you need

- TrueNAS SCALE with the Docker-based Apps feature, or any Linux host with Docker Engine and
  Compose v2.
- 4 GB RAM minimum, 8 GB recommended. The first Postgres start and catalog sync are the peaks.
- A checkout of this repository on a dataset, for example `/mnt/tank/apps/mtg-lib`.
- A reserved LAN address and a local DNS name such as `mtg.home.arpa`. Do this before creating
  the first QR Label; see [Deployment](deployment.md#lan-hostname-and-dhcp).
- A trusted LAN. Do not expose any of these ports to the internet.

The examples use:

```text
/mnt/tank/apps/mtg-lib     this repository
mtg.home.arpa              stable LAN hostname
8080                       app
8000                       Supabase API gateway
8001                       optional Studio
```

## Quick start

### 1. Put the repository on the host

```bash
ssh admin@truenas
sudo mkdir -p /mnt/tank/apps
sudo chown "$USER":"$(id -gn)" /mnt/tank/apps
git clone https://github.com/JonasGeschonke/mtg-lib.git /mnt/tank/apps/mtg-lib
cd /mnt/tank/apps/mtg-lib/deploy/truenas
```

Use a dataset path you own; the examples use `/mnt/tank/apps`. Adjust ownership if your TrueNAS
user differs.

### 2. Generate `.env`

```bash
./generate-env.sh --host mtg.home.arpa --app-port 8080 --supabase-port 8000
```

This writes `deploy/truenas/.env` with a Postgres password, JWT secret, anon/service-role keys,
and a Studio crypto key. It refuses to overwrite an existing `.env` unless you pass `--force`.
Edit the file if your ports, bind address, or paths differ:

```dotenv
PUBLIC_HOST=mtg.home.arpa
APP_PORT=8080
SUPABASE_PORT=8000
STACK_DIR=/mnt/tank/apps/mtg-lib/deploy/truenas
REPO_DIR=/mnt/tank/apps/mtg-lib
```

`STACK_DIR` and `REPO_DIR` can be relative when you always run Compose from
`deploy/truenas/`. Absolute paths are safer on TrueNAS, especially if you paste the YAML into the
Apps UI.

### 3. Build and start

```bash
docker compose build app
docker compose up -d
docker compose ps
```

Wait for `db`, `auth`, `rest`, `functions`, and `gateway` to become healthy. The `migrate`
container applies every migration once and exits; check it before using the app:

```bash
docker compose logs migrate
```

Verify the API and the app's runtime config:

```bash
curl -fsS http://mtg.home.arpa:8000/rest/v1/
curl -fsS http://mtg.home.arpa:8080/config.json
```

`config.json` must show your LAN Supabase URL, the anon key, and the LAN app URL. If it does not,
fix `.env` and run `docker compose up -d --force-recreate app`.

### 4. Create the first Administrator

Public signup is off, so the first account is created with the service-role key. The `tools`
profile runs the repository's Bun scripts inside the Compose network, so no host `.env` or Bun
install is needed:

```bash
docker compose --profile tools run --rm tools \
  bun run bootstrap:admin \
  --email admin@example.com \
  --password 'a long password'
```

Sign in at `http://mtg.home.arpa:8080`, then create the rest of the trusted group under **Users**.
See [Auth](auth.md) for recovery.

### 5. Populate the catalog

```bash
docker compose --profile tools run --rm tools \
  bun run sync:catalog --scheduled
```

The first full run downloads and mirrors Scryfall's `default_cards` bulk file and is resumable.
A quick proof:

```bash
docker compose --profile tools run --rm tools \
  bun run sync:catalog --limit 500
```

Schedule the full sync daily on the host. A cron entry:

```cron
15 6 * * * cd /mnt/tank/apps/mtg-lib/deploy/truenas && docker compose --profile tools run --rm -T tools bun run sync:catalog --scheduled >> /var/log/mtg-lib-sync.log 2>&1
```

### 6. Prove parity

```bash
docker compose --profile tools run --rm tools \
  bun run smoke:test
```

The smoke test bootstraps its own Administrator, signs in, mirrors a small catalog sample,
creates a Location, adds a Card Copy, creates a Deck, and records a Loan. It writes real rows and
cannot hard-delete them, so use a fresh instance or accept the test rows. See
[Deployment](deployment.md#smoke-test).

Finally, open the app from another LAN device, generate a **QR Label**, and scan it with a phone.
The label must open `http://mtg.home.arpa:8080/l/<location-id>` and require sign-in.

## Optional Studio

Studio is off by default because it has no built-in login. Enable it only on a trusted LAN:

```bash
docker compose --profile studio up -d
```

Open `http://mtg.home.arpa:8001` and use the connection values from `.env` if prompted. Postgres
is not published; Studio reaches it over the Compose network. To keep Studio off the LAN, bind it
to loopback instead:

```dotenv
BIND_ADDRESS=127.0.0.1
```

That also binds the app and gateway to loopback, which is usually not what you want. If you need
Studio only for maintenance, leave the default stack running and start Studio with a host
firewall rule that allows only your workstation.

## Parameter reference

All normal changes happen in `deploy/truenas/.env`. The Compose file builds public URLs from
`PUBLIC_HOST`, `APP_PORT`, and `SUPABASE_PORT`; do not edit the URLs in multiple places.

| Variable                     | Default                 | What it controls                                                                   | When to change it                                                                |
| ---------------------------- | ----------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `PUBLIC_HOST`                | `mtg.home.arpa`         | Hostname in the app's `config.json`, Supabase URLs, auth redirects, and QR Labels. | Once, to your stable LAN name. Changing it later breaks existing QR Labels.      |
| `APP_PORT`                   | `8080`                  | Host port for the app container.                                                   | When 8080 is taken on the host. Recreate the app and reprint labels.             |
| `SUPABASE_PORT`              | `8000`                  | Host port for the API gateway.                                                     | When 8000 is taken. Recreate the app so `config.json` changes.                   |
| `STUDIO_PORT`                | `8001`                  | Host port for optional Studio.                                                     | Only with the `studio` profile.                                                  |
| `BIND_ADDRESS`               | `0.0.0.0`               | Interface for published ports.                                                     | Set the LAN IP or `127.0.0.1` to narrow exposure.                                |
| `STACK_DIR`                  | `.`                     | Directory with `gateway/`, `db/`, and `migrate.sh`.                                | Absolute path on TrueNAS Apps.                                                   |
| `REPO_DIR`                   | `../..`                 | mtg-lib checkout: build context, migrations, Edge Functions.                       | Absolute path on TrueNAS Apps.                                                   |
| `POSTGRES_PASSWORD`          | generated               | Postgres password for `postgres` and the Supabase service roles.                   | Generate once. Changing it after first boot requires SQL, not just an edit.      |
| `JWT_SECRET`                 | generated               | Signs Auth tokens and both legacy API keys.                                        | Generate once. Changing it signs everyone out and invalidates old API keys.      |
| `ANON_KEY`                   | generated               | Public browser key. Must be signed with `JWT_SECRET`.                              | Re-generate together with `JWT_SECRET`.                                          |
| `SERVICE_ROLE_KEY`           | generated               | Server-only key used by bootstrap, sync, smoke test, Studio, and Edge Functions.   | Re-generate together with `JWT_SECRET`.                                          |
| `PG_META_CRYPTO_KEY`         | generated               | Encrypts Studio's saved Postgres connection.                                       | Only relevant with the `studio` profile.                                         |
| `POSTGRES_DB`                | `postgres`              | Database name.                                                                     | Keep `postgres`; the first-boot scripts and images assume it.                    |
| `POSTGRES_PORT`              | `5432`                  | Postgres port inside the Compose network.                                          | Keep `5432` unless you also change every connection URL.                         |
| `PGRST_DB_SCHEMAS`           | `public,graphql_public` | Schemas exposed by PostgREST.                                                      | Leave as-is; the app uses `public`.                                              |
| `PGRST_DB_MAX_ROWS`          | `1000`                  | Maximum rows per REST response.                                                    | Lower to reduce payloads; the app paginates.                                     |
| `PGRST_DB_EXTRA_SEARCH_PATH` | `public,extensions`     | Search path for REST requests.                                                     | Leave as-is.                                                                     |
| `DISABLE_SIGNUP`             | `true`                  | Blocks public signup.                                                              | Keep `true`; Administrators create accounts.                                     |
| `ENABLE_EMAIL_SIGNUP`        | `true`                  | Enables email/password sign-in.                                                    | Keep `true`; it is the only provider.                                            |
| `ENABLE_EMAIL_AUTOCONFIRM`   | `true`                  | Skips email confirmation because no mail is sent.                                  | Keep `true`.                                                                     |
| `JWT_EXPIRY`                 | `3600`                  | Access-token lifetime in seconds.                                                  | Raise for fewer refreshes, lower for tighter sessions.                           |
| `FUNCTIONS_VERIFY_JWT`       | `false`                 | Whether the Edge Runtime router verifies JWTs before dispatch.                     | Leave `false` with the bundled router; each function verifies the caller itself. |
| `FUNCTIONS_MEMORY_LIMIT`     | `2g`                    | Shared memory limit for all function workers.                                      | Raise if large imports or Scryfall fetches are killed.                           |
| `SCRYFALL_USER_AGENT`        | `mtg-lib-self-hosted`   | User-Agent sent to Scryfall.                                                       | Set to a stable instance identifier.                                             |

Image overrides (`POSTGRES_IMAGE`, `AUTH_IMAGE`, `REST_IMAGE`, `EDGE_RUNTIME_IMAGE`, `STUDIO_IMAGE`,
`POSTGRES_META_IMAGE`, `BUN_IMAGE`, `APP_IMAGE`) are commented out in `.env.example`. The defaults
in `docker-compose.yml` are pinned. Upgrade the Supabase images together, not one at a time.

### Where each file matters

| Path                                     | Purpose                                                                            |
| ---------------------------------------- | ---------------------------------------------------------------------------------- |
| `deploy/truenas/docker-compose.yml`      | Services, image tags, ports, healthchecks, volume mounts.                          |
| `deploy/truenas/.env`                    | All instance-specific values and secrets. Never commit it.                         |
| `deploy/truenas/gateway/nginx.conf`      | API routing, CORS, and proxy timeouts.                                             |
| `deploy/truenas/db/roles.sql`            | Role passwords. Runs on first boot and on every start via `db-init`.               |
| `deploy/truenas/db/jwt.sql`              | First-boot database JWT expiry setting. Same empty-volume rule.                    |
| `deploy/truenas/migrate.sh`              | Migration runner and CLI-compatible migration bookkeeping.                         |
| `deploy/truenas/functions/main/index.ts` | Edge Runtime router. Dispatch only; no JWT verification.                           |
| `supabase/migrations/`                   | Schema. Applied by `migrate`, recorded in `supabase_migrations.schema_migrations`. |
| `supabase/functions/`                    | Edge Functions, mounted read-only into the `functions` service.                    |

## TrueNAS notes

### Run it from the shell (recommended)

TrueNAS SCALE's Apps feature is Docker-based, but the UI does not read a `.env` file and may not
run a `build:` context. Running Compose over SSH keeps the checkout and its `.env` together:

```bash
cd /mnt/tank/apps/mtg-lib/deploy/truenas
docker compose up -d
```

Containers use `restart: unless-stopped`, so they come back when the Docker service starts after
a reboot. The stack is not managed by the TrueNAS Apps UI, so it will not appear under **Apps**.
That is expected.

### Run it as a TrueNAS custom app

TrueNAS's **Install via YAML** editor does **not** read `deploy/truenas/.env` and does not
interpolate `${VAR}` references. Pasting `docker-compose.yml` directly therefore fails with
errors such as `required variable ... is missing a value`, and the fallback `down` action fails
for the same reason.

Render a self-contained copy on the NAS instead:

```bash
cd /mnt/tank/apps/mtg-lib/deploy/truenas
./generate-env.sh --host mtg.home.arpa
# set STACK_DIR and REPO_DIR to absolute paths in .env
./render-for-truenas.sh
```

`render-for-truenas.sh` runs `docker compose config` and writes `truenas-app.yaml` with every
variable resolved to a literal value. By default it removes the `app` service's
`image: mtg-lib:local` line. That tag is not in a registry, and TrueNAS pulls image references
before starting; leaving it in causes `pull access denied for mtg-lib`. With the line removed,
TrueNAS builds the app from the absolute `build.context` in the rendered file instead.

In TrueNAS:

1. Open **Apps → Discover → Install via YAML**.
2. Set the app **Name** to a value TrueNAS accepts: lowercase letters, digits, and hyphens only,
   starting with a letter and ending with a letter or digit. Use `mtg-lib`. Names such as
   `MTG-Lib`, `mtg_lib`, `mtg lib`, and `mtg-lib.` are rejected before the YAML is parsed.
3. Paste the contents of `truenas-app.yaml` into **Custom Config**.
4. Do not enable the `studio` or `tools` profiles from the UI unless you have also supplied their
   variables and host paths.

If you prefer to pull a prebuilt image instead of building in the UI, push `mtg-lib` to a registry,
set `APP_IMAGE` to that reference in `.env`, and render with `--keep-app-image`:

```bash
./render-for-truenas.sh --keep-app-image
```

Building on the NAS over SSH also works and is useful for catching build errors before the UI
install:

```bash
cd /mnt/tank/apps/mtg-lib/deploy/truenas
docker compose build app
```

`truenas-app.yaml` contains real secrets. It is gitignored, but treat it like `.env`.

### Dataset and permissions

- Keep the repository and `.env` on a dataset included in your backups.
- The containers run as root and only need read access to the mounted config, migrations, and
  functions. No `PUID`/`PGID` variables are required.
- The database lives in a named volume: `mtg-lib_db-data` for the shell workflow, or
  `ix-mtg-lib_db-data` under the TrueNAS Apps UI. Back it up with `pg_dump`; see below.
- If a mounted path is wrong, Compose creates an empty directory for a missing bind source and
  the container fails later. Check `docker compose config` to see the resolved paths.

### Port conflicts

TrueNAS or another app may already use `8000` or `8080`. Change `APP_PORT` and/or
`SUPABASE_PORT`, then recreate the app. Also reserve the host's LAN address in DHCP and add the
local DNS record, as described in [Deployment](deployment.md#lan-hostname-and-dhcp).

## Changing instance settings

### Hostname, port, or TLS

`PUBLIC_BASE_URL` is derived from `PUBLIC_HOST` and `APP_PORT`, and the app's Supabase URL from
`PUBLIC_HOST` and `SUPABASE_PORT`. Change the values in `.env`, then:

```bash
docker compose up -d --force-recreate app auth gateway
```

Changing the hostname or app port changes the URLs encoded in QR Labels. Existing printed labels
keep the old URL and stop working. There is no TLS in this stack; add a reverse proxy in front if
you need HTTPS, and set `PUBLIC_HOST`/ports accordingly. See ADR 0011.

### Auth settings

Change `DISABLE_SIGNUP`, `ENABLE_EMAIL_AUTOCONFIRM`, or `JWT_EXPIRY` in `.env`, then recreate
`auth`:

```bash
docker compose up -d --force-recreate auth
```

Do not add real SMTP. mtg-lib has no mail flows (ADR 0008). Password resets are performed by an
Administrator in the app.

### App configuration

The app reads only three values at startup: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and
`PUBLIC_BASE_URL`. Compose supplies all three from `.env`. No rebuild is needed when they change:

```bash
docker compose up -d --force-recreate app
```

### Edge Functions

The functions are mounted from `supabase/functions/` read-only. After pulling new function code,
restart the container:

```bash
docker compose restart functions
```

If you add a new function directory, add it to the `functions` service's `volumes:` list in
`docker-compose.yml`, then recreate the container. The bundled router dispatches requests without
verifying JWTs (`FUNCTIONS_VERIFY_JWT=false`), so every new function must validate its caller and
its role itself, as `admin-users` and `scryfall-printing` do.

### Image upgrades

```bash
cd /mnt/tank/apps/mtg-lib
git pull
cd deploy/truenas
docker compose pull db auth rest functions
docker compose build app
docker compose up -d
docker compose logs migrate
```

Order: back up first, apply migrations before relying on new app behavior, then update functions
and the app. `migrate` runs automatically on the next `up`. Read the Supabase release notes before
changing pinned image tags; do not mix arbitrary versions.

## Backup and restore

Back up three things: the database dump, `deploy/truenas/.env`, and the repository (or at least
the Compose/config directory).

```bash
mkdir -p /mnt/tank/backups/mtg-lib
chmod 700 /mnt/tank/backups/mtg-lib

cd /mnt/tank/apps/mtg-lib/deploy/truenas
docker compose exec -T db pg_dump \
  -U postgres -d postgres --format=custom --no-owner --no-privileges \
  > "/mnt/tank/backups/mtg-lib/db-$(date +%F).dump"

install -m 600 .env "/mnt/tank/backups/mtg-lib/stack-env-$(date +%F)"
```

The dump includes the `public` schema, the `auth` schema (accounts and password hashes), the
catalog, and migration history. Test a restore periodically; an untested backup is not a backup.

Restore into a matching stack and Postgres major version:

```bash
cd /mnt/tank/apps/mtg-lib/deploy/truenas
docker compose stop app auth rest functions gateway
docker compose up -d db
docker compose exec -T db pg_restore \
  -U postgres -d postgres --clean --if-exists --no-owner --no-privileges \
  < /mnt/tank/backups/mtg-lib/db-YYYY-MM-DD.dump
docker compose up -d
```

`pg_restore --clean` drops and recreates objects in the dump. Never restore over a live instance
without a fresh backup.

## Troubleshooting

### TrueNAS build shows "current commit information was not captured"

That is a Docker Buildx warning. It appears when Buildx cannot read Git metadata from the build
context (for example, the checkout has no `.git` directory, or `git` is unavailable to the build
client). It does not fail the build by itself. Run the build over SSH to see the real error:

```bash
cd /mnt/tank/apps/mtg-lib/deploy/truenas
docker compose build --progress plain app
```

If you are using the rendered file, use that file instead:

```bash
docker compose -f truenas-app.yaml build --progress plain app
```

### A failed TrueNAS custom app cannot be removed

The Apps UI reports `Failed 'down' action` when the stored Compose file itself is invalid or
unresolved. Read the actual Compose error first:

```bash
sudo tail -100 /var/log/app_lifecycle.log
```

If the app has no running Docker resources and the YAML is the only problem, remove the failed
custom app with:

```bash
sudo midclt call --job app.delete mtg-lib '{"force_remove_custom_app": true}'
```

Then reinstall with the rendered `truenas-app.yaml` from above. Do not delete directories under
`/mnt/.ix-apps` by hand.

### `migrate` fails

```bash
docker compose logs db auth migrate
```

The usual causes are a migration that references `auth.users` before Auth is healthy (the
Compose dependency normally prevents this), or a hand-edited migration. The runner stops at the
first failure and does not record that version, so fix the cause and rerun:

```bash
docker compose run --rm migrate
```

### `config.json` points at the wrong URL

```bash
curl -fsS http://mtg.home.arpa:8080/config.json
```

It is generated at container start. Fix `.env` and run
`docker compose up -d --force-recreate app`. The gateway's API URL must be reachable from the
user's browser, not just from another container.

### Browser requests fail with CORS or 502

- `502`: the gateway cannot reach `auth`, `rest`, or `functions`. Check `docker compose ps` and
  the target container's logs.
- CORS: changes to `gateway/nginx.conf` need a gateway recreate:
  `docker compose up -d --force-recreate gateway`.
- Edge Functions: check `docker compose logs functions`; a function that throws during startup
  appears as a 503 from the runtime.

### Functions cannot reach Supabase

The functions service uses `SUPABASE_URL=http://gateway:8000`, not the public LAN URL, to avoid
hairpin NAT. Do not change it to `PUBLIC_HOST`. The app in the browser, by contrast, must use the
public LAN URL.

### Auth is unhealthy: `password authentication failed for user "supabase_auth_admin"`

The database log makes the cause explicit:

```text
PostgreSQL Database directory appears to contain a database; Skipping initialization
... FATAL: password authentication failed for user "supabase_auth_admin"
... DETAIL: User "supabase_auth_admin" has no password assigned.
```

The data directory was already initialized, so the image skipped its init scripts and
`db/roles.sql` never ran. This happens when a `db-data` volume survives from an earlier attempt, or
when the first initialization aborted partway through.

`db-init` re-applies `db/roles.sql` on every start, before `auth` and `rest`, so a corrected
Compose file repairs an existing volume without deleting it. Re-render the TrueNAS YAML (or pull
the checkout for the shell workflow) so `db-init` exists, then start the app again:

```bash
cd /mnt/tank/apps/mtg-lib/deploy/truenas
git pull
./render-for-truenas.sh
grep -n 'db-init' truenas-app.yaml
```

Look at its result with `docker compose logs db-init`; it should print several `ALTER ROLE` lines
and exit 0.

If `db-init` itself fails with `password authentication failed for user "supabase_admin"`, the
volume was initialized with a different `POSTGRES_PASSWORD` than the one now in `.env` and the
rendered YAML. On a failed first install there is no data to keep, so start clean:

```bash
cd /mnt/tank/apps/mtg-lib/deploy/truenas

# Show the actual project resources first.
sudo docker ps -a --format '{{.Names}} {{.Status}}' | grep mtg-lib
sudo docker volume ls | grep mtg-lib

# Remove the failed TrueNAS app (it has no usable data):
sudo midclt call --job app.delete mtg-lib '{"force_remove_custom_app": true}'

# Remove any leftover containers, then the volumes:
sudo docker ps -aq --filter name=ix-mtg-lib | xargs -r sudo docker rm -f
sudo docker volume rm ix-mtg-lib_db-data ix-mtg-lib_deno-cache 2>/dev/null || true
```

Then reinstall from the UI with the freshly rendered `truenas-app.yaml`.

For the shell workflow the equivalent is `docker compose down -v`, which deletes the database.

If you have real data and cannot delete the volume, repair the role passwords by hand. The
`supabase/postgres` image makes `supabase_admin` the superuser, not `postgres`:

```bash
sudo docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" ix-mtg-lib-db-1 \
  psql -U supabase_admin -d postgres -f /docker-entrypoint-initdb.d/init-scripts/99-roles.sql
```

### Postgres password changed but Auth still fails

`db/jwt.sql` runs only when `db-data` is empty, and the superuser password itself is fixed at first
initialization. `db-init` keeps the Supabase roles in sync with `POSTGRES_PASSWORD` on every start,
but if the _superuser_ password no longer matches, `db-init` cannot connect.

Either keep the original `POSTGRES_PASSWORD`, or update the superuser password deliberately from
inside the container over the local socket, then update `.env` and recreate the stack:

```bash
docker compose exec db psql -U supabase_admin -c "alter user supabase_admin password 'NEW';"
```

For a fresh instance, `docker compose down -v` removes the database volume; that destroys all data.
