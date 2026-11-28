import { describe, expect, test } from 'bun:test';

import type { FetchLike } from '../../supabase/functions/_shared/http.ts';
import { runCatalogSync, type SyncOptions } from './catalog-sync.ts';

type Row = Record<string, unknown>;

interface FakeDatabase {
  state: Row;
  runs: Row[];
  cards: Map<string, Row>;
  printings: Map<string, Row>;
  faces: Map<string, Row>;
  rpcCalls: number;
  /** Makes the numbered RPC call fail, to simulate an interrupted run. */
  failRpcAt: number | null;
}

function emptyDatabase(): FakeDatabase {
  return {
    state: {
      status: 'idle',
      run_id: null,
      source_uri: null,
      source_total_lines: null,
      checkpoint: 0,
      heartbeat_at: null,
      last_success_at: null,
      error: null,
    },
    runs: [],
    cards: new Map(),
    printings: new Map(),
    faces: new Map(),
    rpcCalls: 0,
    failRpcAt: null,
  };
}

/** A tiny in-memory PostgREST that models the upsert's idempotency by natural key. */
function fakePostgrest(db: FakeDatabase): FetchLike {
  return async (input, init) => {
    const url = new URL(input);
    const method = init?.method ?? 'GET';
    const body = init?.body === undefined ? undefined : (JSON.parse(String(init.body)) as Row);

    if (url.pathname === '/rest/v1/catalog_sync_state') {
      if (method === 'GET') return Response.json([db.state]);
      if (method === 'PATCH') {
        Object.assign(db.state, body);
        return new Response(null, { status: 204 });
      }
    }

    if (url.pathname === '/rest/v1/catalog_sync_runs') {
      if (method === 'POST') {
        const row: Row = { id: `run-${db.runs.length + 1}`, ...body };
        db.runs.push(row);
        return Response.json([row], { status: 201 });
      }
      if (method === 'PATCH') {
        const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
        const row = db.runs.find((entry) => entry.id === id);
        if (row === undefined) return new Response('missing run', { status: 404 });
        Object.assign(row, body);
        return new Response(null, { status: 204 });
      }
    }

    if (url.pathname === '/rest/v1/rpc/catalog_upsert_scryfall_rows' && method === 'POST') {
      db.rpcCalls += 1;
      if (db.failRpcAt !== null && db.rpcCalls === db.failRpcAt) {
        return new Response(JSON.stringify({ message: 'simulated upsert failure' }), {
          status: 500,
        });
      }

      const rows = body?.rows as Row[];
      let faces = 0;
      for (const row of rows) {
        db.cards.set(String(row.oracle_id), row);
        db.printings.set(String(row.scryfall_id), row);
        for (const face of row.card_faces as Row[]) {
          db.faces.set(`${row.oracle_id}:${face.face_index}`, face);
          faces += 1;
        }
      }
      return Response.json({ cards: rows.length, printings: rows.length, faces });
    }

    return new Response(`unhandled ${method} ${url.pathname}`, { status: 500 });
  };
}

function scryfallCard(index: number): Row {
  const suffix = String(index).padStart(12, '0');
  return {
    id: `10000000-0000-4000-8000-${suffix}`,
    oracle_id: `20000000-0000-4000-8000-${suffix}`,
    name: `Card ${index}`,
    set: 'tst',
    set_name: 'Test Set',
    collector_number: String(index),
    rarity: 'common',
    lang: 'en',
    cmc: index,
    colors: [],
    color_identity: [],
    keywords: [],
    legalities: { modern: 'legal' },
    finishes: ['nonfoil'],
    released_at: '2024-01-01',
    digital: false,
    layout: 'normal',
    type_line: 'Creature',
    power: '1',
    toughness: '1',
  };
}

const FIXTURE_URI = 'fixture://catalog/default-cards.jsonl.gz';

function gzipFixture(text: string): FetchLike {
  return async (input) => {
    if (input !== FIXTURE_URI) return new Response('unexpected download', { status: 500 });
    return new Response(Bun.gzipSync(new TextEncoder().encode(text)), {
      headers: { 'Content-Type': 'application/gzip' },
    });
  };
}

function options(
  db: FakeDatabase,
  cards: Row[],
  overrides: Partial<SyncOptions> = {},
): SyncOptions {
  const text = cards.map((card) => JSON.stringify(card)).join('\n');
  return {
    supabaseUrl: 'http://localhost:54321',
    serviceRoleKey: 'service-role-key',
    sourceUri: FIXTURE_URI,
    fetchFn: gzipFixture(text),
    postgrestFetch: fakePostgrest(db),
    log: () => undefined,
    sleep: () => Promise.resolve(),
    now: () => Date.parse('2026-11-28T12:00:00.000Z'),
    ...overrides,
  };
}

describe('runCatalogSync', () => {
  test('two consecutive syncs leave the catalog stable', async () => {
    const cards = [scryfallCard(1), scryfallCard(2), scryfallCard(3)];
    const db = emptyDatabase();

    const first = await runCatalogSync(options(db, cards));
    expect(first.status).toBe('succeeded');
    expect(db.cards.size).toBe(3);
    expect(db.printings.size).toBe(3);
    // A success resets the checkpoint so the next run re-verifies the whole file.
    expect(db.state.checkpoint).toBe(0);
    expect(db.state.source_total_lines).toBe(3);

    const second = await runCatalogSync(options(db, cards));
    expect(second.status).toBe('succeeded');
    expect(db.cards.size).toBe(3);
    expect(db.printings.size).toBe(3);
    expect(db.runs).toHaveLength(2);
    expect(db.runs.every((run) => run.status === 'succeeded')).toBe(true);
  });

  test('resumes from the checkpoint after a failed batch', async () => {
    const cards = [scryfallCard(1), scryfallCard(2), scryfallCard(3), scryfallCard(4)];
    const db = emptyDatabase();
    db.failRpcAt = 2;

    const failed = await runCatalogSync(options(db, cards, { batchSize: 1 }));
    expect(failed.status).toBe('failed');
    expect(failed.error).toContain('simulated upsert failure');
    expect(db.state.status).toBe('failed');
    expect(db.state.checkpoint).toBe(1);
    expect(db.runs[0].status).toBe('failed');
    expect(String(db.runs[0].error)).toContain('simulated upsert failure');
    expect(db.printings.size).toBe(1);

    db.failRpcAt = null;
    const resumed = await runCatalogSync(options(db, cards, { batchSize: 1 }));
    expect(resumed.status).toBe('succeeded');
    // Line 1 was already committed, so only the remaining three are read.
    expect(resumed.processed).toBe(3);
    expect(resumed.cardsWritten).toBe(3);
    expect(db.printings.size).toBe(4);
  });

  test('a limited run pauses with a checkpoint the next run resumes from', async () => {
    const cards = [1, 2, 3, 4, 5].map((index) => scryfallCard(index));
    const db = emptyDatabase();

    const paused = await runCatalogSync(options(db, cards, { batchSize: 2, limit: 3 }));
    expect(paused.status).toBe('paused');
    expect(db.state.status).toBe('paused');
    expect(db.state.checkpoint).toBe(3);
    expect(db.runs[0].status).toBe('paused');
    expect(db.printings.size).toBe(3);

    const resumed = await runCatalogSync(options(db, cards, { batchSize: 2 }));
    expect(resumed.status).toBe('succeeded');
    expect(resumed.processed).toBe(2);
    expect(db.printings.size).toBe(5);
  });

  test('skips instead of racing a run that is still reporting progress', async () => {
    const db = emptyDatabase();
    db.state.status = 'running';
    db.state.heartbeat_at = '2026-11-28T11:59:30.000Z';

    const result = await runCatalogSync(options(db, [scryfallCard(1)]));

    expect(result.status).toBe('skipped');
    expect(db.rpcCalls).toBe(0);
    expect(db.runs).toHaveLength(0);
  });

  test('supersedes a stalled run and resumes from its checkpoint', async () => {
    const cards = [scryfallCard(1), scryfallCard(2)];
    const db = emptyDatabase();
    db.state.status = 'running';
    db.state.run_id = 'run-stalled';
    db.state.source_uri = FIXTURE_URI;
    db.state.checkpoint = 1;
    db.state.heartbeat_at = '2026-11-28T11:00:00.000Z';
    db.runs.push({ id: 'run-stalled', status: 'running' });
    // Line 1 was committed before the previous run stalled.
    db.cards.set('20000000-0000-4000-8000-000000000001', scryfallCard(1));
    db.printings.set('10000000-0000-4000-8000-000000000001', scryfallCard(1));

    const result = await runCatalogSync(options(db, cards));

    expect(result.status).toBe('succeeded');
    expect(result.processed).toBe(1);
    expect(db.runs.find((run) => run.id === 'run-stalled')?.status).toBe('failed');
    expect(db.printings.size).toBe(2);
  });

  test('counts malformed lines as skipped instead of aborting', async () => {
    const text =
      [
        JSON.stringify(scryfallCard(1)),
        'this is not JSON',
        JSON.stringify({ id: 'not-a-uuid' }),
        '',
      ].join('\n') + '\n';
    const db = emptyDatabase();

    const result = await runCatalogSync(options(db, [], { fetchFn: gzipFixture(text) }));

    expect(result.status).toBe('succeeded');
    expect(result.processed).toBe(4);
    expect(result.skipped).toBe(3);
    expect(db.printings.size).toBe(1);
    expect(db.runs[0].skipped_rows).toBe(3);
  });

  test('reports a failed download on the run and the state row', async () => {
    const db = emptyDatabase();

    const result = await runCatalogSync(
      options(db, [], { fetchFn: async () => new Response('gone', { status: 503 }) }),
    );

    expect(result.status).toBe('failed');
    expect(result.error).toContain('bulk download failed with status 503');
    expect(db.runs[0].status).toBe('failed');
    expect(db.state.status).toBe('failed');
    expect(String(db.state.error)).toContain('bulk download failed');
  });
});
