# Development

## Prerequisites

- Node 24 and npm 12
- Docker, for the local Supabase stack
- Supabase CLI 3 (`npx supabase@3 --version`), or a globally installed `supabase`

## First run

```bash
npm install
cp .env.example .env
```

Fill `.env` with values from the local Supabase stack:

```bash
npx supabase@3 start
npx supabase@3 status -o env
```

Use the printed `API_URL` and `ANON_KEY`:

```dotenv
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_ANON_KEY=<anon key from `supabase status`>
PUBLIC_BASE_URL=http://localhost:4200
```

Generate the runtime configuration and start the app:

```bash
npm run config:local
npm start
```

The app is at <http://localhost:4200>. Supabase Studio is at <http://localhost:54323>.

Local auth mirrors production: public sign-up is disabled, email confirmation is off, and no
SMTP server is required. Create test Users in Studio under **Authentication → Users** until the
first-Administrator bootstrap command lands.

Stop the stack with:

```bash
npx supabase@3 stop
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

`public/config.json` is gitignored. `npm run config:ensure` copies `public/config.example.json`
when it is missing so clean checkouts and CI can build. `npm run config:local` writes it from
`.env`.

To retarget an existing build, replace `config.json` beside `index.html` in
`dist/mtg-lib/browser/` and reload. No rebuild is needed, so the same artifact can point at the
self-hosted stack or Supabase Cloud (ADR 0013).

See `.env.example` for the variable names. Never commit real instance values or secret keys.

## Checks

```bash
npm run lint
npm run typecheck
npm run test:ci
npm run build
```

Production output is written to `dist/mtg-lib/browser/`. Serve it with any static file server
that falls back to `index.html` for unknown paths.

## Project layout

```
src/app/
  core/                 runtime config, Supabase client, auth guards
  features/             routed pages
  shared/layout/        app shell and navigation
  shared/ui/            empty, loading, error, and page-header primitives
libs/ui/                spartan.ng helm components (generated, vendored)
public/                 runtime config example and static assets
scripts/                config generation
supabase/               local Supabase CLI configuration
```
