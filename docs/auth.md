# Accounts and authentication

mtg-lib uses email/password accounts with no SMTP dependency (ADR 0008). Public sign-up is off,
email confirmation is off, and the app never sends mail or offers self-service password reset.
An **Administrator** creates every account and sets passwords directly.

Both Supabase targets behave the same: the self-hosted stack is the reference, and Supabase Cloud
uses the same migrations, Edge Functions, and CLI commands (ADR 0013). Only the settings screen
differs.

## Auth settings per target

The local CLI stack reads `supabase/config.jsonc`, which already sets:

- `auth.enable_signup: false`
- `auth.email.enable_confirmations: false`
- no `auth.email.smtp` block

### Self-hosted

Keep the defaults in `supabase/config.jsonc`. For a Docker deployment, apply the same values in
the stack's `.env` (the values Docker passes to GoTrue):

```dotenv
DISABLE_SIGNUP=true
ENABLE_EMAIL_AUTOCONFIRM=true
# Leave every SMTP_* value unset.
```

Also leave `auth.email.enable_confirmations` off in `config.jsonc`. Restart the auth container
after changing these values. Existing Users can still sign in; only new public sign-ups are
blocked.

### Supabase Cloud

In the project dashboard:

1. **Authentication → Sign In / Providers → Email**: turn off **Allow new users to sign up** and
   turn off **Confirm email**.
2. **Authentication → Emails**: do not configure custom SMTP. Password-recovery and invite mails
   then cannot be delivered, and the app has no link that requests them.
3. Keep email/password enabled; it is the only provider the app uses.

Set the same settings again if the project is recreated. The parity smoke test that exercises the
Cloud path is documented in [Deployment](deployment.md#smoke-test).

## Bootstrap the first Administrator

The first Administrator cannot be created from the UI because sign-up is disabled. Run the
bootstrap command from a trusted host with the service-role key. It works identically on both
targets.

```bash
# self-hosted: copy API_URL and SERVICE_ROLE_KEY from this output
bunx supabase@3 status -o env

export SUPABASE_URL=http://127.0.0.1:54321
export SUPABASE_SERVICE_ROLE_KEY=<service-role key>

BOOTSTRAP_ADMIN_EMAIL=admin@example.com \
BOOTSTRAP_ADMIN_PASSWORD='a long password' \
bun run bootstrap:admin
```

On Supabase Cloud, take **Project URL** and the **service_role** secret from **Project Settings →
API** instead. The command performs the same steps:

1. Refuse to run if an Administrator already exists.
2. Create a confirmed Auth User (no email is sent).
3. Promote that User's `profiles` row to `administrator`.

The password must be at least 8 characters. Re-running the command is safe: an existing Auth User
with that email is reused and its password reset. If the account already exists and you only want
to promote it, omit the password; the stored password is left unchanged:

```bash
BOOTSTRAP_ADMIN_EMAIL=existing@example.com \
bun run bootstrap:admin
```

A password is required when the account does not exist yet. If the only Administrator is locked
out, supply a new password and add `--force`:

```bash
BOOTSTRAP_ADMIN_EMAIL=admin@example.com \
BOOTSTRAP_ADMIN_PASSWORD='new long password' \
bun run bootstrap:admin --force
```

`--force` still requires the service-role key. It does not disable the Administrator check for
routine use.

**Never** put `SUPABASE_SERVICE_ROLE_KEY` in `config.json`, the Angular build, or any `VITE_*`,
`NG_*`, or other browser-visible variable. The browser only gets the anon key.

## Deploy the account-management function

Account administration runs in the `admin-users` Edge Function so the service-role key stays on
the server:

```bash
bunx supabase@3 functions deploy admin-users
```

Edge Functions receive `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the platform. The
function validates the caller's access token and checks that their profile role is
`administrator` before doing anything. It returns `401` without a valid token and `403` for a
signed-in member.

## Manage accounts

Sign in as an Administrator and open **Users** in the navigation (or `/admin/users`). The page
can:

- list Users with role, status, and last sign-in;
- **create** a User with an email, optional display name, and initial password, confirmed
  immediately;
- **reset** a User's password directly;
- **disable** or **enable** a User.

Share new and reset passwords with the User out of band. Disabling sets a long GoTrue ban, so the
User cannot sign in or refresh a session; an already-issued access token expires normally within
the JWT lifetime (one hour by default). No account can be disabled by itself, which prevents an
Administrator from locking themselves out from the page.

There is no invitation, confirmation, recovery, or notification email at any step.

## Recovery checklist

| Situation                            | What to do                                            |
| ------------------------------------ | ----------------------------------------------------- |
| No Administrator yet                 | Run `bun run bootstrap:admin`                         |
| Existing account must become Admin   | Run `bun run bootstrap:admin` without a password      |
| Administrator forgot their password  | Another Administrator resets it under **Users**       |
| The only Administrator is locked out | `bun run bootstrap:admin --force` with a new password |
| A User forgot their password         | An Administrator resets it under **Users**            |
| A User needs access removed          | An Administrator disables the account                 |

The command needs the service-role key for every recovery path. Keep that key on the host, never
in the app.
