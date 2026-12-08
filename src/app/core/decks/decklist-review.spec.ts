import {
  CatalogIndex,
  IndexedCardInput,
  IndexedCopy,
  IndexedFaceWithCard,
  IndexedPrinting,
  buildCatalogIndex,
} from '../catalog/catalog-index';
import { reviewDecklist } from './decklist-review';

function makeCard(overrides: Partial<IndexedCardInput> & Pick<IndexedCardInput, 'id' | 'name'>) {
  return {
    oracleId: `oracle-${overrides.id}`,
    manaCost: null,
    manaValue: null,
    typeLine: 'Artifact',
    oracleText: null,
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
    ...overrides,
  } satisfies IndexedCardInput;
}

function makeCopy(
  overrides: Partial<IndexedCopy> & Pick<IndexedCopy, 'id' | 'cardId'>,
): IndexedCopy {
  return {
    locationId: 'shelf',
    finish: 'nonfoil',
    condition: 'NM',
    language: 'en',
    proxy: false,
    ...overrides,
  };
}

function makePrinting(
  overrides: Partial<IndexedPrinting> & Pick<IndexedPrinting, 'cardId' | 'setCode'>,
): IndexedPrinting {
  return {
    setName: null,
    rarity: 'common',
    releasedAt: '2020-01-01',
    ...overrides,
  };
}

const SOL_RING = makeCard({ id: 'sol-ring', name: 'Sol Ring' });
const BIRDS = makeCard({ id: 'birds', name: 'Birds of Paradise' });
const DELVER = makeCard({
  id: 'delver',
  name: 'Delver of Secrets // Insectile Aberration',
  layout: 'transform',
  typeLine: null,
});
const FOREST_A = makeCard({ id: 'forest-a', name: 'Forest' });
const FOREST_B = makeCard({ id: 'forest-b', name: 'Forest', oracleId: 'oracle-forest-b' });

const FACES: readonly IndexedFaceWithCard[] = [
  {
    cardId: 'delver',
    faceIndex: 0,
    name: 'Delver of Secrets',
    typeLine: 'Creature — Human Insect',
    oracleText: null,
    power: '1',
    toughness: '1',
    powerNumeric: 1,
    toughnessNumeric: 1,
  },
  {
    cardId: 'delver',
    faceIndex: 1,
    name: 'Insectile Aberration',
    typeLine: 'Creature — Human Insect',
    oracleText: null,
    power: '3',
    toughness: '2',
    powerNumeric: 3,
    toughnessNumeric: 2,
  },
];

const PRINTINGS: readonly IndexedPrinting[] = [
  makePrinting({ cardId: 'sol-ring', setCode: 'cmr' }),
  makePrinting({ cardId: 'birds', setCode: 'm10' }),
  makePrinting({ cardId: 'delver', setCode: 'isd' }),
  makePrinting({ cardId: 'forest-a', setCode: 'leb' }),
  makePrinting({ cardId: 'forest-b', setCode: 'unf' }),
];

function makeIndex(copies: readonly IndexedCopy[] = []): CatalogIndex {
  return buildCatalogIndex(
    [SOL_RING, BIRDS, DELVER, FOREST_A, FOREST_B],
    FACES,
    PRINTINGS,
    copies,
    [],
  );
}

describe('reviewDecklist', () => {
  it('treats every section header as mainboard and resolves exact Card names', () => {
    const review = reviewDecklist(
      ['Commander', '1 Sol Ring (CMR) 1', 'Sideboard', '4 birds of paradise'].join('\n'),
      makeIndex(),
      new Set(),
    );

    expect(review.lines).toHaveLength(2);
    expect(review.lines[0]).toMatchObject({
      quantity: 1,
      name: 'Sol Ring',
      setCode: 'cmr',
      collectorNumber: '1',
      status: 'unowned',
      cardId: 'sol-ring',
    });
    expect(review.lines[1]).toMatchObject({
      quantity: 4,
      name: 'birds of paradise',
      status: 'unowned',
      cardId: 'birds',
    });
  });

  it('resolves a Card from either face name when the full name is not pasted', () => {
    const [line] = reviewDecklist(
      '1 Delver of Secrets',
      makeIndex([makeCopy({ id: 'copy-delver', cardId: 'delver' })]),
      new Set(),
    ).lines;

    expect(line.cardId).toBe('delver');
    expect(line.status).toBe('covered');
  });

  it('reports unreadable and unresolved lines without dropping them', () => {
    const review = reviewDecklist(
      ['4 (CMR) 1', '1 Mystery Card'].join('\n'),
      makeIndex(),
      new Set(),
    );

    expect(review.lines.map((line) => line.status)).toEqual(['unreadable', 'unresolved']);
    expect(review.totals.unreadableLines).toBe(1);
    expect(review.totals.unresolvedLines).toBe(1);
    expect(review.lines[0].warning).toContain('no Card name');
    expect(review.lines[0].name).toBeNull();
    expect(review.lines[0].quantity).toBe(4);
  });

  it('reports ambiguous names with their candidate Cards, and narrows by set', () => {
    const ambiguous = reviewDecklist('2 Forest', makeIndex(), new Set());
    expect(ambiguous.lines[0].status).toBe('ambiguous');
    expect(ambiguous.lines[0].candidates.map((candidate) => candidate.cardId)).toEqual([
      'forest-a',
      'forest-b',
    ]);

    const narrowed = reviewDecklist('2 Forest (UNF)', makeIndex(), new Set());
    expect(narrowed.lines[0].status).toBe('unowned');
    expect(narrowed.lines[0].cardId).toBe('forest-b');

    const wrongSet = reviewDecklist('2 Forest (ZZZ)', makeIndex(), new Set());
    expect(wrongSet.lines[0].status).toBe('unresolved');
  });

  it('marks covered, short, and unowned lines from owned copies', () => {
    const index = makeIndex([
      makeCopy({ id: 'copy-sol-1', cardId: 'sol-ring' }),
      makeCopy({ id: 'copy-sol-2', cardId: 'sol-ring' }),
      makeCopy({ id: 'copy-birds', cardId: 'birds' }),
    ]);

    const review = reviewDecklist(
      ['2 Sol Ring', '3 Birds of Paradise', '1 Delver of Secrets'].join('\n'),
      index,
      new Set(),
    );

    expect(review.lines.map((line) => line.status)).toEqual(['covered', 'short', 'unowned']);
    expect(review.lines[0]).toMatchObject({ ownedCopies: 2, availableCopies: 2, shortBy: 0 });
    expect(review.lines[1]).toMatchObject({ ownedCopies: 1, availableCopies: 1, shortBy: 2 });
    expect(review.totals).toMatchObject({
      totalQuantity: 6,
      coveredLines: 1,
      shortLines: 1,
      unownedLines: 1,
      unownedCopies: 1,
      shortCopies: 2,
      missingCopies: 3,
    });
  });

  it('counts copies already assigned to other Decks as unavailable', () => {
    const index = makeIndex([
      makeCopy({ id: 'copy-sol-1', cardId: 'sol-ring' }),
      makeCopy({ id: 'copy-sol-2', cardId: 'sol-ring', locationId: 'deck-other' }),
    ]);

    const review = reviewDecklist('2 Sol Ring', index, new Set(['deck-other']));

    expect(review.lines[0]).toMatchObject({
      ownedCopies: 2,
      assignedCopies: 1,
      availableCopies: 1,
      status: 'short',
      shortBy: 1,
    });
  });

  it('allocates repeated lines of the same Card against one pool of copies', () => {
    const index = makeIndex([makeCopy({ id: 'copy-sol', cardId: 'sol-ring' })]);

    const review = reviewDecklist(
      ['1 Sol Ring', 'Deck', '1 Sol Ring'].join('\n'),
      index,
      new Set(),
    );

    expect(review.lines.map((line) => line.status)).toEqual(['covered', 'short']);
    expect(review.lines[1].shortBy).toBe(1);
  });
});
