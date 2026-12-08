# mtg-lib

A self-hosted library for Magic: The Gathering. Keep track of your physical **Card Copies** and
build **Decks** from them. The app runs on your LAN, with Supabase as the data layer.

## Stack

- Angular 22, zoneless and standalone
- [spartan.ng](https://www.spartan.ng) 1.10 brain/helm components with the stone palette
- Tailwind CSS 4
- Supabase (self-hosted by default, Cloud supported from the same build)
- Bun 1.3 for dependency management and scripts

> **Use Bun, not npm.** Run `bun install`, `bun run <script>`, and `bunx <command>` for every
> project task. Do not add or commit a `package-lock.json`.

## Quick start

```bash
bun install
cp .env.example .env        # fill in Supabase URL and anon key
bunx supabase@3 start
bun run config:local
bun start
```

The UI reads its Supabase URL and anon key from `config.json` at runtime, so one production
build can point at either Supabase target. See `docs/development.md` and `docs/deployment.md`.

## Checks

```bash
bun run lint
bun run typecheck
bun run test:ci
bun run build
```

CI runs these on every pull request.

## Documentation

- `docs/deployment.md` — container image, LAN hostname/base URL, runtime config, and smoke test
- `docs/truenas.md` — bundled app + self-hosted Supabase Compose stack for TrueNAS and home servers
- `docs/self-hosted.md` — install, bootstrap, backup, restore, and upgrade on self-hosted Supabase
- `docs/cloud.md` — Supabase Cloud project, auth settings, functions, sync, backup, and upgrade
- `docs/development.md` — local setup, runtime configuration, project layout
- `docs/auth.md` — email/password accounts, first-Administrator bootstrap, and account recovery
- `docs/error-presentation.md` — inline, dialog, and field error conventions
- `docs/adr/` — architecture decisions
- `GLOSSARY.md` — canonical domain language
- `docs/future-work.md` — deliberately out of scope for v1
