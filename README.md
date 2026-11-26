# mtg-lib

A self-hosted library for Magic: The Gathering. Keep track of your physical **Card Copies** and
build **Decks** from them. The app runs on your LAN, with Supabase as the data layer.

## Stack

- Angular 22, zoneless and standalone
- [spartan.ng](https://www.spartan.ng) 1.10 brain/helm components with the stone palette
- Tailwind CSS 4
- Supabase (self-hosted by default, Cloud supported from the same build)

## Quick start

```bash
npm install
cp .env.example .env        # fill in Supabase URL and anon key
npx supabase@3 start
npm run config:local
npm start
```

The UI reads its Supabase URL and anon key from `config.json` at runtime, so one production
build can point at either Supabase target. See `docs/development.md`.

## Checks

```bash
npm run lint
npm run typecheck
npm run test:ci
npm run build
```

CI runs these on every pull request.

## Documentation

- `docs/development.md` — local setup, runtime configuration, project layout
- `docs/adr/` — architecture decisions
- `GLOSSARY.md` — canonical domain language
- `docs/future-work.md` — deliberately out of scope for v1
