<h1 align="center">MTG-Lib</h1>

<p align="center">
  <strong>A self-hosted library for Magic: The Gathering.</strong><br />
  Track every Card Copy, know where it is, and build decks from what you own.
</p>

<p align="center">
  <a href="https://github.com/JonasGeschonke/mtg-lib/actions/workflows/ci.yml"><img src="https://github.com/JonasGeschonke/mtg-lib/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/JonasGeschonke/mtg-lib/releases"><img src="https://img.shields.io/badge/status-v1.0.0-brightgreen" alt="v1.0.0" /></a>
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" />
  <img src="https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white" alt="Angular 22" />
  <img src="https://img.shields.io/badge/Supabase-self--hosted%20%7C%20Cloud-3FCF8E?logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Bun-1.3-000000?logo=bun&logoColor=white" alt="Bun 1.3" />
</p>

> [!NOTE]
> **v1.0.0 is released.** The app is LAN-only by design for a small trusted group. See
> [`docs/future-work.md`](docs/future-work.md) for what is deliberately out of scope.

The project website lives at <https://jonasgeschonke.github.io/mtg-lib/>. It is built from
[`website/`](website/) with Astro Starlight and deployed to GitHub Pages on every merge to `master`.

> [!TIP]
> **New here?** The [fast setup guide](https://jonasgeschonke.github.io/mtg-lib/fast-setup/) takes a
> fresh checkout to a signed-in instance with copy-paste commands. It is the shortest reliable path
> if you want to run the app rather than change it.

## Features

|                               |                                                                                                                                                                      |
| :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 📚 **Collection**             | Copy-level inventory with finish, condition, language, Location, Owner, Custodian, proxies, and full Movement history.                                               |
| 🗂️ **Catalog**                | A local Scryfall mirror for fast name, type-line, colour-identity, mana-value, set, rarity, keyword, and power/toughness search. Images hotlink from Scryfall's CDN. |
| 🏗️ **Locations**              | A nested Location tree with guided deletion, moves, and printable QR Labels.                                                                                         |
| 🃏 **Decks**                  | Commander deck building with planned and assigned slots, conflict warnings, and decklist review against your collection.                                             |
| 📥 **Import**                 | ManaBox CSV, header-mapped CSV, and plaintext decklists, with idempotent re-imports.                                                                                 |
| 🤝 **Loans**                  | Lend Card Copies to other Users, record returns, and keep the audit trail.                                                                                           |
| 🔐 **Accounts**               | Email and password sign-in, no SMTP dependency, and first-Administrator bootstrap.                                                                                   |
| 🚀 **One image, two targets** | The same build runs against self-hosted Supabase or Supabase Cloud.                                                                                                  |

## Stack

- Angular 22
- spartan.ng
- Tailwind CSS 4
- Supabase
- Bun 1.3
- Astro Starlight for the project website

> **Use Bun, not npm.** Run `bun install`, `bun run <script>`, and `bunx <command>` for every
> project task. Do not add or commit a `package-lock.json`.

## Quick start

This is the developer path; see the
[fast setup guide](https://jonasgeschonke.github.io/mtg-lib/fast-setup/) for the full operator path
with the reference Compose stack.

```bash
bun install
cp .env.example .env        # fill in Supabase URL and anon key
bunx supabase@3 start
bun run config:local
bun start
```

Then open <http://localhost:4200>. The UI reads its Supabase URL and anon key from `config.json` at
runtime, so one production build can point at either Supabase target. See
[`docs/development.md`](docs/development.md) and [`docs/deployment.md`](docs/deployment.md).

## Checks

```bash
bun run format:check
bun run lint
bun run typecheck
bun run test:ci
bun run build
```

CI runs these on every pull request. Database migrations and RLS tests run in a separate Supabase
job, and the optional smoke test is documented in [`docs/deployment.md`](docs/deployment.md).

## Website

The docs site in [`website/`](website/) is an Astro Starlight app managed by the root Bun
workspace. Preview it with `bun run website:dev`, build it with `bun run website:build`, and
preview the static output with `bun run website:preview`.

The guides on the site are generated at build time from [`docs/`](docs/) and
[`GLOSSARY.md`](GLOSSARY.md) by `bun run docs:sync`. Those files stay the single source of truth:
edit them in place rather than adding Markdown under `website/src/content/docs/`. The sync also
checks cross-document links (including anchors), so a broken link fails the website build. ADRs
remain in [`docs/adr/`](docs/adr/) but are not published on the site.

The deploy workflow sets `SITE_URL` and `SITE_BASE` from GitHub Pages, so a custom domain only
needs to be configured in the repository's Pages settings. To build for a different origin
locally, override those environment variables (for example `SITE_BASE=/`).

The feature screenshots are generated from a disposable local instance and committed, so building
the site needs neither a running app nor Supabase. Maintainers regenerate them with
`bun run screenshots`; see
[Feature screenshots](docs/development.md#feature-screenshots) for the workflow.

## Deploy

| Target                         | Guide                                        |
| :----------------------------- | :------------------------------------------- |
| Self-hosted Supabase (default) | [`docs/self-hosted.md`](docs/self-hosted.md) |
| Supabase Cloud                 | [`docs/cloud.md`](docs/cloud.md)             |
| TrueNAS and home servers       | [`docs/truenas.md`](docs/truenas.md)         |
| Container image and LAN setup  | [`docs/deployment.md`](docs/deployment.md)   |

## Documentation

| Guide                                                      | Covers                                                               |
| :--------------------------------------------------------- | :------------------------------------------------------------------- |
| [`docs/fast-setup.md`](docs/fast-setup.md)                 | Fastest path from a fresh checkout to a signed-in instance           |
| [`docs/getting-started.md`](docs/getting-started.md)       | Requirements, quick start, and choosing a deployment                 |
| [`docs/development.md`](docs/development.md)               | Local setup, runtime configuration, and project layout               |
| [`docs/auth.md`](docs/auth.md)                             | Email/password accounts, first-Administrator bootstrap, and recovery |
| [`docs/error-presentation.md`](docs/error-presentation.md) | Inline, dialog, and field error conventions                          |
| [`GLOSSARY.md`](GLOSSARY.md)                               | Canonical domain language                                            |
| [`docs/adr/`](docs/adr/)                                   | Architecture decisions                                               |
| [`docs/future-work.md`](docs/future-work.md)               | Deliberately out of scope for v1                                     |

## Requirements

- Bun 1.3
- Docker and Docker Compose for the container and the reference self-hosted Supabase stack
- A reserved LAN address and local DNS name; see [`docs/deployment.md`](docs/deployment.md)

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for setup, checks, and pull-request expectations.

## Security

Do not open a public issue for a security problem. See [`SECURITY.md`](SECURITY.md) for the private
reporting process. The supported deployment is a trusted LAN; do not expose the stack to the
internet without reading [`docs/future-work.md`](docs/future-work.md) first.

---

<p align="center">
  <sub>MIT licensed · <a href="CHANGELOG.md">Changelog</a> · <a href="LICENSE">License</a> · <a href="SECURITY.md">Security</a> · <a href="CONTRIBUTING.md">Contributing</a></sub>
</p>
