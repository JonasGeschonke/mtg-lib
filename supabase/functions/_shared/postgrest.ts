// Minimal PostgREST client used by the sync job and the fetch Edge Function.
//
// Both talk to Postgres through the Data API with the service role, which is the only role
// that may write the catalog, so the same code works on a self-hosted and a cloud target
// (ADR 0013).

import type { FetchLike } from './http.ts';

export interface PostgrestOptions {
  /** Supabase project URL, e.g. http://127.0.0.1:54321 */
  url: string;
  /** Service role key; never an anon or publishable key. */
  key: string;
  fetchFn?: FetchLike;
}

export class PostgrestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'PostgrestError';
    this.status = status;
  }
}

async function toError(response: Response): Promise<PostgrestError> {
  const body = (await response.text().catch(() => '')).slice(0, 500);
  let detail = body;
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    detail = typeof parsed.message === 'string' ? parsed.message : body;
  } catch {
    // Keep the raw body when PostgREST did not answer with JSON.
  }
  return new PostgrestError(`PostgREST responded ${response.status}: ${detail}`, response.status);
}

export class PostgrestClient {
  private readonly base: string;
  private readonly key: string;
  private readonly fetchFn: FetchLike;

  constructor(options: PostgrestOptions) {
    this.base = `${options.url.replace(/\/+$/, '')}/rest/v1`;
    this.key = options.key;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const response = await this.fetchFn(`${this.base}/rpc/${fn}`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(args),
    });
    if (!response.ok) throw await toError(response);
    return (await response.json()) as T;
  }

  async select<T>(table: string, query: string): Promise<T[]> {
    const response = await this.fetchFn(`${this.base}/${table}${query}`, {
      headers: this.headers(),
    });
    if (!response.ok) throw await toError(response);
    return (await response.json()) as T[];
  }

  async insert<T extends Record<string, unknown>>(
    table: string,
    row: Record<string, unknown>,
  ): Promise<T> {
    const response = await this.fetchFn(`${this.base}/${table}`, {
      method: 'POST',
      headers: this.headers('return=representation'),
      body: JSON.stringify(row),
    });
    if (!response.ok) throw await toError(response);
    const rows = (await response.json()) as T[];
    if (rows.length !== 1)
      throw new PostgrestError(`expected one inserted row from ${table}`, response.status);
    return rows[0];
  }

  async update(table: string, query: string, patch: Record<string, unknown>): Promise<void> {
    const response = await this.fetchFn(`${this.base}/${table}${query}`, {
      method: 'PATCH',
      headers: this.headers('return=minimal'),
      body: JSON.stringify(patch),
    });
    if (!response.ok) throw await toError(response);
  }

  private headers(prefer?: string): Record<string, string> {
    const headers: Record<string, string> = {
      apikey: this.key,
      Authorization: `Bearer ${this.key}`,
      'Content-Type': 'application/json',
    };
    if (prefer !== undefined) headers.Prefer = prefer;
    return headers;
  }
}
