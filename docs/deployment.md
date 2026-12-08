# Deployment

mtg-lib ships as a static Angular build in a small nginx container. Supabase is the only
backend, and the same image runs against either target (ADR 0013):

- **[Self-hosted Supabase](self-hosted.md)** — the default and reference deployment.
- **[Supabase Cloud](cloud.md)** — managed Postgres, Auth, and Edge Functions.

Choose one target for an instance. Both use the same migrations, Edge Functions, bootstrap command,
catalog sync, and smoke test.

## One build, two targets

The app never bakes Supabase settings into the JavaScript bundle. When the container starts,
`deploy/docker-entrypoint.d/40-runtime-config.sh` writes `config.json` beside `index.html` from:

| Variable            | Meaning                                                                 |
| ------------------- | ----------------------------------------------------------------------- |
| `SUPABASE_URL`      | Public project URL browsers on the LAN can reach.                       |
| `SUPABASE_ANON_KEY` | Public anon/publishable key. Never the service-role or secret key.      |
| `PUBLIC_BASE_URL`   | Exact address the app is served from; QR Label links are built from it. |

Changing those variables and recreating the container retargets the same image without rebuilding:

```bash
docker compose up -d --force-recreate app
```

`config.json` is served with `Cache-Control: no-store`, so an open browser picks up the new target
on the next load. Hashed Angular assets are cached immutably.

## LAN hostname and DHCP

The app and Supabase must be reachable under stable names, not router-assigned IPs, because
**QR Labels** encode an absolute URL (ADR 0011, ADR 0006).

1. **Reserve the server's LAN address** in the router's DHCP settings by MAC address. The address
   may change only if you deliberately update DNS and reprint labels.
2. **Add local DNS records** on the router or a local resolver such as Pi-hole or Unbound:
   - `mtg.home.arpa` → the reserved server address (the app and Supabase share it).
   - `.home.arpa` is reserved for home networks. Avoid `.local`, which is mDNS and conflicts with
     container and printer discovery.
3. **Set the ports.** The examples use `http://mtg.home.arpa:8080` for the app and
   `http://mtg.home.arpa:8000` for the Supabase API gateway.
4. **Verify from another LAN device** before bootstrapping:

   ```bash
   ping -c 1 mtg.home.arpa
   curl -fsS http://mtg.home.arpa:8080/config.json
   curl -fsS -o /dev/null -w '%{http_code}\n' http://mtg.home.arpa:8000/rest/v1/
   ```

5. **Bind only to the LAN.** Do not forward these ports from the internet, and limit the firewall
   to the trusted LAN subnet. Public hosting is future work (`docs/future-work.md`).

Set `PUBLIC_BASE_URL` to exactly what a phone camera will open, including the port:

```dotenv
PUBLIC_BASE_URL=http://mtg.home.arpa:8080
```

Labels already printed keep the URL they encoded. Renaming the host, changing the port, or adding
TLS later means regenerating and reprinting labels.

## Compose file

The root `docker-compose.yml` runs only the app. Supabase runs from the self-hosted reference stack
or from Cloud, as linked above. For a single Compose project containing the app and a small
self-hosted Supabase stack on TrueNAS or another home server, use
[Bundled stack on TrueNAS](truenas.md) instead.

For the app-only file, create a `.env` beside the compose file from `.env.example`; `.env` is
gitignored and never committed.

```bash
cp .env.example .env
# fill SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, PUBLIC_BASE_URL
docker compose build app
docker compose up -d app
```

`SUPABASE_SERVICE_ROLE_KEY` is needed by bootstrap, catalog sync, and the smoke test, but the app
container does not receive it. Do not add it to `config.json` or to any browser-visible variable.

## Smoke test

The parity smoke test proves both targets reach the same state. It uses the service role to
bootstrap an Administrator, signs in, mirrors a small Scryfall catalog sample, searches the
catalog, creates a Location, adds a Card Copy, creates a Deck, and records a Loan.

```bash
# assumes the variables are exported or present in .env
bun run smoke:test

# also check that the running container serves the expected runtime config
SMOKE_APP_URL=http://mtg.home.arpa:8080 bun run smoke:test
```

Run it against a fresh deployment after the first bootstrap or before accepting an upgrade. It
creates two dedicated test accounts (`smoke-admin@mtg-lib.invalid` and
`smoke-borrower@mtg-lib.invalid`) and real rows that cannot be hard-deleted; use a disposable
target or archive the test Deck afterwards. The smoke Administrator is created even when another
Administrator already exists, so do not point `SMOKE_ADMIN_EMAIL` at a real account: the script
resets that account's password. Override the accounts with `SMOKE_ADMIN_EMAIL`,
`SMOKE_ADMIN_PASSWORD`, `SMOKE_BORROWER_EMAIL`, and `SMOKE_BORROWER_PASSWORD` if needed.

`--skip-sync` reuses an existing catalog, and `--sync-limit <n>` changes the sample size. A pass
looks like:

```text
[smoke] ✓ bootstrap Administrator smoke-admin@mtg-lib.invalid (recovered)
[smoke] ✓ sign in as smoke-admin@mtg-lib.invalid
[smoke] ✓ catalog sync sample: 200 Cards, 201 Printings
[smoke] ✓ catalog search found ...
[smoke] ✓ create Location Smoke Location ...
[smoke] ✓ add Card Copy ...
[smoke] ✓ create Deck Smoke Deck ...
[smoke] ✓ create and sign in borrower smoke-borrower@mtg-lib.invalid
[smoke] ✓ write Loan ...
[smoke] PASS: bootstrap, auth, catalog sync, search, Location, Card Copy, Deck, Loan
```

## Secrets and runtime settings

- Real values live only in the operator's `.env`, the Supabase stack `.env`, or the platform's
  secret store. Nothing instance-specific is committed.
- `.env.example` lists key names only.
- The browser gets the anon/publishable key and `config.json`; the service-role/secret key stays on
  the host and in Edge Functions.
- Supabase Cloud API keys: use the publishable key for `SUPABASE_ANON_KEY` and the secret key for
  `SUPABASE_SERVICE_ROLE_KEY`. Self-hosted: use `SUPABASE_PUBLISHABLE_KEY` (or legacy `ANON_KEY`)
  and `SUPABASE_SECRET_KEY` (or legacy `SERVICE_ROLE_KEY`).
