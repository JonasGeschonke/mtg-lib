// Seeds a disposable local Supabase stack with deterministic demo data for screenshots.
//
// The data is fictional and every account uses an `.invalid` address. Rows use fixed UUIDs and
// upserts so re-running the seed converges on the same state instead of creating duplicates.
// Catalog rows come from scripts/fixtures/demo-catalog.jsonl, a small curated Scryfall snapshot,
// so the seed works offline and produces the same screenshots on every run.

import { readFileSync } from 'node:fs';
import {
  AuthAdminClient,
  type AuthAdminUser,
} from '../../supabase/functions/_shared/auth-admin.ts';
import type { CatalogRow } from '../../supabase/functions/_shared/catalog.ts';
import { PostgrestClient } from '../../supabase/functions/_shared/postgrest.ts';

export const DEMO_ADMIN_EMAIL = 'demo-admin@mtg-lib.invalid';
export const DEMO_ADMIN_PASSWORD = 'demo-admin-password';
export const DEMO_ADMIN_NAME = 'Morgan Keeper';

export const DEMO_LOAN_CUSTODIAN_EMAIL = 'demo-sam@mtg-lib.invalid';
export const DEMO_LOAN_CUSTODIAN_PASSWORD = 'demo-member-password';
export const DEMO_LOAN_CUSTODIAN_NAME = 'Sam Rivera';

export const DEMO_MEMBERS = [
  { email: 'demo-alex@mtg-lib.invalid', displayName: 'Alex Chen' },
  { email: 'demo-priya@mtg-lib.invalid', displayName: 'Priya Shah' },
] as const;
export const DEMO_MEMBER_PASSWORD = 'demo-member-password';

/** Fixed ids make deck and location deep links stable between capture runs. */
export const DEMO_IDS = {
  locations: {
    livingRoom: 'a1000001-0000-4000-8000-000000000001',
    bookshelf: 'a1000002-0000-4000-8000-000000000002',
    binderA: 'a1000003-0000-4000-8000-000000000003',
    artifactsBox: 'a1000004-0000-4000-8000-000000000004',
    tradeBinder: 'a1000005-0000-4000-8000-000000000005',
    storage: 'a1000006-0000-4000-8000-000000000006',
    bulkBin: 'a1000007-0000-4000-8000-000000000007',
    displayCabinet: 'a1000008-0000-4000-8000-000000000008',
    deckShelf: 'a1000009-0000-4000-8000-000000000009',
  },
  decks: {
    atraxa: 'a1000010-0000-4000-8000-000000000010',
    goblin: 'a1000011-0000-4000-8000-000000000011',
  },
  activeLoan: 'd0000000-0000-4000-8000-000000000001',
  returnedLoan: 'd0000000-0000-4000-8000-000000000002',
  importBatch: 'e0000000-0000-4000-8000-000000000001',
} as const;

export interface DemoSeedOptions {
  readonly supabaseUrl: string;
  readonly anonKey: string;
  readonly serviceRoleKey: string;
  readonly log?: (message: string) => void;
  readonly fetchFn?: typeof fetch;
}

export interface DemoSeedResult {
  readonly adminId: string;
  readonly cardCopies: number;
  readonly catalogCards: number;
}

interface CardRow {
  readonly id: string;
  readonly name: string;
}

interface PrintingRow {
  readonly id: string;
  readonly card_id: string;
}

interface CopySeed {
  readonly id: string;
  readonly card: string;
  readonly location: string;
  readonly finish: 'nonfoil' | 'foil' | 'etched';
  readonly condition: 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';
  readonly language: string;
  readonly isProxy?: boolean;
  readonly notes?: string;
  readonly purchasePrice?: number;
}

interface UpsertClient {
  upsert(table: string, rows: readonly Record<string, unknown>[]): Promise<void>;
  rpc<T>(fn: string, args: Record<string, unknown>): Promise<T>;
  select<T>(table: string, query: string): Promise<T[]>;
}

const FIXTURE_URL = new URL('../fixtures/demo-catalog.jsonl', import.meta.url);

/** The curated Scryfall snapshot as normalized catalog rows. */
export function parseCatalogFixture(text: string): CatalogRow[] {
  const rows: CatalogRow[] = [];
  for (const [index, line] of text.split('\n').entries()) {
    const trimmed = line.trim();
    if (trimmed === '') continue;
    try {
      rows.push(JSON.parse(trimmed) as CatalogRow);
    } catch (error) {
      throw new Error(
        `demo-catalog.jsonl line ${index + 1} is not valid JSON: ${(error as Error).message}`,
        { cause: error },
      );
    }
  }
  if (rows.length === 0) throw new Error('demo-catalog.jsonl contains no rows');
  return rows;
}

function createClient(options: DemoSeedOptions): UpsertClient {
  const base = options.supabaseUrl.replace(/\/+$/, '');
  const fetchFn = options.fetchFn ?? fetch;
  const postgrest = new PostgrestClient({
    url: options.supabaseUrl,
    key: options.serviceRoleKey,
    fetchFn,
  });

  return {
    rpc: (fn, args) => postgrest.rpc(fn, args),
    select: (table, query) => postgrest.select(table, query),
    async upsert(table, rows) {
      if (rows.length === 0) return;
      const response = await fetchFn(`${base}/rest/v1/${table}`, {
        method: 'POST',
        headers: {
          apikey: options.serviceRoleKey,
          Authorization: `Bearer ${options.serviceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(rows),
      });
      if (!response.ok) {
        const detail = (await response.text().catch(() => '')).slice(0, 500);
        throw new Error(`seeding ${table} failed (HTTP ${response.status}): ${detail}`);
      }
    },
  };
}

async function ensureUser(
  auth: AuthAdminClient,
  email: string,
  password: string,
  displayName: string,
): Promise<AuthAdminUser> {
  const existing = await auth.findUserByEmail(email);
  if (existing === null) {
    return auth.createUser({ email, password, emailConfirm: true, displayName });
  }
  await auth.updateUser(existing.id, { password });
  return existing;
}

const CATALOG = [
  "Atraxa, Praetors' Voice",
  'Sol Ring',
  'Arcane Signet',
  'Command Tower',
  'Swords to Plowshares',
  'Counterspell',
  'Cultivate',
  "Kodama's Reach",
  'Birds of Paradise',
  'Deepglow Skate',
  'Toxic Deluge',
  'Wrath of God',
  'Rhystic Study',
  'Doubling Season',
  'Inexorable Tide',
  'Contagion Engine',
  'Skithiryx, the Blight Dragon',
  'Sheoldred, Whispering One',
  'Sun Titan',
  'Eternal Witness',
  'Farseek',
  "Nature's Lore",
  'Temple Garden',
  'Breeding Pool',
  'Overgrown Tomb',
  'Godless Shrine',
  'Hallowed Fountain',
  'Watery Grave',
  'Mana Crypt',
  'Jeweled Lotus',
  'Teferi, Time Raveler',
  'Triumph of the Hordes',
  'Aetherflux Reservoir',
  'Smothering Tithe',
  'Krenko, Mob Boss',
  'Goblin Chieftain',
  'Goblin Warchief',
  'Skirk Prospector',
  'Lightning Bolt',
  'Mountain',
  'Island',
  'Plains',
  'Swamp',
  'Forest',
] as const;

const ATRAXA_ASSIGNED = [
  'Sol Ring',
  'Arcane Signet',
  'Command Tower',
  'Swords to Plowshares',
  'Counterspell',
  'Cultivate',
  "Kodama's Reach",
  'Birds of Paradise',
  'Deepglow Skate',
  'Toxic Deluge',
  'Wrath of God',
  'Rhystic Study',
] as const;

const COPIES: readonly CopySeed[] = [
  ...ATRAXA_ASSIGNED.map((card, index) => ({
    id: `c0000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    card,
    location: DEMO_IDS.decks.atraxa,
    finish: 'nonfoil' as CopySeed['finish'],
    condition: (index % 3 === 0 ? 'LP' : 'NM') as CopySeed['condition'],
    language: 'en',
  })),
  {
    id: 'c0000000-0000-4000-8000-000000000013',
    card: "Atraxa, Praetors' Voice",
    location: DEMO_IDS.locations.binderA,
    finish: 'foil',
    condition: 'NM',
    language: 'en',
    notes: 'Commander copy with the borderless treatment.',
  },
  {
    id: 'c0000000-0000-4000-8000-000000000014',
    card: 'Doubling Season',
    location: DEMO_IDS.locations.binderA,
    finish: 'nonfoil',
    condition: 'LP',
    language: 'en',
  },
  {
    id: 'c0000000-0000-4000-8000-000000000015',
    card: 'Teferi, Time Raveler',
    location: DEMO_IDS.locations.binderA,
    finish: 'nonfoil',
    condition: 'NM',
    language: 'de',
  },
  {
    id: 'c0000000-0000-4000-8000-000000000016',
    card: 'Aetherflux Reservoir',
    location: DEMO_IDS.locations.binderA,
    finish: 'foil',
    condition: 'NM',
    language: 'en',
  },
  {
    id: 'c0000000-0000-4000-8000-000000000017',
    card: 'Smothering Tithe',
    location: DEMO_IDS.locations.artifactsBox,
    finish: 'nonfoil',
    condition: 'NM',
    language: 'en',
  },
  {
    id: 'c0000000-0000-4000-8000-000000000018',
    card: 'Mana Crypt',
    location: DEMO_IDS.locations.artifactsBox,
    finish: 'nonfoil',
    condition: 'LP',
    language: 'en',
    notes: 'Proxy for the Commander table.',
    isProxy: true,
  },
  {
    id: 'c0000000-0000-4000-8000-000000000019',
    card: 'Jeweled Lotus',
    location: DEMO_IDS.locations.tradeBinder,
    finish: 'foil',
    condition: 'NM',
    language: 'en',
    purchasePrice: 42.5,
  },
  {
    id: 'c0000000-0000-4000-8000-000000000020',
    card: 'Sheoldred, Whispering One',
    location: DEMO_IDS.locations.bulkBin,
    finish: 'nonfoil',
    condition: 'MP',
    language: 'en',
  },
  {
    id: 'c0000000-0000-4000-8000-000000000021',
    card: 'Temple Garden',
    location: DEMO_IDS.locations.displayCabinet,
    finish: 'foil',
    condition: 'NM',
    language: 'en',
  },
  {
    id: 'c0000000-0000-4000-8000-000000000022',
    card: 'Triumph of the Hordes',
    location: DEMO_IDS.locations.binderA,
    finish: 'nonfoil',
    condition: 'NM',
    language: 'en',
  },
  {
    id: 'c0000000-0000-4000-8000-000000000023',
    card: 'Eternal Witness',
    location: DEMO_IDS.locations.bulkBin,
    finish: 'nonfoil',
    condition: 'HP',
    language: 'en',
  },
  {
    id: 'c0000000-0000-4000-8000-000000000024',
    card: 'Sun Titan',
    location: DEMO_IDS.locations.bulkBin,
    finish: 'nonfoil',
    condition: 'LP',
    language: 'en',
  },
];

const LOANED_COPY_IDS = [
  'c0000000-0000-4000-8000-000000000025',
  'c0000000-0000-4000-8000-000000000026',
] as const;

const LOAN_COPIES: readonly CopySeed[] = [
  {
    id: LOANED_COPY_IDS[0],
    card: 'Mana Crypt',
    location: DEMO_IDS.locations.tradeBinder,
    finish: 'nonfoil',
    condition: 'NM',
    language: 'en',
  },
  {
    id: LOANED_COPY_IDS[1],
    card: 'Jeweled Lotus',
    location: DEMO_IDS.locations.tradeBinder,
    finish: 'nonfoil',
    condition: 'NM',
    language: 'en',
  },
  {
    id: 'c0000000-0000-4000-8000-000000000027',
    card: 'Lightning Bolt',
    location: DEMO_IDS.locations.artifactsBox,
    finish: 'nonfoil',
    condition: 'LP',
    language: 'en',
  },
];

function generatedId(prefix: string, index: number): string {
  return `${prefix}-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function deckSlots(
  idPrefix: string,
  deckId: string,
  cardIds: readonly string[],
  copiesByCard: ReadonlyMap<string, string>,
): Record<string, unknown>[] {
  return cardIds.map((cardId, index) => {
    const copyId = copiesByCard.get(cardId);
    return {
      id: generatedId(idPrefix, index + 1),
      deck_id: deckId,
      card_id: cardId,
      state: copyId === undefined ? 'planned' : 'assigned',
      copy_id: copyId ?? null,
    };
  });
}

/**
 * Seeds the demo account, catalog, Locations, Collection, Decks, Loans, and import history.
 * Requires a reachable Supabase stack; throws with an actionable message when it is missing.
 */
export async function seedDemoData(options: DemoSeedOptions): Promise<DemoSeedResult> {
  const log = options.log ?? (() => undefined);
  const client = createClient(options);
  const auth = new AuthAdminClient({
    supabaseUrl: options.supabaseUrl,
    serviceRoleKey: options.serviceRoleKey,
    fetchFn: options.fetchFn,
  });

  const fixture = parseCatalogFixture(readFileSync(FIXTURE_URL, 'utf8'));
  const upserted = await client.rpc<{ cards: number; printings: number }>(
    'catalog_upsert_scryfall_rows',
    { rows: fixture },
  );
  log(`catalog: ${upserted.cards} Cards, ${upserted.printings} Printings`);

  const admin = await ensureUser(auth, DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD, DEMO_ADMIN_NAME);
  const loanCustodian = await ensureUser(
    auth,
    DEMO_LOAN_CUSTODIAN_EMAIL,
    DEMO_LOAN_CUSTODIAN_PASSWORD,
    DEMO_LOAN_CUSTODIAN_NAME,
  );
  const members = [];
  for (const member of DEMO_MEMBERS) {
    members.push(await ensureUser(auth, member.email, DEMO_MEMBER_PASSWORD, member.displayName));
  }

  await client.upsert('profiles', [
    { id: admin.id, display_name: DEMO_ADMIN_NAME, role: 'administrator' },
    { id: loanCustodian.id, display_name: DEMO_LOAN_CUSTODIAN_NAME, role: 'member' },
    ...members.map((member, index) => ({
      id: member.id,
      display_name: DEMO_MEMBERS[index].displayName,
      role: 'member',
    })),
  ]);
  log(`users: administrator + ${2 + members.length} members`);

  const cards = await client.select<CardRow>('cards', '?select=id,name&limit=1000');
  const cardIds = new Map(cards.map((card) => [card.name, card.id]));
  const printings = await client.select<PrintingRow>('printings', '?select=id,card_id');
  const printingByCard = new Map(printings.map((printing) => [printing.card_id, printing.id]));
  const missing = CATALOG.filter((name) => !cardIds.has(name));
  if (missing.length > 0) {
    throw new Error(`demo catalog is missing cards: ${missing.join(', ')}`);
  }

  await client.upsert('locations', [
    {
      id: DEMO_IDS.locations.livingRoom,
      name: 'Living Room',
      parent_id: null,
      location_type: 'case',
    },
    {
      id: DEMO_IDS.locations.bookshelf,
      name: 'Bookshelf',
      parent_id: DEMO_IDS.locations.livingRoom,
      location_type: 'case',
    },
    {
      id: DEMO_IDS.locations.binderA,
      name: 'Binder A — Blue',
      parent_id: DEMO_IDS.locations.bookshelf,
      location_type: 'binder',
    },
    {
      id: DEMO_IDS.locations.artifactsBox,
      name: 'Box 1 — Artifacts',
      parent_id: DEMO_IDS.locations.bookshelf,
      location_type: 'box',
    },
    {
      id: DEMO_IDS.locations.tradeBinder,
      name: 'Trade Binder',
      parent_id: DEMO_IDS.locations.bookshelf,
      location_type: 'binder',
    },
    {
      id: DEMO_IDS.locations.displayCabinet,
      name: 'Display Cabinet',
      parent_id: DEMO_IDS.locations.livingRoom,
      location_type: 'case',
    },
    {
      id: DEMO_IDS.locations.deckShelf,
      name: 'Deck Shelf',
      parent_id: DEMO_IDS.locations.livingRoom,
      location_type: 'box',
    },
    {
      id: DEMO_IDS.locations.storage,
      name: 'Storage',
      parent_id: null,
      location_type: 'other',
    },
    {
      id: DEMO_IDS.locations.bulkBin,
      name: 'Bin 01 — Bulk',
      parent_id: DEMO_IDS.locations.storage,
      location_type: 'box',
    },
    {
      id: DEMO_IDS.decks.atraxa,
      name: 'Atraxa Counter Engine',
      parent_id: DEMO_IDS.locations.deckShelf,
      location_type: 'deck',
    },
    {
      id: DEMO_IDS.decks.goblin,
      name: 'Krenko Goblin Rabble',
      parent_id: DEMO_IDS.locations.deckShelf,
      location_type: 'deck',
    },
  ]);
  log('locations: 11 Locations across a three-level tree');

  await client.upsert('decks', [
    {
      id: DEMO_IDS.decks.atraxa,
      format: 'commander',
      creator_id: admin.id,
      notes: 'Counters, proliferate, and a few ways to close with Commander damage.',
    },
    {
      id: DEMO_IDS.decks.goblin,
      format: 'commander',
      creator_id: admin.id,
      notes: 'Fast goblin swarm list. Still missing most of the 99.',
    },
  ]);

  const allCopies: CopySeed[] = [...COPIES, ...LOAN_COPIES];
  const existingLoans = await client.select<{ id: string }>(
    'loans',
    `?select=id&id=eq.${DEMO_IDS.activeLoan}&limit=1`,
  );
  const loanIsActive = existingLoans.length > 0;
  const copyRows = (loanedCustodian: string): Record<string, unknown>[] =>
    allCopies.map((copy) => {
      const cardId = cardIds.get(copy.card);
      if (cardId === undefined) throw new Error(`unknown demo Card ${copy.card}`);
      const onLoan =
        LOANED_COPY_IDS.includes(copy.id as (typeof LOANED_COPY_IDS)[number]) &&
        loanedCustodian === loanCustodian.id;
      return {
        id: copy.id,
        owner_id: admin.id,
        custodian_id: onLoan ? loanCustodian.id : admin.id,
        location_id: copy.location,
        card_id: cardId,
        printing_id: printingByCard.get(cardId) ?? null,
        finish: copy.finish,
        condition: copy.condition,
        language: copy.language,
        is_proxy: copy.isProxy ?? false,
        purchase_price: copy.purchasePrice ?? null,
        purchase_currency: copy.purchasePrice === undefined ? null : 'EUR',
        notes: copy.notes ?? null,
      };
    });
  await client.upsert('card_copies', copyRows(loanIsActive ? loanCustodian.id : admin.id));
  log(`collection: ${allCopies.length} Card Copies`);

  const assignedCopyByCard = new Map<string, string>();
  for (const [index, card] of ATRAXA_ASSIGNED.entries()) {
    const cardId = cardIds.get(card)!;
    assignedCopyByCard.set(cardId, COPIES[index].id);
  }

  const atraxaNonBasics = CATALOG.filter(
    (name) =>
      name !== "Atraxa, Praetors' Voice" &&
      ![
        'Krenko, Mob Boss',
        'Goblin Chieftain',
        'Goblin Warchief',
        'Skirk Prospector',
        'Mountain',
        'Lightning Bolt',
        'Mana Crypt',
        'Jeweled Lotus',
      ].includes(name),
  );
  const basicCounts = [
    ['Island', 17],
    ['Plains', 17],
    ['Swamp', 15],
    ['Forest', 15],
  ] as const;
  const atraxaDeckCards = [
    cardIds.get("Atraxa, Praetors' Voice")!,
    ...atraxaNonBasics.map((name) => cardIds.get(name)!),
    ...basicCounts.flatMap(([name, count]) =>
      Array.from({ length: count }, () => cardIds.get(name)!),
    ),
  ];
  const goblinDeckCards = [
    cardIds.get('Krenko, Mob Boss')!,
    cardIds.get('Goblin Chieftain')!,
    cardIds.get('Goblin Warchief')!,
    cardIds.get('Skirk Prospector')!,
    cardIds.get('Lightning Bolt')!,
    cardIds.get('Lightning Bolt')!,
    cardIds.get('Mountain')!,
    cardIds.get('Mountain')!,
    cardIds.get('Mountain')!,
  ];

  await client.upsert(
    'deck_slots',
    deckSlots('b0000000', DEMO_IDS.decks.atraxa, atraxaDeckCards, assignedCopyByCard),
  );
  await client.upsert(
    'deck_slots',
    deckSlots('b1000000', DEMO_IDS.decks.goblin, goblinDeckCards, new Map()),
  );
  log(`decks: 100-card Atraxa list + 9-card Krenko list`);

  await client.upsert('deck_commanders', [
    {
      deck_id: DEMO_IDS.decks.atraxa,
      card_id: cardIds.get("Atraxa, Praetors' Voice")!,
      position: 1,
    },
    {
      deck_id: DEMO_IDS.decks.goblin,
      card_id: cardIds.get('Krenko, Mob Boss')!,
      position: 1,
    },
  ]);

  const activeLoanItems = await client.select<{ copy_id: string }>(
    'loan_items',
    `?select=copy_id&loan_id=eq.${DEMO_IDS.activeLoan}`,
  );
  await client.upsert('loans', [
    {
      id: DEMO_IDS.activeLoan,
      owner_id: admin.id,
      custodian_id: loanCustodian.id,
      state: 'active',
      loaned_at: '2026-12-02T18:30:00Z',
      note: 'Commander night — back after the league final.',
      created_by: admin.id,
    },
  ]);
  if (activeLoanItems.length === 0) {
    await client.upsert('loan_items', [
      { loan_id: DEMO_IDS.activeLoan, copy_id: LOANED_COPY_IDS[0], returned_at: null },
      { loan_id: DEMO_IDS.activeLoan, copy_id: LOANED_COPY_IDS[1], returned_at: null },
    ]);
    await client.upsert('card_copies', copyRows(loanCustodian.id));
    log('loans: 1 active Loan with 2 Card Copies');
  } else {
    log('loans: active demo Loan already present');
  }

  const returnedLoanItems = await client.select<{ copy_id: string }>(
    'loan_items',
    `?select=copy_id&loan_id=eq.${DEMO_IDS.returnedLoan}`,
  );
  // Loans require owner and Custodian to differ, while loan_items require the attached copy's
  // Custodian to equal the owner. Attach the item while the Loan is active, then mark it returned,
  // mirroring the order the app uses.
  await client.upsert('loans', [
    {
      id: DEMO_IDS.returnedLoan,
      owner_id: admin.id,
      custodian_id: loanCustodian.id,
      state: 'active',
      loaned_at: '2026-11-08T19:00:00Z',
      returned_at: null,
      note: 'Playmat and deck returned after FNM.',
      created_by: admin.id,
    },
  ]);
  if (returnedLoanItems.length === 0) {
    await client.upsert('loan_items', [
      {
        loan_id: DEMO_IDS.returnedLoan,
        copy_id: 'c0000000-0000-4000-8000-000000000027',
        returned_at: '2026-11-15T11:45:00Z',
      },
    ]);
  }
  await client.upsert('loans', [
    {
      id: DEMO_IDS.returnedLoan,
      owner_id: admin.id,
      custodian_id: loanCustodian.id,
      state: 'returned',
      loaned_at: '2026-11-08T19:00:00Z',
      returned_at: '2026-11-15T11:45:00Z',
      note: 'Playmat and deck returned after FNM.',
      created_by: admin.id,
    },
  ]);

  await client.upsert('import_batches', [
    {
      id: DEMO_IDS.importBatch,
      creator_id: admin.id,
      source: 'manabox',
      file_name: 'manabox-collection-2026-11.csv',
      file_fingerprint: 'demo-seed-manabox-2026-11',
      status: 'applied',
      row_count: 32,
      imported_count: 29,
      skipped_count: 3,
      destination: {
        fallbackLocationId: DEMO_IDS.locations.bulkBin,
        binderParentId: DEMO_IDS.locations.bookshelf,
      },
      summary: {
        created: 29,
        skipped: 3,
        unresolved: 0,
        errors: [],
      },
      applied_at: '2026-11-22T20:10:00Z',
    },
  ]);
  log('imports: 1 applied ManaBox batch');

  return {
    adminId: admin.id,
    cardCopies: allCopies.length,
    catalogCards: upserted.cards,
  };
}

/** Reads local Supabase credentials from the environment or `supabase status -o env`. */
export async function resolveSupabaseCredentials(): Promise<{
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
}> {
  const envUrl = process.env.SUPABASE_URL?.trim() ?? '';
  let statusUrl = '';
  let anonKey = process.env.SUPABASE_ANON_KEY?.trim() ?? '';
  let serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';

  if (anonKey === '' || serviceRoleKey === '') {
    const proc = Bun.spawn(['bunx', 'supabase@3', 'status', '-o', 'env'], {
      cwd: new URL('../..', import.meta.url).pathname,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const output = await new Response(proc.stdout).text();
    const exitCode = await proc.exited;
    if (exitCode !== 0) {
      throw new Error(
        'SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are not set and ' +
          '`bunx supabase@3 status -o env` failed. Start the local stack with ' +
          '`bunx supabase@3 start` and retry.',
      );
    }
    for (const line of output.split('\n')) {
      const match = /^([A-Z0-9_]+)="?([^"]*)"?$/.exec(line.trim());
      if (match === null) continue;
      if (match[1] === 'ANON_KEY') anonKey = match[2];
      if (match[1] === 'SERVICE_ROLE_KEY') serviceRoleKey = match[2];
      if (match[1] === 'API_URL') statusUrl = match[2];
    }
  }

  if (anonKey === '' || serviceRoleKey === '') {
    throw new Error(
      'SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are required. ' +
        'Run `bunx supabase@3 start` and retry, or copy the values from `bunx supabase@3 status -o env`.',
    );
  }

  const supabaseUrl = envUrl || statusUrl || 'http://127.0.0.1:54321';
  return { supabaseUrl, anonKey, serviceRoleKey };
}

/** Fails early with an actionable message when the local stack is not reachable. */
export async function assertSupabaseReachable(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<void> {
  try {
    const response = await fetch(
      `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/profiles?select=id&limit=1`,
      { headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` } },
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
  } catch (error) {
    throw new Error(
      `Supabase is not reachable at ${supabaseUrl} (${(error as Error).message}). ` +
        'Start the disposable local stack with `bunx supabase@3 start` and retry.',
      { cause: error },
    );
  }
}
