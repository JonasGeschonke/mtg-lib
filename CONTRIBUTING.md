# Contributing

Thanks for taking a look. This is a small self-hosted project, so keep changes focused and explain
the user-visible reason in the pull request.

## Before you start

- Read `AGENTS.md`, `GLOSSARY.md`, and any `docs/adr/` entry that touches the area.
- Use the domain terms from `GLOSSARY.md` in code, UI text, tests, and commits.
- Discuss larger changes in an issue first. Issues live in this repository.

## Set up

Bun 1.3 is the package manager. Do not use npm, and do not commit a `package-lock.json`.

```bash
bun install
cp .env.example .env        # fill in the local Supabase URL and anon key
bunx supabase@3 start
bun run config:local
bun start
```

See `docs/development.md` for the full local setup and project layout.

## Checks

Run the same checks as CI before opening a pull request:

```bash
bun run format:check
bun run lint
bun run typecheck
bun run test:ci
bun run build
bun run website:build
```

If you change `supabase/migrations/` or SQL tests, also run:

```bash
bunx supabase@3 db reset
bunx supabase@3 test db supabase/tests/database
```

## Pull requests

- Keep the diff to one concern and include tests for behaviour changes.
- Add a database migration instead of editing an applied migration.
- Use the shared `InlineError`, `ErrorState`, and `FieldError` primitives for failures
  (`docs/error-presentation.md`).
- Do not commit `.env` files, Supabase keys, database passwords, generated `config.json`, or
  `deploy/truenas/truenas-app.yaml`.
- Update `docs/` when behaviour, configuration, or deployment steps change.
- Pull requests are squashed or merged only after CI passes.

## Commit messages

Use a short imperative summary, optionally prefixed with `feat:`, `fix:`, `docs:`, or `chore:`.
Explain the reason in the body when it is not obvious.
