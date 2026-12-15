# Getting started

MTG Library is a self-hosted inventory and deck-building app for Magic: The Gathering. It keeps
track of individual Card Copies, the Locations they live in, and the Decks you build from what you
own.

To go from a fresh checkout to a running, signed-in instance with copy-paste commands, start with
the [fast setup guide](fast-setup.md). The rest of this page covers requirements, the development
workflow, and how the deployment targets differ.

## Requirements

- Bun 1.3
- Docker and Docker Compose for the reference self-hosted Supabase stack
- A reserved LAN address and a stable local DNS name, as described in
  [Deployment](deployment.md#lan-hostname-and-dhcp)

## Quick start for development

```bash
bun install
cp .env.example .env
bunx supabase@3 start
bun run config:local
bun start
```

The app runs at <http://localhost:4200>. See [Development](development.md) for runtime
configuration, database tests, catalog sync, and the rest of the local workflow.

## Choose how to run it

The same app image runs against either Supabase target:

- [Deployment overview](deployment.md) covers the container image and LAN hostname.
- [Self-hosted deployment](self-hosted.md) is the default and reference target.
- [Bundled stack on TrueNAS](truenas.md) runs the app and a small Supabase stack together.
- [Supabase Cloud deployment](cloud.md) uses managed Postgres, Auth, and Edge Functions.

## Next steps

- Read [Accounts and authentication](auth.md) before creating the first Administrator.
- Review [Future work](future-work.md) for what v1 deliberately leaves out.
