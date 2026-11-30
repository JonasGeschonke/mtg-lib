#!/usr/bin/env bun
// Parity smoke test for a self-hosted or Supabase Cloud deployment.
//
//   bun run smoke:test
//   bun run smoke:test --skip-sync
//
// Requires SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY (see .env.example).
// It exercises the same path on both targets (ADR 0013):
//
//   1. bootstrap an Administrator with the service role;
//   2. sign in with email/password;
//   3. mirror a small sample of Scryfall's catalog;
//   4. search the catalog, create a Location, add a Card Copy, create a Deck, and record a Loan.
//
// This writes real rows and two dedicated Users. Run it against a fresh or disposable stack;
// the accounts are safe to reuse because the script resets only their own passwords.

import { AuthAdminClient, AuthAdminError } from '../supabase/functions/_shared/auth-admin.ts';
import { errorMessage } from '../supabase/functions/_shared/http.ts';
import { PostgrestClient } from '../supabase/functions/_shared/postgrest.ts';
import { bootstrapAdministrator } from './lib/bootstrap-admin.ts';
import { runCatalogSync } from './lib/catalog-sync.ts';

const DEFAULT_ADMIN_EMAIL = 'smoke-admin@mtg-lib.invalid';
const DEFAULT_ADMIN_PASSWORD = 'smoke-admin-password';
const DEFAULT_BORROWER_EMAIL = 'smoke-borrower@mtg-lib.invalid';
const DEFAULT_BORROWER_PASSWORD = 'smoke-borrower-password';
const DEFAULT_SYNC_LIMIT = 200;

interface Session {
  readonly accessToken: string;
  readonly userId: string;
  readonly email: string;
}

interface LocationRow {
  readonly id: string;
  readonly name: string;
}

interface CopyRow {
  readonly id: string;
  readonly card_id: string;
}

interface DeckRow {
  readonly id: string;
  readonly name: string;
}

interface CatalogItem {
  readonly card: { readonly id: string; readonly name: string };
  readonly printing: { readonly id: string } | null;
}

interface CatalogSearchResult {
  readonly items: CatalogItem[];
  readonly total: number;
}

interface PrintingRow {
  readonly id: string;
  readonly card_id: string;
}

interface LoanResult {
  readonly id: string;
  readonly state: string;
}

const USAGE = `Usage: bun run smoke:test [options]

  --skip-sync          use the catalog already in the database
  --sync-limit <n>     JSONL lines to mirror in the sample sync (default ${DEFAULT_SYNC_LIMIT})
  --help               show this message

Environment:
  SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY   required
  SMOKE_ADMIN_EMAIL, SMOKE_ADMIN_PASSWORD                      optional
  SMOKE_BORROWER_EMAIL, SMOKE_BORROWER_PASSWORD                optional
  SMOKE_APP_URL                                               optional; verifies config.json`;

class StepError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StepError';
  }
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new StepError(`${name} must be set (see .env.example)`);
  }
  return value;
}

function envOr(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

function step(message: string): void {
  console.log(`[smoke] ${message}`);
}

function pass(message: string): void {
  console.log(`[smoke] ✓ ${message}`);
}

function parsePositiveInteger(value: string | undefined, flag: string): number {
  const parsed = Number(value);
  if (value === undefined || !Number.isInteger(parsed) || parsed < 1) {
    throw new StepError(`${flag} expects a positive integer`);
  }
  return parsed;
}

/** Minimal PostgREST client that sends a User's access token instead of the service role. */
class UserRestClient {
  private readonly base: string;

  constructor(
    supabaseUrl: string,
    private readonly anonKey: string,
    private readonly accessToken: string,
  ) {
    this.base = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1`;
  }

  async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const response = await fetch(`${this.base}/rpc/${fn}`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(args),
    });
    if (!response.ok) throw await this.toError(`rpc ${fn}`, response);
    return (await response.json()) as T;
  }

  async insert<T>(table: string, row: Record<string, unknown>): Promise<T> {
    const response = await fetch(`${this.base}/${table}`, {
      method: 'POST',
      headers: this.headers('return=representation'),
      body: JSON.stringify(row),
    });
    if (!response.ok) throw await this.toError(`insert ${table}`, response);
    const rows = (await response.json()) as T[];
    const inserted = rows[0];
    if (inserted === undefined) {
      throw new StepError(`PostgREST returned no row after inserting into ${table}`);
    }
    return inserted;
  }

  private headers(prefer?: string): Record<string, string> {
    const headers: Record<string, string> = {
      apikey: this.anonKey,
      Authorization: `Bearer ${this.accessToken}`,
      'Content-Type': 'application/json',
    };
    if (prefer !== undefined) headers.Prefer = prefer;
    return headers;
  }

  private async toError(action: string, response: Response): Promise<StepError> {
    const body = (await response.text().catch(() => '')).slice(0, 500);
    let detail = body;
    try {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      if (typeof parsed['message'] === 'string') detail = parsed['message'];
    } catch {
      // Keep the raw body when PostgREST did not answer with JSON.
    }
    return new StepError(`${action} failed (HTTP ${response.status}): ${detail}`);
  }
}

async function signIn(
  supabaseUrl: string,
  anonKey: string,
  email: string,
  password: string,
): Promise<Session> {
  const response = await fetch(
    `${supabaseUrl.replace(/\/+$/, '')}/auth/v1/token?grant_type=password`,
    {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    },
  );

  const text = await response.text();
  if (!response.ok) {
    throw new StepError(
      `sign-in for ${email} failed (HTTP ${response.status}): ${text.slice(0, 500)}`,
    );
  }

  const parsed = JSON.parse(text) as {
    access_token?: string;
    user?: { id?: string; email?: string };
  };
  if (!parsed.access_token || !parsed.user?.id) {
    throw new StepError(`sign-in for ${email} returned no access token`);
  }

  return {
    accessToken: parsed.access_token,
    userId: parsed.user.id,
    email: parsed.user.email ?? email,
  };
}

async function ensureBorrower(
  auth: AuthAdminClient,
  postgrest: PostgrestClient,
  email: string,
  password: string,
): Promise<string> {
  const existing = await auth.findUserByEmail(email);
  let userId: string;
  if (existing === null) {
    const created = await auth.createUser({
      email,
      password,
      emailConfirm: true,
      displayName: 'Smoke Borrower',
    });
    userId = created.id;
  } else {
    userId = existing.id;
    await auth.updateUser(userId, { password });
  }

  const profiles = await postgrest.select<{ id: string }>(
    'profiles',
    `?select=id&id=eq.${encodeURIComponent(userId)}&limit=1`,
  );
  if (profiles.length === 0) {
    await postgrest.insert('profiles', {
      id: userId,
      display_name: 'Smoke Borrower',
      role: 'member',
    });
  }

  return userId;
}

async function pickCatalogCard(
  client: UserRestClient,
  postgrest: PostgrestClient,
): Promise<{ cardId: string; printingId: string; cardName: string }> {
  const result = await client.rpc<CatalogSearchResult>('search_catalog', {
    filters: { scope: 'catalog', page: 1, pageSize: 25, includeFacets: false },
  });

  if (result.items.length === 0) {
    throw new StepError('the catalog sample wrote no searchable Cards');
  }

  for (const item of result.items) {
    if (item.printing !== null) {
      return { cardId: item.card.id, printingId: item.printing.id, cardName: item.card.name };
    }
  }

  // A Card without a Printing is unusual but legal; fall back to any mirrored Printing.
  const printings = await postgrest.select<PrintingRow>('printings', '?select=id,card_id&limit=1');
  const printing = printings[0];
  if (printing === undefined) {
    throw new StepError('the catalog sample wrote no Printings');
  }

  return { cardId: printing.card_id, printingId: printing.id, cardName: 'catalog sample' };
}

async function verifyRuntimeConfig(appUrl: string, expectedBaseUrl: string): Promise<void> {
  const response = await fetch(`${appUrl.replace(/\/+$/, '')}/config.json`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new StepError(`config.json could not be fetched (HTTP ${response.status})`);
  }

  const config = (await response.json()) as { publicBaseUrl?: string; supabaseUrl?: string };
  if (config.publicBaseUrl !== expectedBaseUrl) {
    throw new StepError(
      `config.json publicBaseUrl is "${config.publicBaseUrl}", expected "${expectedBaseUrl}"`,
    );
  }
  if (!config.supabaseUrl) {
    throw new StepError('config.json has no supabaseUrl');
  }
}

async function main(): Promise<void> {
  let skipSync = false;
  let syncLimit = DEFAULT_SYNC_LIMIT;

  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    switch (args[index]) {
      case '--skip-sync':
        skipSync = true;
        break;
      case '--sync-limit':
        syncLimit = parsePositiveInteger(args[++index], '--sync-limit');
        break;
      case '--help':
      case '-h':
        console.log(USAGE);
        return;
      default:
        throw new StepError(`unknown argument "${args[index]}"\n\n${USAGE}`);
    }
  }

  const supabaseUrl = requireEnv('SUPABASE_URL');
  const anonKey = requireEnv('SUPABASE_ANON_KEY');
  const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const adminEmail = envOr('SMOKE_ADMIN_EMAIL', DEFAULT_ADMIN_EMAIL);
  const adminPassword = envOr('SMOKE_ADMIN_PASSWORD', DEFAULT_ADMIN_PASSWORD);
  const borrowerEmail = envOr('SMOKE_BORROWER_EMAIL', DEFAULT_BORROWER_EMAIL);
  const borrowerPassword = envOr('SMOKE_BORROWER_PASSWORD', DEFAULT_BORROWER_PASSWORD);
  const appUrl = process.env['SMOKE_APP_URL']?.trim();
  const publicBaseUrl = process.env['PUBLIC_BASE_URL']?.trim();

  const stamp = new Date()
    .toISOString()
    .replace(/[-:.TZ]/g, '')
    .slice(0, 14);
  const postgrest = new PostgrestClient({ url: supabaseUrl, key: serviceRoleKey });
  const auth = new AuthAdminClient({ supabaseUrl, serviceRoleKey });

  step(`target ${supabaseUrl}`);

  try {
    const bootstrapped = await bootstrapAdministrator({
      supabaseUrl,
      serviceRoleKey,
      email: adminEmail,
      password: adminPassword,
      displayName: 'Smoke Administrator',
      force: true,
    });
    pass(
      `bootstrap Administrator ${bootstrapped.email} (${bootstrapped.created ? 'created' : 'recovered'})`,
    );
  } catch (error) {
    if (error instanceof StepError) throw error;
    throw new StepError(`bootstrap failed: ${errorMessage(error)}`);
  }

  const admin = await signIn(supabaseUrl, anonKey, adminEmail, adminPassword);
  pass(`sign in as ${admin.email}`);

  const adminClient = new UserRestClient(supabaseUrl, anonKey, admin.accessToken);

  if (appUrl !== undefined) {
    if (publicBaseUrl === undefined) {
      throw new StepError('PUBLIC_BASE_URL must also be set when SMOKE_APP_URL is used');
    }
    await verifyRuntimeConfig(appUrl, publicBaseUrl);
    pass(`runtime config.json from ${appUrl}`);
  }

  if (!skipSync) {
    const sync = await runCatalogSync({
      supabaseUrl,
      serviceRoleKey,
      limit: syncLimit,
      batchSize: Math.min(syncLimit, 100),
      initiatedBy: 'manual',
    });
    if (sync.status === 'failed') {
      throw new StepError(`catalog sync sample failed: ${sync.error ?? 'unknown error'}`);
    }
    if (sync.status === 'skipped') {
      throw new StepError('catalog sync sample was skipped because another run is in progress');
    }
    pass(`catalog sync sample: ${sync.cardsWritten} Cards, ${sync.printingsWritten} Printings`);
  } else {
    pass('catalog sync skipped; using the existing catalog');
  }

  const card = await pickCatalogCard(adminClient, postgrest);
  pass(`catalog search found ${card.cardName}`);

  const location = await adminClient.insert<LocationRow>('locations', {
    name: `Smoke Location ${stamp}`,
    location_type: 'box',
  });
  pass(`create Location ${location.name}`);

  const copy = await adminClient.insert<CopyRow>('card_copies', {
    owner_id: admin.userId,
    custodian_id: admin.userId,
    location_id: location.id,
    card_id: card.cardId,
    printing_id: card.printingId,
    is_proxy: false,
  });
  pass(`add Card Copy ${copy.id}`);

  const deck = await adminClient.rpc<DeckRow>('create_deck', {
    deck_name: `Smoke Deck ${stamp}`,
    deck_format: 'commander',
  });
  await adminClient.rpc('add_deck_slots', {
    target_deck_id: deck.id,
    target_card_id: card.cardId,
  });
  pass(`create Deck ${deck.name}`);

  let borrowerId: string;
  try {
    borrowerId = await ensureBorrower(auth, postgrest, borrowerEmail, borrowerPassword);
  } catch (error) {
    if (error instanceof AuthAdminError) {
      throw new StepError(`borrower account setup failed: ${error.message}`);
    }
    throw error;
  }
  // Signing in proves the created account is usable, not just present in auth.users.
  await signIn(supabaseUrl, anonKey, borrowerEmail, borrowerPassword);
  pass(`create and sign in borrower ${borrowerEmail}`);

  const loan = await adminClient.rpc<LoanResult>('create_loan', {
    target_borrower_id: borrowerId,
    target_copy_ids: [copy.id],
    destination_id: location.id,
    note: 'parity smoke test',
  });
  if (loan.state !== 'active') {
    throw new StepError(`create_loan returned state "${loan.state}"`);
  }
  pass(`write Loan ${loan.id}`);

  console.log(
    '[smoke] PASS: bootstrap, auth, catalog sync, search, Location, Card Copy, Deck, Loan',
  );
}

main().catch((error) => {
  console.error(`[smoke] FAIL: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
