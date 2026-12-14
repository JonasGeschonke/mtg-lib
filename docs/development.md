# Development

## Prerequisites

- [Bun](https://bun.sh) 1.3 (`bun --version`)
- Docker, for the local Supabase stack
- Supabase CLI 3 (`bunx supabase@3 --version`), or a globally installed `supabase`

This project uses **Bun**, not npm. Use `bun install`, `bun run <script>`, and `bunx <command>`.
`bun.lock` is the committed lockfile; do not add or commit a `package-lock.json`.

## First run

```bash
bun install
cp .env.example .env
```

Fill `.env` with values from the local Supabase stack:

```bash
bunx supabase@3 start
bunx supabase@3 status -o env
```

Use the printed `API_URL` and `ANON_KEY`:

```dotenv
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_ANON_KEY=<anon key from `supabase status`>
PUBLIC_BASE_URL=http://localhost:4200
```

Generate the runtime configuration and start the app:

```bash
bun run config:local
bun start
```

The app is at <http://localhost:4200>. Supabase Studio is at <http://localhost:54323>.

Local auth mirrors production: public sign-up is disabled, email confirmation is off, and no
SMTP server is required. Create the first Administrator with the bootstrap command:

```bash
BOOTSTRAP_ADMIN_EMAIL=admin@example.com \
BOOTSTRAP_ADMIN_PASSWORD='a long password' \
bun run bootstrap:admin
```

That command uses `SUPABASE_SERVICE_ROLE_KEY` from `.env`. After signing in, create more Users
from **Users** in the app; deploy the `admin-users` Edge Function first with
`bunx supabase@3 functions deploy admin-users`. See `docs/auth.md` for self-hosted and Cloud
settings, account management, and lockout recovery.

Stop the stack with:

```bash
bunx supabase@3 stop
```

## Runtime configuration

The build does not bake in Supabase settings. At startup the browser fetches `config.json` from
the app root:

```json
{
  "supabaseUrl": "http://127.0.0.1:54321",
  "supabaseAnonKey": "<public anon key>",
  "publicBaseUrl": "http://localhost:4200"
}
```

- `supabaseUrl` — the project URL, without a trailing slash requirement.
- `supabaseAnonKey` — the public anon key, never a service-role key.
- `publicBaseUrl` — where the app is served; QR Label URLs are built from it.

`public/config.json` is gitignored. `bun run config:ensure` copies `public/config.example.json`
when it is missing so clean checkouts and CI can build. `bun run config:local` writes it from
`.env`.

To retarget an existing build, replace `config.json` beside `index.html` in
`dist/mtg-lib/browser/` and reload. No rebuild is needed, so the same artifact can point at the
self-hosted stack or Supabase Cloud (ADR 0013).

See `.env.example` for the variable names. Never commit real instance values or secret keys.

## Database

The schema lives in `supabase/migrations/` and is applied from an empty database by:

```bash
bunx supabase@3 db reset
```

Tables, constraints, and triggers are commented inline. Row Level Security is enabled on every
table: authenticated Users can read shared data, only a Card Copy's Owner can edit it, any User
can edit Decks, and Administrators alone can change instance settings and roles. Catalog writes
and account administration use the service role from the sync job and Edge Functions.

Database tests use pgTAP and run against the local stack:

```bash
bunx supabase@3 test db supabase/tests/database
```

The tests cover owner-only Card Copy writes, shared Deck access, archive and Movement retention,
Loan custody changes and returns, Location constraints and the Location tree roll-ups, moves and
guided deletion, the Collection import pipeline, Deck planning and Commander validation,
administrator-only settings, catalog sync idempotency, the catalog/Collection search filters and
facets, manual Card Copy defaults, Finish validation, the Collection list's filters and pagination,
and the copy detail functions.

## Catalog sync

The app searches a local mirror of Scryfall's `default_cards` bulk file; it never uses Scryfall's
search API for catalog data (ADR 0003). A Bun script refreshes the mirror by streaming the gzip
from `data.scryfall.io`, normalising one JSONL line at a time, and upserting through
`catalog_upsert_scryfall_rows()`. It runs outside Supabase because a 118k-row stream does not fit
an Edge Function's CPU and wall-clock limits (ADR 0014).

```bash
bun run sync:catalog                  # resolve today's bulk file and mirror it
bun run sync:catalog --scheduled      # same, recorded as a scheduled run
bun run sync:catalog --limit 500      # smoke run: stop after 500 lines, stay resumable
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` must be set (see `.env.example`). The job is
idempotent, so re-running it is always safe:

- A success resets the checkpoint and sets `last_success_at`; the next run verifies the whole
  file again.
- A failure or interrupt keeps the checkpoint, and the next run resumes after the last committed
  batch instead of starting over.
- A new bulk file (new `source_uri`) starts from line 1.
- A run that is still heartbeating makes a concurrent invocation exit without doing anything.

Progress and the last-run log are readable through the single-row `catalog_sync_status` view
(readable by authenticated Users) and the `catalog_sync_runs` table:

```sql
select * from public.catalog_sync_status;
select * from public.catalog_sync_runs order by started_at desc limit 10;
```

### Scheduling

Run the job once a day with whatever scheduler the host already has; no Supabase extension is
required, which keeps self-hosted and cloud targets equivalent (ADR 0013).

Self-hosted, as a cron entry (`crontab -e`), using the absolute path to `bun` and the project:

```cron
15 6 * * * cd /srv/mtg-lib && /home/mtg/.bun/bin/bun run sync:catalog --scheduled >> /var/log/mtg-lib-sync.log 2>&1
```

Self-hosted, as a systemd timer pair:

```ini
# /etc/systemd/system/mtg-lib-sync.service
[Unit]
Description=Mirror the Scryfall catalog

[Service]
Type=oneshot
WorkingDirectory=/srv/mtg-lib
EnvironmentFile=/srv/mtg-lib/.env
ExecStart=/home/mtg/.bun/bin/bun run sync:catalog --scheduled
```

```ini
# /etc/systemd/system/mtg-lib-sync.timer
[Unit]
Description=Daily Scryfall catalog sync

[Timer]
OnCalendar=*-*-* 06:15:00
Persistent=true

[Install]
WantedBy=timers.target
```

Enable it with `systemctl enable --now mtg-lib-sync.timer`; `Persistent=true` runs a missed sync
after downtime.

On Supabase Cloud, run the same command from any host that can reach the project (a small
container, the operator's machine, or an external scheduler) with the cloud `SUPABASE_URL` and
service-role key. Do not move the bulk sync into an Edge Function.

### Foreign printings

`default_cards` holds one printing per Card (English, or the printed language when a Card exists
in only one language). Foreign-language printings and printings released after the last sync are
fetched on demand by the `scryfall-printing` Edge Function:

```bash
bunx supabase@3 functions deploy scryfall-printing
```

The function requires a signed-in User's access token and answers `GET` or `POST`:

```bash
curl -s "$SUPABASE_URL/functions/v1/scryfall-printing" \
  -H "Authorization: Bearer $USER_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"set":"sos","collector_number":"113","lang":"ja"}'
```

It returns the stored Printing and Card, with `"cached": true` when the printing was already in
Postgres. The first request for a printing calls Scryfall; every later request is served from the
database. The shared client sends the required User-Agent and `Accept` headers, keeps requests to
2 per second, and backs off on 429 instead of retrying immediately. Card images are hotlinked from
Scryfall's CDN and never proxied or repackaged.

### Catalog search

The **Search** page loads a compact catalog index (Cards, card faces, and the set/rarity/release
summary of each Card's Printings) into IndexedDB. It asks the browser for persistent storage via
`navigator.storage.persist()` so the catalog survives browser restarts instead of being treated as
evictable best-effort data. The cache is keyed by the last successful catalog sync, so a new sync
replaces it; the signed-in User's active Card Copies and Locations are refreshed each session.
Filtering, sorting, facet counts, and pagination then run on the device in
`src/app/core/catalog/catalog-index.ts`. The database is only asked for the details of the visible
page through `search_catalog(filters jsonb)` with an `ids` list and `includeFacets: false`, so a
broad query never becomes a server-side aggregation over the whole mirror. No Scryfall search
endpoint is used. The `scope` filter keeps the two surfaces distinct:

- `catalog` searches every Card in the mirror. `owned` optionally limits it to Cards with (or
  without) an active Card Copy owned by the signed-in User.
- `collection` only returns Cards with an active Card Copy owned by the signed-in User.

Collection filters (`locations`, `finishes`, `conditions`, `languages`, `proxy`, `archived`) apply
to the caller's own Card Copies. A Location filter includes the whole child subtree. Catalog
filters cover full-text name/oracle text, type line, color identity, mana value, set, rarity,
Commander legality, keywords, and power/toughness ranges (with text matching for values such as
`*`).
Sorting supports name, mana value, color, rarity, and release date, and pagination is capped at
100 results per page.

### Collection management

Each physical card is its own **Card Copy**. Add copies from a catalog result with **Add copy**:
choose the Printing, Finish, Condition, language, Location, quantity, and optional purchase
price/currency. A genuine copy defaults to nonfoil (when the Printing offers it), NM, and the
Printing language; the database also fills those defaults and rejects a Finish the Printing does
not offer. Proxies store no Finish or Condition. The Owner is always the signed-in User, matching
the RLS policy that lets a User create only their own Card Copies.

The **Collection** page lists the signed-in User's active Card Copies through
`list_collection_copies(filters jsonb)`, with text, Location subtree, Finish, Condition, language,
Proxy, and archive filters. The RPC accepts `page` and `pageSize` (default 500, clamped to
1..1000) and returns the requested slice plus the full matching total; page 1 at the default size
matches the old unpaged result, and an invalid or missing page falls back to page 1. The grouped
list view loads one generous page and warns when more Copies match; the table view pages
server-side at the Search page's size (25 rows) with the shared pagination control, and its count
reports the full matching total. Results can be grouped by Card, Printing, or Location in the UI. The
copy detail page reads `card_copy_detail(id)` and shows the Printing, attributes, Owner,
Custodian, Location, purchase data, and Movement history newest first. Only the Owner sees the edit
action; changing a Location records a Movement in the same transaction, and every new copy gets an
initial Movement from the existing trigger.

Archiving is the only removal path for a Card Copy: there is no hard-delete UI and no cascade
delete. Only the Owner can archive, a copy on loan must be returned first, and archiving unassigns
any Deck Slots it filled. Archived copies disappear from active counts and the default Collection
list but keep their records and Movement history; switch the Collection's **Archive** filter to
**Archived Card Copies** to find them, then **Restore Card Copy** on the detail page.

### Collection import

The **Import** page seeds a Collection from a ManaBox CSV, a generic header-mapped CSV, or a
plaintext list. Parsing and normalisation run in the browser:

- ManaBox exports are detected by their headers and map Name, Set code, Set name, Collector
  number, Scryfall ID, Foil, Condition, Language, Quantity, Purchase price/currency, and Binder
  Name/Type.
- Any other delimited file is shown with a header-mapping editor. Missing or wrong mappings can
  be corrected before review.
- Plaintext lists understand quantity prefixes (`4`, `4x`), `(SET) 123`, `[SET] 123`,
  `[SET:123]`, and `| SET | 123` suffixes, `*F*`, `*E*`, `[Foil]`, and condition markers.
- Finish, Condition, language, and Proxy values are normalised to the enum values stored on a
  Card Copy. A purchase price without a currency is dropped with a warning because the schema
  stores the pair together.

Rows are expanded so each physical Card Copy is its own row. The file is fingerprinted with
SHA-256 and staged as an **Import Batch** (`import_batches`/`import_rows`, ADR 0010). The same
User re-uploading the same file resumes that batch instead of creating another one. The database
resolves every row in this order:

1. Scryfall ID.
2. Set + collector number, preferring the requested language and then English.
3. Name + set, choosing the newest Printing in the set.
4. Name only, choosing the newest Printing.

The review screen shows the resolved Card and Printing, the normalised Finish/Condition/language,
existing Collection matches, and every unresolved row. Unresolved rows keep editable name, set,
and collector fields; **Resolve** re-runs the lookup and stores the corrected resolution, so the
batch can be retried later from **Recent imports**.

Applying a batch creates Card Copies and never updates existing ones. Rows already imported are
skipped, which makes retries and re-uploads safe. When ManaBox Binder Name values are present and
**Recreate binders and folders** is on, the binder/folder chain is recreated as Locations under
the chosen parent, reusing same-named children so a retry does not multiply Locations. Rows
without a binder use the fallback Location selected as **Import into**. Matching copies from
other batches are reported and skipped by default; the review can turn that off, while copies
created by the same batch never count as matches. The apply summary reports created copies,
already imported rows, skipped matches, unresolved rows, errors, and created Locations.

`supabase/tests/database/collection_import.test.sql` covers the resolution order, staging and
re-staging, binder recreation, Proxy and purchase-data storage, retrying without duplicates,
manual remapping, the 1,000-row summary, and the Location guard rails.

### Location management

The **Locations** page reads the whole tree through `list_locations()`, which returns each
Location's optional type, direct child count, and direct/subtree Card Copy roll-ups. A Location
can be created at the top level or inside any non-Deck Location. Decks are leaf Locations: a Deck
row, or a Location typed as `deck`, cannot contain child Locations.

The Location page reads `location_detail(id)` for breadcrumbs, direct contents, child and
descendant Locations, and subtree totals. **Edit** renames, reclassifies, or reparents the
Location; reparenting moves the whole subtree while contained Card Copies keep their own
Location. **Move contents** offers two operations: move the Location's direct Card Copies and
child Locations (their contents travel with them), or flatten every Card Copy in the whole
subtree into a destination. Selected Card Copies in the contents table can be bulk moved, too.
Every Card Copy move goes through the existing Movement trigger, so each affected copy gets
exactly one Movement.

Deletion is guided and non-destructive. An empty Location can be deleted directly. A non-empty
Location requires a destination first: `delete_location(id, destination)` moves its direct Card
Copies and child Locations there, then removes the now-empty Location. The database triggers still
block any direct delete of a non-empty Location or a Deck, and there is no cascade delete.
`supabase/tests/database/location_tree.test.sql` covers the tree roll-ups, breadcrumbs, subtree
moves, bulk moves, guided deletion, the Deck leaf rule, and the one-Movement-per-copy rule.

### Deck planning and Commander validation

A **Deck** is created together with its leaf Location, so it appears in both **Decks** and the
Location tree. The **Decks** page lists active Decks with their planned card count, commanders,
and warning count; archived Decks are hidden until **Show archived** is on. Renaming, changing the
Format, and editing notes go through the Deck page.

Cards are added to a Deck as planned **Deck Slots**. A Slot references a **Card**, not a Printing,
so two Slots of the same Card are the same singleton even when the physical copies use different
Printings. Adding a Card more than once is allowed: the duplicate produces a warning instead of
blocking the save. Commanders are designated separately; designating one also ensures it has a
planned Slot, and a Deck can have at most two commanders.

The New Deck dialog also accepts a pasted decklist. After the review, creating the Deck adds one
planned Slot per resolved Card with the pasted quantities summed. Short or unowned Cards never
block creation; they raise a **Create anyway** confirmation that explains the shortfall. Ambiguous,
unresolved, and unreadable lines are skipped and stored on the Deck, and the Deck page lists them
with the original line, reason, and candidate Cards so they can be fixed and added later.
Duplicate Deck names and unsupported Formats are field errors, and creation failures use the
shared inline error.

Validation is warning-only and runs in `deck_validation(id)` every time a Deck detail loads:

- exactly 100 cards including commanders;
- singleton by Card, with basic lands and Cards whose oracle text explicitly allows any number
  exempt;
- commanders determine the Deck's color identity as a union, and Slots outside it warn;
- two commanders must be a legal Partner / Partner with or Choose a Background plus Background
  pairing;
- Cards marked `banned` in the Commander legalities warn;
- a Card planned in another active Deck produces a visible **Also in** warning on the Slot and in
  the validation panel.

Copy assignment is a later flow. Until then every Slot is planned, but the schema and archive path
already understand assigned Slots. **Archive** keeps the Deck and its records, requires a
destination Location once a Slot is assigned, moves those Card Copies with a Movement, and leaves
the Slots planned. **Restore** returns the Deck to active use.
`supabase/tests/database/deck_planning.test.sql` covers CRUD, legal and illegal Commander Decks,
Partner and Background identities, singleton exemptions, the banned list, planned overlap, archive
and restore, and commander designations.

### Loans and returns between Users

A **Loan** records a handover of one or more **Card Copies** from their Owner to another User
without changing ownership. The **Loans** page lists Loans through `list_loans(filters jsonb)` by
state, the signed-in User's role (lent or borrowed), and text, and each Loan links to a detail page.
**New Loan** chooses a borrower, one or more active Card Copies that are currently with their Owner,
a destination Location, and an optional note. `create_loan(borrower, copies, destination, note)`
then creates the Loan, moves Custody to the borrower, moves the Card Copies to that Location, and
records one linked loan Movement per copy.

Either party can record a return from the Loan detail page. `return_loan_items(loan, copies,
destination)` accepts any outstanding subset, restores the Owner as Custodian, moves the copies to
the chosen Location, and records a return Movement for each. Partial returns leave the Loan active;
the Loan closes once every item is back. A borrowed copy cannot be lent onward, and a copy on Loan
cannot be moved or archived by its Owner until it is returned. `loan_detail(id)` includes the
parties, Card Copies, current Locations, and linked Movements.
`supabase/tests/database/loans_and_returns.test.sql` covers lending, partial and full returns,
either-party returns, onward-lending and archive guards, Movement links, and the Loan filters.

### QR Labels and scan resolution

The Location page's **QR Label** action and the Locations page's **Labels** action generate
printable labels for any Location or Deck. Each label combines a QR code with the Location name and
a short uppercase fragment of its id, so a printed label can be matched back to the app by eye.

The QR payload is an absolute link built from the current runtime `publicBaseUrl`:

```
{PUBLIC_BASE_URL}/l/{location-id}
```

It contains only the opaque Location id. Labels never include Card, Printing, Owner, Custodian, or
other User data. Because the link is built at export time, regenerating labels after changing the
base URL produces new links; labels that are already printed keep the URL they encoded (ADR 0006).

Choose **Compact (50 × 30 mm)**, **Standard (70 × 40 mm)**, or **Large (100 × 50 mm)** and download
either SVG or PDF. A single label is exported at exactly that physical size. Selecting several
Locations produces an A4 or US Letter batch: the SVG is one long sheet and the PDF paginates into
A4 pages with the same label grid. QR modules and text are vector output, not a screenshot, so the
chosen size prints sharply.

Scanning `/l/{id}` requires authentication. The auth guard sends signed-out scans to sign-in with
the `/l/{id}` URL preserved, and successful sign-in returns to it. The route then opens the
Location page, where the live contents are shown. There is no in-app scanner in v1; the phone's
camera opens the URL.

`src/app/core/labels/label.spec.ts` covers link construction, base-URL changes, and short ids.
`src/app/core/labels/label-export.spec.ts` covers exact single-label page sizes, batch pagination,
name escaping, and the fact that the URL is encoded in the QR rather than printed as text.

### Sync tests

```bash
bun run test:sync        # rate limit, normalizer, JSONL resume, idempotent sync, fetch handler
```

`supabase/tests/database/catalog_sync.test.sql` proves the upsert is idempotent and that only the
service role can write the catalog.

## Feature screenshots

The website's home page and `/features/` page show committed screenshots of the running app. They
are reproducible from a seeded disposable instance:

```bash
bunx playwright install chromium        # once per machine
bunx supabase@3 start                  # a disposable local stack
bunx supabase@3 db reset               # optional: prove the seed from an empty database
bun run screenshots
```

The command fails loudly if Supabase, Playwright, the seed, the app build, an image, or the demo
sign-in is unavailable. It:

1. seeds deterministic demo data with `bun run seed:demo` (fixed UUIDs, fictional `.invalid`
   accounts, and the curated Scryfall fixture in `scripts/fixtures/demo-catalog.jsonl`);
2. builds the Angular app and serves it with a demo `config.json` from a small Bun server;
3. signs in as the demo Administrator and captures one PNG per page in
   `scripts/lib/screenshot-specs.ts`;
4. writes stable file names to `website/public/screenshots/`.

The capture uses a fixed viewport, the dark theme, reduced motion, frozen theme storage, and a
fixed `last_sign_in_at` for the demo Administrator. Repeating it produces the same images apart
from occasional one-pixel antialiasing. Commit the regenerated PNGs with the website change.

Optional flags: `--skip-seed` reuses existing demo data, `--skip-build` reuses
`dist/mtg-lib/browser/`, and `--app-url <url>` captures an already-running instance (it skips the
build and preview server but still seeds unless `--skip-seed` is passed). `--out <dir>` writes
elsewhere.

The deployment diagram at `website/public/screenshots/deployment-targets.svg` is hand-authored
documentation rather than an app screenshot. `bun test scripts` checks that every manifest entry
has alt text, a screenshot, and a documentation link, that every app screenshot has a capture
specification, and that the committed captures are valid PNGs.

## Checks

```bash
bun run lint
bun run typecheck
bun run test:ci
bun run build
bun run website:build
```

Production output is written to `dist/mtg-lib/browser/`. Serve it with any static file server
that falls back to `index.html` for unknown paths; the production container in
`docs/deployment.md` does this and injects `config.json` at startup.

## Documentation website

The project website publishes the user-facing guides in `docs/` and `GLOSSARY.md`. `bun run
docs:sync` regenerates the Starlight content from those files, and both `bun run website:dev` and
`bun run website:build` run it first. Keep the source in `docs/` and `GLOSSARY.md`; do not edit the
generated files under `website/src/content/docs/`. `docs/agents/` is agent-facing and is not
published, and the ADRs in `docs/adr/` stay in the repository rather than on the website.

The sync derives each page title from its H1, rewrites relative `.md` links to site routes, and
validates cross-document links and anchors. A broken link fails the website build.

## Project layout

```
src/app/
  core/                 runtime config, Supabase client, auth guards
  features/             routed pages
  shared/layout/        app shell and navigation
  shared/ui/            empty, loading, error, and page-header primitives
libs/ui/                spartan.ng helm components (generated, vendored)
public/                 runtime config example and static assets
scripts/                runtime config, docs-site sync, and the catalog sync job
supabase/               local Supabase config, migrations, Edge Functions, and tests
website/                Astro Starlight project website
```
