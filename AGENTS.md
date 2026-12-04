# mtg-lib

A self-hosted library for Magic: The Gathering. Keep track of your inventory and build decks.

## Package manager

Use Bun 1.3 for every project task: `bun install`, `bun run <script>`, and `bunx <command>`.
Never use npm, and never commit a `package-lock.json`. `bun.lock` is the lockfile.

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues in `JonasGeschonke/mtg-lib`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles map 1:1 to their default label strings. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` plus `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Error presentation

Use the shared `InlineError`, `ErrorState`, and `FieldError` primitives for every failure. See
`docs/error-presentation.md`.
