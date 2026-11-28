import { describe, expect, test } from 'bun:test';

import { backoffMs, retryAfterMs, ScryfallClient, ScryfallError } from './scryfall.ts';

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('ScryfallClient', () => {
  test('sends the required User-Agent and Accept headers', async () => {
    const seen: Record<string, string>[] = [];
    const client = new ScryfallClient({
      userAgent: 'mtg-lib-test',
      fetchFn: async (_url, init) => {
        seen.push((init?.headers ?? {}) as Record<string, string>);
        return json({ object: 'list' });
      },
      sleep: () => Promise.resolve(),
      now: () => 0,
    });

    await client.getJson('/bulk-data');

    expect(seen).toHaveLength(1);
    expect(seen[0]['User-Agent']).toBe('mtg-lib-test');
    expect(seen[0]['Accept']).toBe('application/json');
  });

  test('honours Retry-After on a 429 instead of retrying immediately', async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const client = new ScryfallClient({
      fetchFn: async () => {
        calls += 1;
        return calls === 1 ? json({}, 429, { 'Retry-After': '2' }) : json({ object: 'card' });
      },
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      now: () => 0,
      minIntervalMs: 0,
    });

    const card = await client.getJson<{ object: string }>('/cards/lea/1');

    expect(card.object).toBe('card');
    expect(calls).toBe(2);
    expect(sleeps).toEqual([2000]);
  });

  test('falls back to exponential backoff when Retry-After is absent', async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const client = new ScryfallClient({
      fetchFn: async () => {
        calls += 1;
        return calls < 3 ? json({}, 503) : json({ ok: true });
      },
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      now: () => 0,
      minIntervalMs: 0,
    });

    await client.getJson('/cards/lea/1');

    expect(sleeps).toEqual([backoffMs(1), backoffMs(2)]);
    expect(backoffMs(1)).toBe(500);
    expect(backoffMs(3)).toBe(2000);
  });

  test('does not retry a 404', async () => {
    let calls = 0;
    const client = new ScryfallClient({
      fetchFn: async () => {
        calls += 1;
        return json({ object: 'error' }, 404);
      },
      sleep: () => Promise.resolve(),
      now: () => 0,
      minIntervalMs: 0,
    });

    await expect(client.getJson('/cards/nope/1')).rejects.toBeInstanceOf(ScryfallError);
    expect(calls).toBe(1);
  });

  test('gives up after the configured attempts', async () => {
    let calls = 0;
    const client = new ScryfallClient({
      maxAttempts: 3,
      fetchFn: async () => {
        calls += 1;
        return json({}, 429);
      },
      sleep: () => Promise.resolve(),
      now: () => 0,
      minIntervalMs: 0,
    });

    await expect(client.getJson('/cards/lea/1')).rejects.toThrow(/on 3 attempts/);
    expect(calls).toBe(3);
  });

  test('spaces requests by at least the minimum interval', async () => {
    let clock = 0;
    const sleeps: number[] = [];
    const client = new ScryfallClient({
      fetchFn: async () => json({}),
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      now: () => clock,
      minIntervalMs: 500,
    });

    await client.getJson('/a');
    await client.getJson('/b');

    expect(sleeps).toEqual([500]);
  });

  test('serialises concurrent requests through the same limiter', async () => {
    let clock = 0;
    const sleeps: number[] = [];
    const client = new ScryfallClient({
      fetchFn: async () => json({}),
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      now: () => clock,
      minIntervalMs: 500,
    });

    await Promise.all([client.getJson('/a'), client.getJson('/b')]);

    expect(sleeps).toEqual([500]);
  });
});

describe('retryAfterMs', () => {
  test('parses seconds and rejects unusable values', () => {
    expect(retryAfterMs(json({}, 429, { 'Retry-After': '3' }))).toBe(3000);
    expect(retryAfterMs(json({}, 429, { 'Retry-After': '1.5' }))).toBe(1500);
    expect(retryAfterMs(json({}, 429))).toBeUndefined();
    expect(retryAfterMs(json({}, 429, { 'Retry-After': 'later' }))).toBeUndefined();
  });
});
