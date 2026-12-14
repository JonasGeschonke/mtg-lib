import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { DEMO_IDS, parseCatalogFixture } from './lib/demo-seed.ts';

const FIXTURE = new URL('./fixtures/demo-catalog.jsonl', import.meta.url);

function fixtureText(): string {
  return readFileSync(FIXTURE, 'utf8');
}

function allDemoIds(): string[] {
  const ids: string[] = [];
  for (const value of Object.values(DEMO_IDS)) {
    if (typeof value === 'string') ids.push(value);
    else ids.push(...Object.values(value));
  }
  return ids;
}

describe('demo seed fixtures', () => {
  test('parses the curated catalog snapshot', () => {
    const rows = parseCatalogFixture(fixtureText());

    expect(rows.length).toBe(44);
    expect(new Set(rows.map((row) => row.scryfall_id)).size).toBe(rows.length);
    for (const row of rows) {
      expect(row.name.trim().length).toBeGreaterThan(0);
      expect(row.oracle_id).toMatch(/^[0-9a-f-]{36}$/i);
      expect(row.finishes.length).toBeGreaterThan(0);
      expect(row.colors.every((color) => 'WUBRG'.includes(color))).toBe(true);
    }
  });

  test('rejects malformed fixture lines with the line number', () => {
    expect(() => parseCatalogFixture('{"name":"ok"}\nnot json\n')).toThrow(/line 2/);
  });

  test('uses unique UUIDs for every seeded entity', () => {
    const ids = allDemoIds();
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });
});
