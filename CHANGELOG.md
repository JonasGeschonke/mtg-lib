# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-10

First release of the self-hosted v1 library and deck builder.

### Added

- Copy-level collection inventory with Owners, Custodians, Locations, finishes, conditions,
  languages, proxies, archiving, and Movement history.
- Scryfall catalog mirror with local faceted search, on-demand foreign printings, and an
  Administrator-visible sync status.
- Location tree with moves, guided deletion, and printable QR Labels.
- Commander deck builder with planned and assigned Deck Slots, conflict warnings, and decklist
  review against the collection.
- Idempotent import pipeline for ManaBox CSV, header-mapped CSV, and plaintext lists.
- Loans and returns between Users, restricted to a Card Copy's Owner.
- Email/password accounts, disabled public signup, first-Administrator bootstrap, and
  Administrator-managed accounts without an SMTP dependency.
- One runtime-configured build for self-hosted Supabase and Supabase Cloud.
- Docker Compose stack for home servers and TrueNAS, plus setup, backup, restore, upgrade, and
  smoke-test documentation.

[1.0.0]: https://github.com/JonasGeschonke/mtg-lib/releases/tag/v1.0.0
