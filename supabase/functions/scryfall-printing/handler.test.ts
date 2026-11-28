import { describe, expect, test } from 'bun:test';

import type { FetchLike } from '../_shared/http.ts';
import { createPrintingHandler } from './handler.ts';

const SUPABASE_URL = 'http://localhost:54321';
const TOKEN = 'user-token';

interface FakeApi {
  printing: Record<string, unknown> | null;
  card: Record<string, unknown>;
  authStatus?: number;
  scryfallStatus?: number;
  scryfallCalls: string[];
  rpcCalls: number;
  sleeps: number[];
}

function scryfallCard(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    oracle_id: '22222222-2222-4222-8222-222222222222',
    name: 'Emeritus of Conflict // Lightning Bolt',
    set: 'sos',
    set_name: 'Strixhaven',
    collector_number: '113',
    rarity: 'common',
    lang: 'ja',
    cmc: 1,
    colors: ['R'],
    color_identity: ['R'],
    keywords: [],
    legalities: { standard: 'legal' },
    finishes: ['nonfoil'],
    released_at: '2026-01-01',
    digital: false,
    layout: 'normal',
    type_line: 'Instant',
    image_uris: { normal: 'https://cards.scryfall.io/normal/front/x.jpg' },
    ...overrides,
  };
}

function fakeApi(overrides: Partial<FakeApi> = {}): { api: FakeApi; fetchFn: FetchLike } {
  const api: FakeApi = {
    printing: null,
    card: scryfallCard(),
    scryfallCalls: [],
    rpcCalls: 0,
    sleeps: [],
    ...overrides,
  };

  const fetchFn: FetchLike = async (input, init) => {
    const url = new URL(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;

    if (url.pathname === '/auth/v1/user') {
      const status = api.authStatus ?? (headers.Authorization === `Bearer ${TOKEN}` ? 200 : 401);
      return new Response(JSON.stringify({ id: 'user' }), { status });
    }

    if (url.pathname === '/rest/v1/printings') {
      return Response.json(api.printing === null ? [] : [api.printing]);
    }

    if (url.pathname === '/rest/v1/rpc/catalog_upsert_scryfall_rows') {
      api.rpcCalls += 1;
      const rows = (JSON.parse(String(init?.body)) as { rows: Record<string, unknown>[] }).rows;
      api.printing = { ...rows[0], card: api.card };
      return Response.json({ cards: 1, printings: 1, faces: 0 });
    }

    if (url.hostname === 'api.scryfall.com') {
      api.scryfallCalls.push(url.pathname);
      if (api.scryfallStatus !== undefined) {
        const status = api.scryfallStatus;
        api.scryfallStatus = undefined;
        return new Response(JSON.stringify({ object: 'error' }), { status });
      }
      return Response.json(api.card);
    }

    return new Response(`unhandled ${input}`, { status: 500 });
  };

  return { api, fetchFn };
}

function handlerFor(api: FakeApi, fetchFn: FetchLike) {
  return createPrintingHandler({
    supabaseUrl: SUPABASE_URL,
    serviceRoleKey: 'service-role-key',
    fetchFn,
    sleep: async (ms) => {
      api.sleeps.push(ms);
    },
    now: () => 0,
  });
}

function request(body: unknown, options: { method?: string; token?: string | null } = {}): Request {
  const method = options.method ?? 'POST';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token !== null) headers.Authorization = `Bearer ${options.token ?? TOKEN}`;
  return new Request(`${SUPABASE_URL}/functions/v1/scryfall-printing`, {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
}

describe('scryfall-printing handler', () => {
  test('answers CORS preflight requests', async () => {
    const { api, fetchFn } = fakeApi();
    const response = await handlerFor(api, fetchFn)(request(null, { method: 'OPTIONS' }));

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  test('rejects requests without a token', async () => {
    const { api, fetchFn } = fakeApi();
    const response = await handlerFor(
      api,
      fetchFn,
    )(request({ set: 'sos', collector_number: '113' }, { token: null }));

    expect(response.status).toBe(401);
    expect(api.scryfallCalls).toEqual([]);
    expect(api.rpcCalls).toBe(0);
  });

  test('rejects a token the Auth server does not accept', async () => {
    const { api, fetchFn } = fakeApi({ authStatus: 401 });
    const response = await handlerFor(
      api,
      fetchFn,
    )(request({ set: 'sos', collector_number: '113' }));

    expect(response.status).toBe(401);
  });

  test('serves a cached printing without calling Scryfall', async () => {
    const { api, fetchFn } = fakeApi({
      printing: { scryfall_id: 'x', set_code: 'sos', collector_number: '113', language: 'ja' },
    });
    const response = await handlerFor(
      api,
      fetchFn,
    )(request({ set: 'sos', collector_number: '113', lang: 'ja' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body.cached).toBe(true);
    expect(api.scryfallCalls).toEqual([]);
  });

  test('fetches, caches, and then serves a foreign printing from Postgres', async () => {
    const { api, fetchFn } = fakeApi();
    const handler = handlerFor(api, fetchFn);

    const first = await handler(request({ set: 'sos', collector_number: '113', lang: 'ja' }));
    const firstBody = (await first.json()) as Record<string, unknown>;

    expect(first.status).toBe(200);
    expect(firstBody.cached).toBe(false);
    expect(api.scryfallCalls).toEqual(['/cards/sos/113/ja']);
    expect(api.rpcCalls).toBe(1);
    expect((firstBody.printing as Record<string, unknown>).set_code).toBe('sos');
    expect((firstBody.printing as Record<string, unknown>).language).toBe('ja');
    expect((firstBody.card as Record<string, unknown>).oracle_id).toBe(
      '22222222-2222-4222-8222-222222222222',
    );

    const second = await handler(request({ set: 'sos', collector_number: '113', lang: 'ja' }));
    const secondBody = (await second.json()) as Record<string, unknown>;

    expect(secondBody.cached).toBe(true);
    expect(api.scryfallCalls).toEqual(['/cards/sos/113/ja']);
    expect(api.rpcCalls).toBe(1);
  });

  test('rejects an invalid request body', async () => {
    const { api, fetchFn } = fakeApi();
    const response = await handlerFor(api, fetchFn)(request({ collector_number: '113' }));

    expect(response.status).toBe(400);
    expect(api.scryfallCalls).toEqual([]);
  });

  test('maps a Scryfall 404 to a 404', async () => {
    const { api, fetchFn } = fakeApi({ scryfallStatus: 404 });
    const response = await handlerFor(
      api,
      fetchFn,
    )(request({ set: 'sos', collector_number: '999' }));

    expect(response.status).toBe(404);
  });

  test('backs off on a 429 and still answers', async () => {
    const { api, fetchFn } = fakeApi({ scryfallStatus: 429 });
    const response = await handlerFor(
      api,
      fetchFn,
    )(request({ set: 'sos', collector_number: '113', lang: 'ja' }));

    expect(response.status).toBe(200);
    expect(api.sleeps.length).toBeGreaterThan(0);
    expect(api.scryfallCalls).toHaveLength(2);
  });

  test('url-encodes collector numbers that are not plain digits', async () => {
    const { api, fetchFn } = fakeApi({ card: scryfallCard({ collector_number: '★', lang: 'en' }) });
    const response = await handlerFor(api, fetchFn)(request({ set: 'sld', collector_number: '★' }));

    expect(response.status).toBe(200);
    expect(api.scryfallCalls).toEqual(['/cards/sld/%E2%98%85']);
  });

  test('accepts GET query parameters as well as a JSON body', async () => {
    const { api, fetchFn } = fakeApi();
    const url = new URL(`${SUPABASE_URL}/functions/v1/scryfall-printing`);
    url.searchParams.set('set', 'sos');
    url.searchParams.set('collector_number', '113');
    url.searchParams.set('lang', 'ja');
    const response = await handlerFor(
      api,
      fetchFn,
    )(new Request(url, { headers: { Authorization: `Bearer ${TOKEN}` } }));

    expect(response.status).toBe(200);
    expect(api.scryfallCalls).toEqual(['/cards/sos/113/ja']);
  });
});
