import {
  CatalogIndex,
  IndexedCardInput,
  IndexedCopy,
  IndexedFaceWithCard,
  IndexedPrinting,
  buildCatalogIndex,
  searchCatalogIndex,
  searchCatalogPalette,
} from './catalog-index';
import { CatalogSearchFilters, defaultSearchFilters } from './catalog-search.service';

const CARD_SOL_RING: IndexedCardInput = {
  id: 'card-sol-ring',
  oracleId: 'oracle-sol-ring',
  name: 'Sol Ring',
  manaCost: '{1}',
  manaValue: 1,
  typeLine: 'Artifact',
  oracleText: '{T}: Add {C}{C}.',
  colors: [],
  colorIdentity: [],
  keywords: [],
  commanderLegal: true,
  gameChanger: false,
  layout: 'normal',
  power: null,
  toughness: null,
  powerNumeric: null,
  toughnessNumeric: null,
  loyalty: null,
  defense: null,
};

const CARD_BIRDS: IndexedCardInput = {
  id: 'card-birds',
  oracleId: 'oracle-birds',
  name: 'Birds of Paradise',
  manaCost: '{G}',
  manaValue: 1,
  typeLine: 'Creature — Bird',
  oracleText: 'Flying. {T}: Add one mana of any color.',
  colors: ['G'],
  colorIdentity: ['G'],
  keywords: ['Flying'],
  commanderLegal: true,
  gameChanger: false,
  layout: 'normal',
  power: '0',
  toughness: '1',
  powerNumeric: 0,
  toughnessNumeric: 1,
  loyalty: null,
  defense: null,
};

const CARD_DELVER: IndexedCardInput = {
  id: 'card-delver',
  oracleId: 'oracle-delver',
  name: 'Delver of Secrets // Insectile Aberration',
  manaCost: null,
  manaValue: 1,
  typeLine: null,
  oracleText: null,
  colors: ['U'],
  colorIdentity: ['U'],
  keywords: [],
  commanderLegal: false,
  gameChanger: false,
  layout: 'transform',
  power: null,
  toughness: null,
  powerNumeric: null,
  toughnessNumeric: null,
  loyalty: null,
  defense: null,
};

const CARD_TARMOGOYF: IndexedCardInput = {
  id: 'card-tarmogoyf',
  oracleId: 'oracle-tarmogoyf',
  name: 'Tarmogoyf',
  manaCost: '{1}{G}',
  manaValue: 2,
  typeLine: 'Creature — Lhurgoyf',
  oracleText: 'Tarmogoyf’s power is equal to the number of card types among all graveyards.',
  colors: ['G'],
  colorIdentity: ['G'],
  keywords: [],
  commanderLegal: true,
  gameChanger: false,
  layout: 'normal',
  power: '*',
  toughness: '1+*',
  powerNumeric: null,
  toughnessNumeric: null,
  loyalty: null,
  defense: null,
};

const FACES: readonly IndexedFaceWithCard[] = [
  {
    cardId: 'card-delver',
    faceIndex: 0,
    name: 'Delver of Secrets',
    typeLine: 'Creature — Human Insect',
    oracleText: 'At the beginning of your upkeep, look at the top card of your library.',
    power: '1',
    toughness: '1',
    powerNumeric: 1,
    toughnessNumeric: 1,
  },
  {
    cardId: 'card-delver',
    faceIndex: 1,
    name: 'Insectile Aberration',
    typeLine: 'Creature — Human Insect',
    oracleText: 'Flying',
    power: '3',
    toughness: '2',
    powerNumeric: 3,
    toughnessNumeric: 2,
  },
];

const PRINTINGS: readonly IndexedPrinting[] = [
  {
    cardId: 'card-sol-ring',
    setCode: 'cmr',
    setName: 'Commander Legends',
    rarity: 'uncommon',
    releasedAt: '2020-11-20',
  },
  {
    cardId: 'card-sol-ring',
    setCode: 'lea',
    setName: 'Limited Edition Alpha',
    rarity: 'rare',
    releasedAt: '1993-08-05',
  },
  {
    cardId: 'card-birds',
    setCode: 'm10',
    setName: 'Magic 2010',
    rarity: 'rare',
    releasedAt: '2009-07-17',
  },
  {
    cardId: 'card-delver',
    setCode: 'isd',
    setName: 'Innistrad',
    rarity: 'common',
    releasedAt: '2011-09-30',
  },
  {
    cardId: 'card-tarmogoyf',
    setCode: 'fut',
    setName: 'Future Sight',
    rarity: 'rare',
    releasedAt: '2007-05-04',
  },
];

const LOCATIONS = [
  { id: 'binder-a', name: 'Binder A', parentId: null },
  { id: 'box-in-a', name: 'Box in A', parentId: 'binder-a' },
  { id: 'binder-b', name: 'Binder B', parentId: null },
];

const COPIES: readonly IndexedCopy[] = [
  {
    id: 'copy-1',
    cardId: 'card-sol-ring',
    locationId: 'binder-a',
    finish: 'nonfoil',
    condition: 'NM',
    language: 'en',
    proxy: false,
  },
  {
    id: 'copy-2',
    cardId: 'card-sol-ring',
    locationId: 'box-in-a',
    finish: 'foil',
    condition: 'LP',
    language: 'ja',
    proxy: false,
  },
  {
    id: 'copy-3',
    cardId: 'card-birds',
    locationId: 'binder-b',
    finish: 'nonfoil',
    condition: 'NM',
    language: 'en',
    proxy: false,
  },
  {
    id: 'copy-4',
    cardId: 'card-delver',
    locationId: 'binder-b',
    finish: null,
    condition: null,
    language: 'en',
    proxy: true,
  },
];

function makeIndex(): CatalogIndex {
  return buildCatalogIndex(
    [CARD_SOL_RING, CARD_BIRDS, CARD_DELVER, CARD_TARMOGOYF],
    FACES,
    PRINTINGS,
    COPIES,
    LOCATIONS,
  );
}

function filters(patch: Partial<CatalogSearchFilters> = {}): CatalogSearchFilters {
  return { ...defaultSearchFilters(), ...patch };
}

function names(index: CatalogIndex, patch: Partial<CatalogSearchFilters> = {}): string[] {
  const result = searchCatalogIndex(index, filters(patch));
  return result.ids.map((id) => index.cardsById.get(id)?.name ?? id);
}

describe('searchCatalogIndex', () => {
  it('matches Card names and face oracle text', () => {
    const index = makeIndex();

    expect(names(index, { q: 'delver' })).toEqual(['Delver of Secrets // Insectile Aberration']);
    expect(names(index, { q: 'insectile' })).toEqual(['Delver of Secrets // Insectile Aberration']);
    expect(names(index, { q: 'graveyards' })).toEqual(['Tarmogoyf']);
  });

  it('applies the catalog filters', () => {
    const index = makeIndex();

    expect(names(index, { typeLine: 'creature' })).toEqual([
      'Birds of Paradise',
      'Delver of Secrets // Insectile Aberration',
      'Tarmogoyf',
    ]);
    expect(names(index, { colors: ['C'] })).toEqual(['Sol Ring']);
    expect(names(index, { colors: ['G'] })).toEqual(['Birds of Paradise', 'Tarmogoyf']);
    expect(names(index, { manaValueMin: 2, manaValueMax: 2 })).toEqual(['Tarmogoyf']);
    expect(names(index, { sets: ['fut'] })).toEqual(['Tarmogoyf']);
    expect(names(index, { rarities: ['uncommon'] })).toEqual(['Sol Ring']);
    expect(names(index, { commanderLegal: true })).toEqual([
      'Birds of Paradise',
      'Sol Ring',
      'Tarmogoyf',
    ]);
    expect(names(index, { keywords: ['Flying'] })).toEqual(['Birds of Paradise']);
    expect(names(index, { powerMin: 1, powerMax: 3 })).toEqual([
      'Delver of Secrets // Insectile Aberration',
    ]);
    expect(names(index, { powerText: '*' })).toEqual(['Tarmogoyf']);
  });

  it('separates Catalog and Collection scope and applies Copy filters', () => {
    const index = makeIndex();

    expect(searchCatalogIndex(index, filters({ scope: 'collection' })).total).toBe(3);
    expect(names(index, { owned: false })).toEqual(['Tarmogoyf']);
    expect(names(index, { scope: 'collection', locations: ['binder-a'] })).toEqual(['Sol Ring']);
    expect(names(index, { scope: 'collection', finishes: ['foil'] })).toEqual(['Sol Ring']);
    expect(names(index, { scope: 'collection', conditions: ['LP'] })).toEqual(['Sol Ring']);
    expect(names(index, { scope: 'collection', languages: ['JA'] })).toEqual(['Sol Ring']);
    expect(names(index, { scope: 'collection', proxy: true })).toEqual([
      'Delver of Secrets // Insectile Aberration',
    ]);
  });

  it('returns facets for the filtered set', () => {
    const index = makeIndex();
    const result = searchCatalogIndex(index, filters({ scope: 'collection' }));

    expect(result.facets.sets.map((set) => set.value)).toEqual(['cmr', 'isd', 'lea', 'm10']);
    expect(result.facets.rarities.map((rarity) => rarity.value)).toEqual([
      'rare',
      'common',
      'uncommon',
    ]);
    expect(result.facets.colors).toEqual([
      { value: 'C', label: 'C', count: 1 },
      { value: 'G', label: 'G', count: 1 },
      { value: 'U', label: 'U', count: 1 },
    ]);
    expect(result.facets.keywords.map((keyword) => keyword.value)).toEqual(['Flying']);
    expect(result.facets.finishes.map((finish) => finish.value)).toEqual(['nonfoil', 'foil']);
    expect(result.facets.conditions.map((condition) => condition.value)).toEqual(['NM', 'LP']);
    expect(result.facets.languages.map((language) => language.value)).toEqual(['en', 'ja']);
    expect(result.facets.locations.map((location) => location.value)).toEqual([
      'binder-b',
      'binder-a',
      'box-in-a',
    ]);
  });

  it('sorts and paginates after filtering', () => {
    const index = makeIndex();

    expect(names(index, { sort: 'release_date', direction: 'desc' })).toEqual([
      'Sol Ring',
      'Delver of Secrets // Insectile Aberration',
      'Birds of Paradise',
      'Tarmogoyf',
    ]);
    expect(names(index, { sort: 'rarity', direction: 'desc' })).toEqual([
      'Birds of Paradise',
      'Sol Ring',
      'Tarmogoyf',
      'Delver of Secrets // Insectile Aberration',
    ]);

    const firstPage = searchCatalogIndex(index, filters({ pageSize: 2, page: 1 }));
    const secondPage = searchCatalogIndex(index, filters({ pageSize: 2, page: 2 }));

    expect(firstPage.ids).toHaveLength(2);
    expect(secondPage.ids).toHaveLength(2);
    expect(secondPage.total).toBe(4);
  });
});

describe('searchCatalogPalette', () => {
  it('returns matching Cards and their physical copies', () => {
    const index = makeIndex();
    const result = searchCatalogPalette(index, 'sol');

    expect(result.cards).toEqual([
      {
        id: 'card-sol-ring',
        name: 'Sol Ring',
        typeLine: 'Artifact',
        ownedCopies: 2,
      },
    ]);
    expect(result.copies.map((copy) => copy.id)).toEqual(['copy-1', 'copy-2']);
    expect(result.copies[1]).toMatchObject({
      cardName: 'Sol Ring',
      locationName: 'Box in A',
      finish: 'foil',
      condition: 'LP',
    });
  });

  it('ranks exact and prefix name matches before body text matches', () => {
    const index = makeIndex();
    const result = searchCatalogPalette(index, 'delver');

    expect(result.cards.map((card) => card.name)).toEqual([
      'Delver of Secrets // Insectile Aberration',
    ]);
  });

  it('returns nothing for a blank query and respects the limit', () => {
    const index = makeIndex();

    expect(searchCatalogPalette(index, '   ')).toEqual({ cards: [], copies: [] });
    expect(searchCatalogPalette(index, 'creature', 1).cards).toHaveLength(1);
    expect(searchCatalogPalette(index, 'tarmogoyf', 1).copies).toHaveLength(0);
  });
});
