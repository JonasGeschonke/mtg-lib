// Scryfall API client: required headers, the 2 requests/second limit, and 429 backoff.
//
// Every live call to api.scryfall.com goes through this client so the rate limit and the
// backoff live in one place (ADR 0003). The bulk file host (data.scryfall.io) is not rate
// limited by Scryfall, but still gets the required headers.

import type { FetchLike } from './http.ts';

export const SCRYFALL_API_BASE = 'https://api.scryfall.com';

// Scryfall asks for a User-Agent that identifies the application. Override with
// SCRYFALL_USER_AGENT when an operator wants their own contact details in it.
export const DEFAULT_USER_AGENT = 'mtg-lib/0.1 (+https://github.com/JonasGeschonke/mtg-lib)';

export interface ScryfallClientOptions {
  userAgent?: string;
  fetchFn?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Minimum gap between two requests; Scryfall allows 2 per second. */
  minIntervalMs?: number;
  /** Total attempts per request, including the first, for retryable statuses. */
  maxAttempts?: number;
}

export class ScryfallError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ScryfallError';
    this.status = status;
  }
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const DEFAULT_MIN_INTERVAL_MS = 500;
const DEFAULT_MAX_ATTEMPTS = 5;
const BACKOFF_BASE_MS = 500;

/** Scryfall's 429 responses carry Retry-After in seconds. */
export function retryAfterMs(response: Response): number | undefined {
  const header = response.headers.get('retry-after');
  if (header === null) return undefined;
  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds < 0) return undefined;
  return Math.ceil(seconds * 1000);
}

/** Exponential fallback used when Scryfall does not name a delay: 500ms, 1s, 2s, 4s ... */
export function backoffMs(attempt: number): number {
  return BACKOFF_BASE_MS * 2 ** (attempt - 1);
}

export class ScryfallClient {
  private readonly fetchFn: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly userAgent: string;
  private readonly minIntervalMs: number;
  private readonly maxAttempts: number;
  private lastRequestAt = Number.NEGATIVE_INFINITY;
  /** Serialises turns so concurrent callers cannot both pass the rate limiter at once. */
  private turn: Promise<void> = Promise.resolve();

  constructor(options: ScryfallClientOptions = {}) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now ?? Date.now;
    this.userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    this.minIntervalMs = options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS;
    this.maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  }

  /** Headers Scryfall requires on every request. */
  headers(): Record<string, string> {
    return { 'User-Agent': this.userAgent, Accept: 'application/json' };
  }

  /** Performs a rate-limited GET, backing off on 429 and transient 5xx responses. */
  async get(input: string): Promise<Response> {
    const url = /^https?:\/\//.test(input)
      ? input
      : `${SCRYFALL_API_BASE}${input.startsWith('/') ? '' : '/'}${input}`;
    let attempt = 0;

    for (;;) {
      await this.waitTurn();
      const response = await this.fetchFn(url, { headers: this.headers() });

      if (!RETRYABLE_STATUSES.has(response.status)) {
        if (!response.ok) {
          throw new ScryfallError(
            `Scryfall responded ${response.status} for ${url}`,
            response.status,
          );
        }
        return response;
      }

      attempt += 1;
      if (attempt >= this.maxAttempts) {
        throw new ScryfallError(
          `Scryfall responded ${response.status} for ${url} on ${attempt} attempts`,
          response.status,
        );
      }

      // Back off instead of retrying immediately, honouring Retry-After when present.
      await this.sleep(retryAfterMs(response) ?? backoffMs(attempt));
    }
  }

  async getJson<T>(input: string): Promise<T> {
    const response = await this.get(input);
    try {
      return (await response.json()) as T;
    } catch (error) {
      throw new ScryfallError(`Scryfall returned unparseable JSON for ${input}: ${String(error)}`);
    }
  }

  private async waitTurn(): Promise<void> {
    // Queue behind earlier callers; concurrent Edge Function requests share one client.
    const previous = this.turn;
    let release!: () => void;
    this.turn = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    try {
      const wait = this.minIntervalMs - (this.now() - this.lastRequestAt);
      if (wait > 0) await this.sleep(wait);
      this.lastRequestAt = this.now();
    } finally {
      release();
    }
  }
}
