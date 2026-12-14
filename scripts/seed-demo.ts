#!/usr/bin/env bun
// Seeds a disposable local Supabase stack with the demo data used by the screenshot capture.
//
//   bun run seed:demo
//
// Reads SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY from the environment,
// falling back to `bunx supabase@3 status -o env` for a running local stack. All account
// addresses use `.invalid`; do not run this against a real instance.

import {
  assertSupabaseReachable,
  resolveSupabaseCredentials,
  seedDemoData,
} from './lib/demo-seed.ts';

const USAGE = `Usage: bun run seed:demo

Seeds deterministic demo data into the local Supabase stack.

Environment:
  SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
    Optional for a local stack; read from \`bunx supabase@3 status -o env\` when unset.
  --help    show this message`;

async function main(): Promise<void> {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(USAGE);
    return;
  }

  const credentials = await resolveSupabaseCredentials();
  await assertSupabaseReachable(credentials.supabaseUrl, credentials.serviceRoleKey);

  console.log(`[seed] target ${credentials.supabaseUrl}`);
  const result = await seedDemoData({
    ...credentials,
    log: (message) => console.log(`[seed] ${message}`),
  });
  console.log(
    `[seed] PASS: ${result.catalogCards} catalog Cards, ${result.cardCopies} Card Copies, admin ${result.adminId}`,
  );
}

main().catch((error) => {
  console.error(`[seed] FAIL: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
