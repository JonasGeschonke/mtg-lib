// On-demand fetch for a single Scryfall printing.
//
// The bulk sync mirrors default_cards, which holds one printing per Card. Foreign-language
// printings and printings added after the last sync are fetched live, then written through the
// same idempotent upsert the sync uses, so the next request is served from Postgres (ADR 0003).
//
// The handler is separate from index.ts so it can be tested without the Deno runtime.

import { normalizeScryfallCard } from '../_shared/catalog.ts';
import { errorMessage, jsonResponse, type FetchLike } from '../_shared/http.ts';
import { PostgrestClient, PostgrestError } from '../_shared/postgrest.ts';
import { DEFAULT_USER_AGENT, ScryfallClient, ScryfallError } from '../_shared/scryfall.ts';

export interface PrintingHandlerOptions {
  /** Supabase project URL, e.g. http://127.0.0.1:54321 */
  supabaseUrl: string;
  /** Service role key; the catalog is writable only by this role. */
  serviceRoleKey: string;
  userAgent?: string;
  fetchFn?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

interface PrintingQuery {
  set: string;
  collectorNumber: string;
  lang: string;
}

const SET_CODE = /^[a-z0-9]{2,8}$/;
const LANGUAGE = /^[a-z]{2,8}$/;
// Collector numbers include letters, stars, and symbols such as "A-12" or "★"; slashes and
// whitespace are the only things that would break the request path.
const COLLECTOR_NUMBER = /^[^\s/]{1,32}$/u;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

type ParseResult = { ok: true; value: PrintingQuery } | { ok: false; error: string };

async function readPrintingQuery(request: Request): Promise<ParseResult> {
  let source: Record<string, unknown>;

  if (request.method === 'GET') {
    const url = new URL(request.url);
    source = {
      set: url.searchParams.get('set') ?? undefined,
      collector_number: url.searchParams.get('collector_number') ?? undefined,
      lang: url.searchParams.get('lang') ?? undefined,
    };
  } else {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return { ok: false, error: 'request body must be JSON' };
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return { ok: false, error: 'request body must be a JSON object' };
    }
    source = body as Record<string, unknown>;
  }

  const set = typeof source.set === 'string' ? source.set.trim().toLowerCase() : '';
  const collectorNumber =
    typeof source.collector_number === 'string' ? source.collector_number.trim() : '';
  const lang =
    typeof source.lang === 'string' && source.lang.trim() !== ''
      ? source.lang.trim().toLowerCase()
      : 'en';

  if (!SET_CODE.test(set)) return { ok: false, error: 'set must be a Scryfall set code' };
  if (!COLLECTOR_NUMBER.test(collectorNumber)) {
    return { ok: false, error: 'collector_number is required' };
  }
  if (!LANGUAGE.test(lang)) return { ok: false, error: 'lang must be a language code' };

  return { ok: true, value: { set, collectorNumber, lang } };
}

export function createPrintingHandler(
  options: PrintingHandlerOptions,
): (request: Request) => Promise<Response> {
  const fetchFn = options.fetchFn ?? fetch;
  const baseUrl = options.supabaseUrl.replace(/\/+$/, '');
  const postgrest = new PostgrestClient({
    url: baseUrl,
    key: options.serviceRoleKey,
    fetchFn,
  });
  // One client per isolate: concurrent requests share the 2 req/s limiter and 429 backoff.
  const scryfall = new ScryfallClient({
    userAgent: options.userAgent ?? DEFAULT_USER_AGENT,
    fetchFn,
    sleep: options.sleep,
    now: options.now,
  });

  const reply = (body: unknown, status = 200): Response => jsonResponse(body, status, CORS_HEADERS);

  const isAuthenticated = async (request: Request): Promise<boolean> => {
    const header = request.headers.get('Authorization') ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (match === null) return false;

    // Ask the Auth server to validate the token; no extra secret has to be configured on
    // either Supabase target (ADR 0013).
    const response = await fetchFn(`${baseUrl}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${match[1]}`, apikey: options.serviceRoleKey },
    });
    return response.ok;
  };

  const lookupCached = async (query: PrintingQuery): Promise<Record<string, unknown> | null> => {
    const filters =
      `set_code=eq.${encodeURIComponent(query.set)}` +
      `&collector_number=eq.${encodeURIComponent(query.collectorNumber)}` +
      `&language=eq.${encodeURIComponent(query.lang)}`;
    const rows = await postgrest.select<Record<string, unknown>>(
      'printings',
      `?select=*,card:cards(*)&${filters}&limit=1`,
    );
    return rows[0] ?? null;
  };

  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== 'GET' && request.method !== 'POST') {
      return reply({ error: 'only GET and POST are supported' }, 405);
    }

    if (!(await isAuthenticated(request))) {
      return reply({ error: 'a valid access token is required' }, 401);
    }

    const parsed = await readPrintingQuery(request);
    if (!parsed.ok) return reply({ error: parsed.error }, 400);
    const query = parsed.value;

    try {
      const cached = await lookupCached(query);
      if (cached !== null) return reply(describe(cached, true));

      const langPath = query.lang === 'en' ? '' : `/${encodeURIComponent(query.lang)}`;
      const path =
        `/cards/${encodeURIComponent(query.set)}/` +
        `${encodeURIComponent(query.collectorNumber)}${langPath}`;
      const card = await scryfall.getJson<unknown>(path);

      const normalized = normalizeScryfallCard(card);
      if (!normalized.ok) {
        return reply(
          { error: `Scryfall returned a card this catalog cannot store: ${normalized.error}` },
          422,
        );
      }

      await postgrest.rpc('catalog_upsert_scryfall_rows', { rows: [normalized.row] });

      // Read back so the caller sees exactly what was stored, including generated columns.
      const stored = await lookupCached(query);
      if (stored === null) return reply({ error: 'the printing was written but not found' }, 500);
      return reply(describe(stored, false));
    } catch (error) {
      if (error instanceof ScryfallError) {
        if (error.status === 404) {
          return reply({ error: 'printing not found on Scryfall' }, 404);
        }
        return reply({ error: errorMessage(error) }, 502);
      }
      if (error instanceof PostgrestError) {
        return reply({ error: errorMessage(error) }, 500);
      }
      return reply({ error: errorMessage(error) }, 500);
    }
  };
}

/** Splits the embedded Card off the Printing row for the response body. */
function describe(row: Record<string, unknown>, cached: boolean): Record<string, unknown> {
  const { card, ...printing } = row;
  return { printing, card: card ?? null, cached };
}
