import { expect, test } from 'bun:test';

import { normalizeScryfallCard } from './catalog.ts';

function card(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    oracle_id: '22222222-2222-4222-8222-222222222222',
    name: 'Sol Ring',
    set: 'LTC',
    set_name: 'Commander: The Lord of the Rings: Tales of Middle-earth',
    collector_number: '273',
    rarity: 'uncommon',
    lang: 'en',
    cmc: 1,
    colors: [],
    color_identity: [],
    keywords: ['test-keyword'],
    legalities: { commander: 'legal' },
    finishes: ['nonfoil', 'foil'],
    released_at: '2023-06-23',
    digital: false,
    layout: 'normal',
    mana_cost: '{1}',
    type_line: 'Artifact',
    oracle_text: '{T}: Add {C}{C}.',
    image_uris: { normal: 'https://cards.scryfall.io/normal/front/x.jpg' },
    ...overrides,
  };
}

function ok(source: unknown) {
  const result = normalizeScryfallCard(source);
  if (!result.ok) throw new Error(`expected a row, got: ${result.error}`);
  return result.row;
}

test('normalises a single-face card', () => {
  const row = ok(card());

  expect(row.scryfall_id).toBe('11111111-1111-4111-8111-111111111111');
  expect(row.oracle_id).toBe('22222222-2222-4222-8222-222222222222');
  expect(row.set_code).toBe('ltc');
  expect(row.collector_number).toBe('273');
  expect(row.language).toBe('en');
  expect(row.mana_value).toBe(1);
  expect(row.finishes).toEqual(['nonfoil', 'foil']);
  expect(row.legalities).toEqual({ commander: 'legal' });
  expect(row.image_uris).toEqual({ normal: 'https://cards.scryfall.io/normal/front/x.jpg' });
  expect(row.card_faces).toEqual([]);
});

test('defaults a missing language to en and a missing finish list to nonfoil', () => {
  const row = ok(card({ lang: undefined, finishes: undefined }));

  expect(row.language).toBe('en');
  expect(row.finishes).toEqual(['nonfoil']);
});

test('keeps power and toughness as text plus a numeric twin only when numeric', () => {
  expect(ok(card({ power: '*', toughness: '1+1' }))).toMatchObject({
    power: '*',
    power_numeric: null,
    toughness: '1+1',
    toughness_numeric: null,
  });
  expect(ok(card({ power: '2.5', toughness: '3' }))).toMatchObject({
    power_numeric: 2.5,
    toughness_numeric: 3,
  });
});

test('normalises multi-face cards and inherits the card colour identity', () => {
  const row = ok(
    card({
      name: 'Delver of Secrets // Insectile Aberration',
      layout: 'transform',
      color_identity: ['U'],
      card_faces: [
        {
          name: 'Delver of Secrets',
          mana_cost: '{U}',
          type_line: 'Creature — Human Insect',
          power: '1',
          toughness: '1',
          colors: ['U'],
          image_uris: { normal: 'https://cards.scryfall.io/normal/front/a.jpg' },
        },
        {
          name: 'Insectile Aberration',
          type_line: 'Creature — Human Insect',
          power: '3',
          toughness: '2',
          color_identity: ['U'],
        },
      ],
    }),
  );

  expect(row.card_faces).toHaveLength(2);
  expect(row.card_faces[0]).toMatchObject({
    face_index: 0,
    name: 'Delver of Secrets',
    power_numeric: 1,
    color_identity: ['U'],
  });
  expect(row.card_faces[1]).toMatchObject({
    face_index: 1,
    name: 'Insectile Aberration',
    power_numeric: 3,
  });
});

test('drops colours and finishes the catalog does not know', () => {
  const row = ok(card({ colors: ['W', 'X', 'U'], finishes: ['nonfoil', 'glossy'] }));

  expect(row.colors).toEqual(['W', 'U']);
  expect(row.finishes).toEqual(['nonfoil']);
});

test('falls back to a shared face oracle_id for reversible cards', () => {
  const reversible = card({
    oracle_id: undefined,
    layout: 'reversible_card',
    card_faces: [
      {
        name: 'Jinnie Fay, Jetmir\u2019s Second',
        oracle_id: '33333333-3333-4333-8333-333333333333',
      },
      {
        name: 'Jinnie Fay, Jetmir\u2019s Second',
        oracle_id: '33333333-3333-4333-8333-333333333333',
      },
    ],
  });

  const row = ok(reversible);

  expect(row.oracle_id).toBe('33333333-3333-4333-8333-333333333333');
  expect(row.card_faces).toHaveLength(2);
});

test('rejects a card whose faces disagree about the oracle_id', () => {
  const result = normalizeScryfallCard(
    card({
      oracle_id: undefined,
      card_faces: [
        { name: 'Front', oracle_id: '33333333-3333-4333-8333-333333333333' },
        { name: 'Back', oracle_id: '44444444-4444-4444-8444-444444444444' },
      ],
    }),
  );

  expect(result.ok).toBe(false);
});

test('rejects cards the catalog cannot key or store', () => {
  const cases: [string, unknown][] = [
    ['not an object', 'nope'],
    ['invalid id', card({ id: 'not-a-uuid' })],
    ['missing oracle_id', card({ oracle_id: undefined })],
    ['missing name', card({ name: '' })],
    ['missing set', card({ set: undefined })],
    ['missing collector_number', card({ collector_number: undefined })],
    ['missing rarity', card({ rarity: undefined })],
    ['bad language', card({ lang: 'not a language' })],
    ['bad face', card({ card_faces: [{ power: '1' }] })],
  ];

  for (const [label, source] of cases) {
    const result = normalizeScryfallCard(source);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
    expect(label.length).toBeGreaterThan(0);
  }
});
