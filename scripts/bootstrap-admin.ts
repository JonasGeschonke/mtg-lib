#!/usr/bin/env bun
// Creates the first Administrator without SMTP or the browser.
//
//   BOOTSTRAP_ADMIN_EMAIL=admin@example.com \
//   BOOTSTRAP_ADMIN_PASSWORD='a long password' \
//   bun run bootstrap:admin
//
//   bun run bootstrap:admin --email admin@example.com --display-name "Ada"
//
// Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example). The command is safe
// to retry and refuses to run once an Administrator exists. Works the same against the
// self-hosted stack and Supabase Cloud (ADR 0013); see docs/auth.md.

import { errorMessage } from '../supabase/functions/_shared/http.ts';
import { bootstrapAdministrator, BootstrapError } from './lib/bootstrap-admin.ts';

const USAGE = `Usage: bun run bootstrap:admin [options]

  --email <email>          Administrator email (or BOOTSTRAP_ADMIN_EMAIL)
  --password <password>    initial password (or BOOTSTRAP_ADMIN_PASSWORD); required for a new
                           account, omit to keep an existing account's password
  --display-name <name>    optional display name
  --force                  reset/promote this account even if an Administrator already exists
  --help                   show this message

Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment or .env.
Without --force the command refuses to run once an Administrator exists.`;

function fail(message: string): never {
  console.error(`[bootstrap-admin] ${message}`);
  process.exit(1);
}

let email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim() ?? '';
let password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? '';
let displayName: string | undefined;
let force = false;

const args = process.argv.slice(2);
for (let index = 0; index < args.length; index += 1) {
  switch (args[index]) {
    case '--email':
      email = args[++index]?.trim() ?? '';
      break;
    case '--password':
      password = args[++index] ?? '';
      break;
    case '--display-name':
      displayName = args[++index]?.trim();
      break;
    case '--force':
      force = true;
      break;
    case '--help':
    case '-h':
      console.log(USAGE);
      process.exit(0);
      break;
    default:
      fail(`unknown argument "${args[index]}"\n\n${USAGE}`);
  }
}

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!supabaseUrl || !serviceRoleKey) {
  fail('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (see .env.example)');
}
if (!email) fail('an email is required (--email or BOOTSTRAP_ADMIN_EMAIL)');

try {
  const result = await bootstrapAdministrator({
    supabaseUrl,
    serviceRoleKey,
    email,
    password: password === '' ? undefined : password,
    displayName,
    force,
  });
  console.log(
    `[bootstrap-admin] Administrator ${result.email} ${result.created ? 'created' : 'recovered'}.`,
  );
  console.log(
    result.created
      ? '[bootstrap-admin] Sign in with that email and the password you supplied.'
      : '[bootstrap-admin] The existing account was promoted; its password changed only if you supplied one.',
  );
} catch (error) {
  fail(error instanceof BootstrapError ? error.message : errorMessage(error));
}
