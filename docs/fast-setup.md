# Fast setup

This is the shortest path from a fresh checkout to a signed-in MTG Library instance. It runs the
app container against the reference self-hosted Supabase Compose stack on one machine, using
`localhost` for every address, and takes about half an hour plus image downloads.

When you are done you can sign in as an Administrator, search a local Scryfall catalog, and add
Card Copies. To expose the instance on your LAN, continue with
[Move it onto your LAN](#move-it-onto-your-lan). If you are writing code rather than operating an
instance, use the [developer path](#developer-path) instead.

This guide uses `~/mtg-lib` for this repository and `~/mtg-supabase` for the Supabase stack. All
commands are copy-pasteable as written on macOS or Linux; on Windows, run them in WSL2.

## Before you start

You need:

- **Git** to clone the two repositories.
- **Bun 1.3** for the install, bootstrap, and catalog-sync commands.
- **Docker Engine with Compose v2** for the app and Supabase containers.
- **OpenSSL**, which the Supabase key scripts use.
- **Node 16+ or Docker**, for `add-new-auth-keys.sh`. Docker is already required, so the script can
  fall back to a container.
- **Ports 8000, 8080, and 5432 free** on the machine. 8000 serves the Supabase API and Studio, 8080
  serves the app, and 5432 is the stack's Postgres pool that `db push` uses.
- **About 8 GB of RAM and 40 GB of disk** for the full container set and the catalog mirror.

Check the tools:

```bash
git --version
bun --version
docker compose version
openssl version
```

The commands assume `bun` is on your `PATH`. If Bun is missing, install it with
`curl -fsSL https://bun.sh/install | bash` and reopen the shell.

## 1. Get the code

```bash
cd ~
git clone https://github.com/JonasGeschonke/mtg-lib.git
cd mtg-lib
bun install --frozen-lockfile
```

## 2. Start the reference Supabase stack

The stack is the upstream self-hosting Docker release, pinned to a `self-hosted/v*` tag. Check
<https://github.com/supabase/supabase/tags> for the newest tag and replace `v0.8.6` below if it has
moved.

```bash
cd ~
git clone --depth 1 --branch self-hosted/v0.8.6 https://github.com/supabase/supabase.git mtg-supabase-src
mkdir -p mtg-supabase
cp -rf mtg-supabase-src/docker/. mtg-supabase
cd mtg-supabase
cp .env.example .env
```

Generate random database, JWT, and API keys and write them into `.env`:

```bash
sh utils/generate-keys.sh --update-env
sh utils/add-new-auth-keys.sh --update-env
```

`--update-env` is required: without it the scripts only print the values. The second script also
generates the publishable and secret API keys the app will use.

Now turn off public sign-up and email confirmation, and point Supabase at the app's address:

```bash
sed -i.bak \
  -e 's|^SITE_URL=.*$|SITE_URL=http://localhost:8080|' \
  -e 's|^ADDITIONAL_REDIRECT_URLS=.*$|ADDITIONAL_REDIRECT_URLS=http://localhost:8080|' \
  -e 's|^DISABLE_SIGNUP=.*$|DISABLE_SIGNUP=true|' \
  -e 's|^ENABLE_EMAIL_SIGNUP=.*$|ENABLE_EMAIL_SIGNUP=true|' \
  -e 's|^ENABLE_EMAIL_AUTOCONFIRM=.*$|ENABLE_EMAIL_AUTOCONFIRM=true|' \
  -e 's|^ENABLE_ANONYMOUS_USERS=.*$|ENABLE_ANONYMOUS_USERS=false|' \
  -e 's|^FUNCTIONS_VERIFY_JWT=.*$|FUNCTIONS_VERIFY_JWT=true|' \
  .env
```

Start the stack:

```bash
sh run.sh start
docker compose ps
```

The first run pulls the images. Wait until every service reports healthy, then check the auth
service:

```bash
curl -fsS http://localhost:8000/auth/v1/health
```

Supabase Studio is at <http://localhost:8000>. Sign in with the `DASHBOARD_USERNAME` and
`DASHBOARD_PASSWORD` values in `~/mtg-supabase/.env`.

## 3. Apply the schema and install the Edge Functions

The database starts empty. Apply the migrations in `supabase/migrations/` from this repository:

```bash
cd ~/mtg-lib
export POSTGRES_PASSWORD="$(grep '^POSTGRES_PASSWORD=' ~/mtg-supabase/.env | cut -d= -f2-)"
bunx supabase@3 db push \
  --remote "postgresql://postgres:${POSTGRES_PASSWORD}@localhost:5432/postgres" \
  --yes
```

`db push` records each migration in `supabase_migrations.schema_migrations`, so re-running it on an
upgrade applies only new migrations. Do not run `bunx supabase@3 db reset` here; it drops data and
loads the development seed.

Copy the app's Edge Functions into the stack and restart them:

```bash
cd ~/mtg-lib
rm -rf ~/mtg-supabase/volumes/functions/admin-users \
       ~/mtg-supabase/volumes/functions/scryfall-printing \
       ~/mtg-supabase/volumes/functions/_shared
cp -R supabase/functions/admin-users \
      supabase/functions/scryfall-printing \
      supabase/functions/_shared \
      ~/mtg-supabase/volumes/functions/
(cd ~/mtg-supabase && sh run.sh restart functions)
```

`admin-users` manages accounts from the app, and `scryfall-printing` fetches foreign-language or
newly released Printings on demand.

## 4. Point the app at Supabase

The app reads its Supabase settings at runtime, not at build time. Write them to `.env` in the
repository:

```bash
cd ~/mtg-lib
cat > .env <<EOF
SUPABASE_URL=http://localhost:8000
SUPABASE_ANON_KEY=$(grep '^SUPABASE_PUBLISHABLE_KEY=' ~/mtg-supabase/.env | cut -d= -f2-)
SUPABASE_SERVICE_ROLE_KEY=$(grep '^SUPABASE_SECRET_KEY=' ~/mtg-supabase/.env | cut -d= -f2-)
PUBLIC_BASE_URL=http://localhost:8080
APP_PORT=8080
EOF
```

- `SUPABASE_URL` — the Supabase API gateway, here <http://localhost:8000>.
- `SUPABASE_ANON_KEY` — the browser-safe publishable key.
- `SUPABASE_SERVICE_ROLE_KEY` — used only by bootstrap, catalog sync, and the smoke test. Never put
  it in the app's runtime config or a browser-visible variable.
- `PUBLIC_BASE_URL` — the exact address the app is served from; QR Label links are built from it.
- `APP_PORT` — the host port the Compose file publishes for the app.

### Where the URL and keys come from

Everything in that `.env` comes from the Supabase stack's own `~/mtg-supabase/.env`:

| App variable                | Supabase stack variable    | Purpose                                   |
| :-------------------------- | :------------------------- | :---------------------------------------- |
| `SUPABASE_URL`              | `SUPABASE_PUBLIC_URL`      | API gateway browsers reach                |
| `SUPABASE_ANON_KEY`         | `SUPABASE_PUBLISHABLE_KEY` | Public browser key                        |
| `SUPABASE_SERVICE_ROLE_KEY` | `SUPABASE_SECRET_KEY`      | Server-side key for scripts and functions |

Print them at any time:

```bash
grep -E '^(SUPABASE_PUBLIC_URL|SUPABASE_PUBLISHABLE_KEY|SUPABASE_SECRET_KEY)=' ~/mtg-supabase/.env
```

Older stacks name the same keys `ANON_KEY` and `SERVICE_ROLE_KEY`; either generation works.

## 5. Build and start the app

```bash
cd ~/mtg-lib
docker compose build app
docker compose up -d app
docker compose ps
```

Check that the container received the settings:

```bash
curl -fsS http://localhost:8080/config.json
```

The JSON must show `http://localhost:8000` as `supabaseUrl`, `http://localhost:8080` as
`publicBaseUrl`, and the publishable key. If it does not, fix `.env` and run
`docker compose up -d --force-recreate app`; no rebuild is needed to change runtime settings.

## 6. Create the first Administrator

Public sign-up is disabled, so no account exists yet. Create the first Administrator with the
service-role key:

```bash
cd ~/mtg-lib
BOOTSTRAP_ADMIN_EMAIL=admin@example.com \
BOOTSTRAP_ADMIN_PASSWORD='a long password' \
bun run bootstrap:admin
```

Replace the email and password with your own. The password must be at least 8 characters. The
command creates a confirmed Auth User and promotes its profile to `administrator`, without sending
mail. It refuses to run once an Administrator exists; after that, reset this account or promote
another one with `--force` and a new password. Short recovery recipes are in
[Accounts and authentication](auth.md#bootstrap-the-first-administrator).

## 7. Sync the Scryfall catalog

The app searches a local mirror of Scryfall's `default_cards` bulk file, so run a small sample
first:

```bash
cd ~/mtg-lib
bun run sync:catalog --limit 500
```

That proves the service-role key and database path work. Then mirror the full catalog so search,
**Add copy**, and imports are useful:

```bash
bun run sync:catalog
```

The full run downloads and upserts roughly 118,000 rows. It is resumable and idempotent, so an
interrupted run continues where it stopped and re-running it is always safe.

## 8. Sign in

Open <http://localhost:8080> and sign in with the Administrator email and password from step 6.
Then create the rest of the trusted group under **Users**. There is no invitation or password-reset
email; an Administrator sets passwords directly. See
[Accounts and authentication](auth.md#manage-accounts).

The app is now a working instance. A quick tour:

- **Search** finds Cards in the mirrored catalog and **Add copy** puts a Card Copy into your
  Collection.
- **Locations** holds the physical places your cards live, including assembled Decks.
- **Decks** plans a Commander **Deck** from planned slots.

## Move it onto your LAN

The `localhost` addresses above work only on the host. For a real instance, reserve the host's LAN
address and give it a stable name, then replace the localhost name in `SUPABASE_PUBLIC_URL`,
`API_EXTERNAL_URL`, `SITE_URL`, and `ADDITIONAL_REDIRECT_URLS` in `~/mtg-supabase/.env`, and in
`SUPABASE_URL`, `PUBLIC_BASE_URL`, and `APP_PORT` in `~/mtg-lib/.env`. Restart the stack, recreate
the app, and repeat the step 3 `db push` command with the new host.

Changing `PUBLIC_BASE_URL` changes the links encoded in new QR Labels. Already printed labels keep
the address they encoded, so reprint them after moving the instance. The full procedure, including
DNS, firewall, upgrades, and backups, is in [Self-hosted deployment](self-hosted.md); the hostname
rules are in [Deployment](deployment.md#lan-hostname-and-dhcp). For a single Compose project on a
home server use [TrueNAS and home servers](truenas.md), and for managed services use
[Supabase Cloud](cloud.md).

## Developer path

If you are changing code, do not run the Compose stack or the app container. The local Supabase CLI
stack is smaller, runs the app from source with live reload, and is documented end to end in the
[Development](development.md) guide.

## If something fails

| Symptom                                            | Fix                                                                                            |
| :------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| `Invalid API key` or `401` from the app            | The app key does not match the stack. Re-run the step 4 block, then recreate the app.          |
| `config.json` still shows `localhost` after a move | `docker compose up -d --force-recreate app`; confirm `.env` first.                             |
| Sign-in says the account does not exist            | Run the bootstrap command again; it needs `SUPABASE_SERVICE_ROLE_KEY` in `.env`.               |
| Bootstrap refuses because an Administrator exists  | Use `--force` with a new password, or sign in as that Administrator.                           |
| Search returns nothing or **Add copy** is disabled | The catalog is empty; run `bun run sync:catalog`.                                              |
| Account management returns `404` or `401`          | The `admin-users` function is missing or stale; repeat the copy and restart in step 3.         |
| Port 8000, 8080, or 5432 is already in use         | Stop the other process, or change the port in both Supabase and app URLs so they stay aligned. |

## Next steps

- [Getting started](getting-started.md) covers requirements and how the deployment targets differ.
- [Accounts and authentication](auth.md) explains roles, account recovery, and lockout handling.
- [Future work](future-work.md) lists what v1 deliberately leaves out.
