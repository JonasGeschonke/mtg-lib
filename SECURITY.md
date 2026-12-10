# Security policy

## Supported versions

Security fixes are applied to the latest v1 release. Older releases are not maintained; upgrade to
the latest tagged version.

## Reporting a vulnerability

**Do not open a public issue with vulnerability details.** Contact the maintainer privately through
GitHub, for example by using the contact options on
[@JonasGeschonke](https://github.com/JonasGeschonke)'s profile. If you cannot find a private
channel, open a minimal issue asking for one, without disclosing the vulnerability or its impact.

Include the affected version or commit, reproduction steps, and the impact you expect. You should
receive an acknowledgement within seven days. Please allow time for a fix and a release before
disclosing the issue publicly.

## Scope

In scope:

- Authentication or authorization bypass, including Row Level Security (RLS) gaps.
- Exposure of a service-role key, JWT secret, Postgres password, or another server secret to the
  browser or a public response.
- Cross-site scripting, request forgery, or injection in the Angular app, Edge Functions, or SQL.
- Path traversal or cache-poisoning in the runtime configuration and nginx container.

Out of scope:

- Findings that require an already-compromised host, database, or Administrator account.
- The trusted-LAN deployment model itself. v1 is intentionally LAN-only and has no public-hosting
  hardening (`docs/future-work.md`).
- Denial of service against your own instance, or reports produced only by automated scanners
  without a demonstrated impact.

## Deployment hygiene

- Keep `.env` files, `deploy/truenas/.env`, and `deploy/truenas/truenas-app.yaml` out of version
  control. They contain real secrets and are gitignored.
- Never ship `SUPABASE_SERVICE_ROLE_KEY` in the Angular build or the runtime `config.json`; only the
  anon/publishable key belongs there.
- Keep the Supabase images on versions tested together, and back up Postgres before upgrades.
- Do not forward the app or Supabase ports from the internet. Public hosting needs a reverse proxy,
  TLS, rate limiting, and hardening that v1 does not provide.
