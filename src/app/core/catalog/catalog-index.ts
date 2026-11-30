import type {
  CardCondition,
  CardFinish,
  CatalogFacets,
  CatalogSearchFilters,
  FacetValue,
  LocationOption,
} from './catalog-search.service';

/**
 * In-memory catalog index.
 *
 * The database still owns the canonical Card and Printing rows, but broad filtering, sorting,
 * and facet counting run in the browser. A narrow search against the server used to spend its
 * whole budget grouping an unfiltered catalog; doing that work once on the device keeps the
 * backend to simple, index-friendly page reads.
 */

/** A Card as fetched for the browser index, without the derived search fields. */
export interface IndexedCardInput {
  readonly id: string;
  readonly oracleId: string;
  readonly name: string;
  readonly manaCost: string | null;
  readonly manaValue: number | null;
  readonly typeLine: string | null;
  readonly oracleText: string | null;
  readonly colors: readonly string[];
  readonly colorIdentity: readonly string[];
  readonly keywords: readonly string[];
  readonly commanderLegal: boolean;
  readonly gameChanger: boolean;
  readonly layout: string | null;
  readonly power: string | null;
  readonly toughness: string | null;
  readonly powerNumeric: number | null;
  readonly toughnessNumeric: number | null;
  readonly loyalty: string | null;
  readonly defense: string | null;
}

/** Per-face data needed to match and display multi-face Cards in the browser. */
export interface IndexedFace {
  readonly faceIndex: number;
  readonly name: string;
  readonly typeLine: string | null;
  readonly oracleText: string | null;
  readonly power: string | null;
  readonly toughness: string | null;
  readonly powerNumeric: number | null;
  readonly toughnessNumeric: number | null;
}

export type IndexedFaceWithCard = IndexedFace & { readonly cardId: string };

export interface IndexedSet {
  readonly code: string;
  readonly name: string | null;
}

/** The subset of a Printing the browser needs for set, rarity, and release-date work. */
export interface IndexedPrinting {
  readonly cardId: string;
  readonly setCode: string;
  readonly setName: string | null;
  readonly rarity: string;
  readonly releasedAt: string | null;
}

/** One active Card Copy owned by the signed-in User. */
export interface IndexedCopy {
  readonly id: string;
  readonly cardId: string;
  readonly locationId: string;
  readonly finish: CardFinish | null;
  readonly condition: CardCondition | null;
  readonly language: string | null;
  readonly proxy: boolean;
}

/** A Card plus the fields derived from its faces and Printings. */
export interface IndexedCard extends IndexedCardInput {
  readonly faces: readonly IndexedFace[];
  readonly searchText: string;
  readonly sets: readonly IndexedSet[];
  readonly rarities: readonly string[];
  readonly latestRelease: string | null;
  readonly rarityRank: number;
}

export interface CatalogIndex {
  readonly cards: readonly IndexedCard[];
  readonly cardsById: ReadonlyMap<string, IndexedCard>;
  readonly copiesByCard: ReadonlyMap<string, readonly IndexedCopy[]>;
  readonly ownedByCard: ReadonlyMap<string, number>;
  readonly locations: readonly LocationOption[];
}

export interface CatalogIndexResult {
  /** Card ids for the requested page, already sorted. */
  readonly ids: readonly string[];
  readonly total: number;
  readonly facets: CatalogFacets;
}

/** A Card match shown by the command palette. */
export interface PaletteCardHit {
  readonly id: string;
  readonly name: string;
  readonly typeLine: string | null;
  readonly ownedCopies: number;
}

/** One specific Card Copy match shown by the command palette. */
export interface PaletteCopyHit {
  readonly id: string;
  readonly cardId: string;
  readonly cardName: string;
  readonly locationName: string | null;
  readonly finish: CardFinish | null;
  readonly condition: CardCondition | null;
  readonly language: string | null;
  readonly proxy: boolean;
}

export interface CatalogPaletteResult {
  readonly cards: PaletteCardHit[];
  readonly copies: PaletteCopyHit[];
}

const EMPTY_FACETS: CatalogFacets = {
  sets: [],
  rarities: [],
  colors: [],
  keywords: [],
  finishes: [],
  conditions: [],
  languages: [],
  locations: [],
};

const RARITY_RANK: Readonly<Record<string, number>> = {
  mythic: 4,
  rare: 3,
  uncommon: 2,
  common: 1,
};

/**
 * Joins Cards, faces, Printings, active Card Copies, and Locations into the index the search
 * page queries. Cards are the outer list, so a Card with no Printing or Copy still appears.
 */
export function buildCatalogIndex(
  cards: readonly IndexedCardInput[],
  faces: readonly IndexedFaceWithCard[],
  printings: readonly IndexedPrinting[],
  copies: readonly IndexedCopy[],
  locations: readonly LocationOption[],
): CatalogIndex {
  const facesByCard = new Map<string, IndexedFace[]>();
  for (const face of faces) {
    const list = facesByCard.get(face.cardId);
    if (list === undefined) {
      facesByCard.set(face.cardId, [face]);
    } else {
      list.push(face);
    }
  }

  interface PrintingSummary {
    sets: Map<string, string | null>;
    rarities: Set<string>;
    latestRelease: string | null;
    rarityRank: number;
  }

  const printingByCard = new Map<string, PrintingSummary>();
  for (const printing of printings) {
    let summary = printingByCard.get(printing.cardId);
    if (summary === undefined) {
      summary = { sets: new Map(), rarities: new Set(), latestRelease: null, rarityRank: 0 };
      printingByCard.set(printing.cardId, summary);
    }

    if (!summary.sets.has(printing.setCode)) {
      summary.sets.set(printing.setCode, printing.setName);
    }
    summary.rarities.add(printing.rarity);
    if (
      printing.releasedAt !== null &&
      (summary.latestRelease === null || printing.releasedAt > summary.latestRelease)
    ) {
      summary.latestRelease = printing.releasedAt;
    }
    summary.rarityRank = Math.max(summary.rarityRank, RARITY_RANK[printing.rarity] ?? 0);
  }

  const indexedCards: IndexedCard[] = cards.map((card) => {
    const cardFaces = (facesByCard.get(card.id) ?? []).sort(
      (left, right) => left.faceIndex - right.faceIndex,
    );
    const summary = printingByCard.get(card.id);
    const searchText = [
      card.name,
      card.typeLine,
      card.oracleText,
      ...cardFaces.flatMap((face) => [face.name, face.typeLine, face.oracleText]),
    ]
      .filter((part): part is string => part !== null)
      .join(' ')
      .toLowerCase();

    return {
      ...card,
      faces: cardFaces,
      searchText,
      sets:
        summary === undefined
          ? []
          : [...summary.sets.entries()]
              .map(([code, name]) => ({ code, name }))
              .sort((left, right) => left.code.localeCompare(right.code)),
      rarities: summary === undefined ? [] : [...summary.rarities].sort(),
      latestRelease: summary?.latestRelease ?? null,
      rarityRank: summary?.rarityRank ?? 0,
    };
  });

  const copiesByCard = new Map<string, IndexedCopy[]>();
  for (const copy of copies) {
    const list = copiesByCard.get(copy.cardId);
    if (list === undefined) {
      copiesByCard.set(copy.cardId, [copy]);
    } else {
      list.push(copy);
    }
  }

  return {
    cards: indexedCards,
    cardsById: new Map(indexedCards.map((card) => [card.id, card])),
    copiesByCard,
    ownedByCard: new Map([...copiesByCard].map(([cardId, list]) => [cardId, list.length])),
    locations,
  };
}

/**
 * Filters and sorts the index, returning the page's Card ids plus facet counts for the whole
 * filtered set. Mirrors `search_catalog()` so the two paths agree on filter meaning.
 */
export function searchCatalogIndex(
  index: CatalogIndex,
  filters: CatalogSearchFilters,
): CatalogIndexResult {
  const page = Math.max(1, Math.trunc(filters.page));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(filters.pageSize)));
  const terms = queryTerms(filters.q);
  const typeLine = filters.typeLine.trim().toLowerCase();
  const colors = filters.colors.map((color) => color.toUpperCase());
  const sets = new Set(filters.sets.map((set) => set.toLowerCase()));
  const rarities = new Set(filters.rarities.map((rarity) => rarity.toLowerCase()));
  const keywords = filters.keywords.map((keyword) => keyword.toLowerCase());
  const copyLocations = expandLocations(index.locations, filters.locations);
  const matchingCopies = matchingCopiesByCard(index, filters, copyLocations);

  const filtered = index.cards.filter((card) => {
    if (!matchesTerms(card.searchText, terms)) return false;
    if (!matchesTypeLine(card, typeLine)) return false;
    if (!matchesColors(card, colors)) return false;
    if (!matchesManaValue(card, filters.manaValueMin, filters.manaValueMax)) return false;
    if (sets.size > 0 && !card.sets.some((set) => sets.has(set.code))) return false;
    if (rarities.size > 0 && !card.rarities.some((rarity) => rarities.has(rarity))) return false;
    if (filters.commanderLegal && !card.commanderLegal) return false;
    if (
      keywords.length > 0 &&
      !card.keywords.some((keyword) => keywords.includes(keyword.toLowerCase()))
    ) {
      return false;
    }
    if (!matchesPower(card, filters.powerMin, filters.powerMax)) return false;
    if (!matchesToughness(card, filters.toughnessMin, filters.toughnessMax)) return false;
    if (
      !matchesExact(
        card.power,
        card.faces.map((face) => face.power),
        filters.powerText,
      )
    ) {
      return false;
    }
    if (
      !matchesExact(
        card.toughness,
        card.faces.map((face) => face.toughness),
        filters.toughnessText,
      )
    ) {
      return false;
    }

    const hasMatchingCopy = matchingCopies.has(card.id);
    if (filters.scope === 'collection' && !hasMatchingCopy) return false;
    if (filters.owned !== null && filters.owned !== hasMatchingCopy) return false;

    return true;
  });

  const sorted = [...filtered].sort((left, right) =>
    compareCards(left, right, filters.sort, filters.direction),
  );
  const offset = (page - 1) * pageSize;

  return {
    ids: sorted.slice(offset, offset + pageSize).map((card) => card.id),
    total: filtered.length,
    facets: buildFacets(filtered, matchingCopies, index.locations),
  };
}

/**
 * Searches the same browser index for the command palette. Cards match by name, type, or text;
 * copies surface the physical items behind the matching Cards. No server filtering is involved.
 */
export function searchCatalogPalette(
  index: CatalogIndex,
  query: string,
  limit = 8,
): CatalogPaletteResult {
  const terms = queryTerms(query);
  if (terms.length === 0) return { cards: [], copies: [] };

  const matched = index.cards.filter((card) => matchesTerms(card.searchText, terms));
  const ranked = [...matched].sort((left, right) => {
    const rank = paletteRank(left, terms) - paletteRank(right, terms);
    return rank || left.name.toLowerCase().localeCompare(right.name.toLowerCase());
  });

  const cards = ranked.slice(0, limit).map((card) => ({
    id: card.id,
    name: card.name,
    typeLine: card.typeLine,
    ownedCopies: index.ownedByCard.get(card.id) ?? 0,
  }));

  const locationNames = new Map(index.locations.map((location) => [location.id, location.name]));
  const copies: PaletteCopyHit[] = [];
  for (const card of ranked) {
    if (copies.length >= limit) break;
    for (const copy of index.copiesByCard.get(card.id) ?? []) {
      if (copies.length >= limit) break;
      copies.push({
        id: copy.id,
        cardId: copy.cardId,
        cardName: card.name,
        locationName: locationNames.get(copy.locationId) ?? null,
        finish: copy.finish,
        condition: copy.condition,
        language: copy.language,
        proxy: copy.proxy,
      });
    }
  }

  return { cards, copies };
}

function paletteRank(card: IndexedCard, terms: readonly string[]): number {
  const name = card.name.toLowerCase();
  const query = terms.join(' ');
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (terms.every((term) => name.includes(term))) return 2;
  return 3;
}

interface CopyFilterValues {
  readonly locations: ReadonlySet<string> | null;
  readonly finishes: ReadonlySet<string>;
  readonly conditions: ReadonlySet<string>;
  readonly languages: ReadonlySet<string>;
  readonly proxy: boolean | null;
}

function matchingCopiesByCard(
  index: CatalogIndex,
  filters: CatalogSearchFilters,
  locations: ReadonlySet<string> | null,
): ReadonlyMap<string, readonly IndexedCopy[]> {
  const values: CopyFilterValues = {
    locations,
    finishes: new Set(filters.finishes),
    conditions: new Set(filters.conditions),
    languages: new Set(filters.languages.map((language) => language.toLowerCase())),
    proxy: filters.proxy,
  };

  const result = new Map<string, IndexedCopy[]>();
  for (const copies of index.copiesByCard.values()) {
    for (const copy of copies) {
      if (!copyMatches(copy, values)) continue;
      const list = result.get(copy.cardId);
      if (list === undefined) {
        result.set(copy.cardId, [copy]);
      } else {
        list.push(copy);
      }
    }
  }

  return result;
}

function copyMatches(copy: IndexedCopy, values: CopyFilterValues): boolean {
  if (values.locations !== null && !values.locations.has(copy.locationId)) return false;
  if (values.finishes.size > 0 && (copy.finish === null || !values.finishes.has(copy.finish))) {
    return false;
  }
  if (
    values.conditions.size > 0 &&
    (copy.condition === null || !values.conditions.has(copy.condition))
  ) {
    return false;
  }
  if (
    values.languages.size > 0 &&
    (copy.language === null || !values.languages.has(copy.language.toLowerCase()))
  ) {
    return false;
  }
  if (values.proxy !== null && copy.proxy !== values.proxy) return false;
  return true;
}

/** Expands the selected Locations to their whole child subtree, matching the database. */
export function expandLocations(
  locations: readonly LocationOption[],
  selected: readonly string[],
): ReadonlySet<string> | null {
  if (selected.length === 0) return null;

  const children = new Map<string, string[]>();
  for (const location of locations) {
    if (location.parentId === null) continue;
    const list = children.get(location.parentId);
    if (list === undefined) {
      children.set(location.parentId, [location.id]);
    } else {
      list.push(location.id);
    }
  }

  const result = new Set<string>();
  const queue = [...selected];
  while (queue.length > 0) {
    const id = queue.pop();
    if (id === undefined || result.has(id)) continue;
    result.add(id);
    queue.push(...(children.get(id) ?? []));
  }

  return result;
}

function queryTerms(query: string): string[] {
  const matches = query.toLowerCase().match(/"[^"]+"|\S+/g) ?? [];
  return matches.map((term) => term.replace(/^"|"$/g, '')).filter((term) => term.length > 0);
}

function matchesTerms(text: string, terms: readonly string[]): boolean {
  return terms.every((term) => termVariants(term).some((variant) => text.includes(variant)));
}

/**
 * Small, deliberately conservative stemmer for the browser path. The database uses Postgres
 * full-text search; here a trailing plural or verb ending is enough to make the common
 * "bolts" / "bolt" case behave the same way without shipping a dictionary.
 */
function termVariants(term: string): readonly string[] {
  const variants = [term];
  if (term.endsWith('ies') && term.length > 4) variants.push(`${term.slice(0, -3)}y`);
  if (term.endsWith('es') && term.length > 3) variants.push(term.slice(0, -2));
  if (term.endsWith('s') && term.length > 2) variants.push(term.slice(0, -1));
  if (term.endsWith('ing') && term.length > 5) variants.push(term.slice(0, -3));
  if (term.endsWith('ed') && term.length > 4) variants.push(term.slice(0, -2));
  return variants;
}

function matchesTypeLine(card: IndexedCard, typeLine: string): boolean {
  if (typeLine.length === 0) return true;
  if ((card.typeLine ?? '').toLowerCase().includes(typeLine)) return true;
  return card.faces.some((face) => (face.typeLine ?? '').toLowerCase().includes(typeLine));
}

function matchesColors(card: IndexedCard, colors: readonly string[]): boolean {
  if (colors.length === 0) return true;

  const colorIdentity = card.colorIdentity.map((color) => color.toUpperCase());
  const wantsColorless = colors.includes('C');
  const wanted = colors.filter((color) => color !== 'C');

  if (wantsColorless && wanted.length > 0) return false;
  if (wantsColorless) return colorIdentity.length === 0;
  return wanted.every((color) => colorIdentity.includes(color));
}

function matchesManaValue(card: IndexedCard, min: number | null, max: number | null): boolean {
  if (min === null && max === null) return true;
  if (card.manaValue === null) return false;
  return (min === null || card.manaValue >= min) && (max === null || card.manaValue <= max);
}

function matchesPower(card: IndexedCard, min: number | null, max: number | null): boolean {
  if (min === null && max === null) return true;
  return [card.powerNumeric, ...card.faces.map((face) => face.powerNumeric)].some(
    (value) => value !== null && (min === null || value >= min) && (max === null || value <= max),
  );
}

function matchesToughness(card: IndexedCard, min: number | null, max: number | null): boolean {
  if (min === null && max === null) return true;
  return [card.toughnessNumeric, ...card.faces.map((face) => face.toughnessNumeric)].some(
    (value) => value !== null && (min === null || value >= min) && (max === null || value <= max),
  );
}

function matchesExact(
  value: string | null,
  faceValues: readonly (string | null)[],
  expected: string,
): boolean {
  const target = expected.trim().toLowerCase();
  if (target.length === 0) return true;
  if ((value ?? '').toLowerCase() === target) return true;
  return faceValues.some((faceValue) => (faceValue ?? '').toLowerCase() === target);
}

function compareCards(
  left: IndexedCard,
  right: IndexedCard,
  sort: CatalogSearchFilters['sort'],
  direction: CatalogSearchFilters['direction'],
): number {
  const comparison = compareBySort(left, right, sort);
  if (comparison !== 0) {
    if (comparison === 'left-null') return 1;
    if (comparison === 'right-null') return -1;
    return direction === 'asc' ? comparison : -comparison;
  }

  const name = left.name.toLowerCase().localeCompare(right.name.toLowerCase());
  if (name !== 0) return name;
  return left.id.localeCompare(right.id);
}

type SortComparison = number | 'left-null' | 'right-null';

function compareBySort(
  left: IndexedCard,
  right: IndexedCard,
  sort: CatalogSearchFilters['sort'],
): SortComparison {
  switch (sort) {
    case 'name':
      return left.name.toLowerCase().localeCompare(right.name.toLowerCase());
    case 'mana_value':
      return compareNullable(left.manaValue, right.manaValue);
    case 'color':
      return left.colorIdentity.join('').localeCompare(right.colorIdentity.join(''));
    case 'rarity':
      return left.rarityRank - right.rarityRank;
    case 'release_date':
      return compareNullable(left.latestRelease, right.latestRelease);
  }
}

function compareNullable<T extends number | string>(
  left: T | null,
  right: T | null,
): SortComparison {
  if (left === null && right === null) return 0;
  if (left === null) return 'left-null';
  if (right === null) return 'right-null';
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function buildFacets(
  cards: readonly IndexedCard[],
  matchingCopies: ReadonlyMap<string, readonly IndexedCopy[]>,
  locations: readonly LocationOption[],
): CatalogFacets {
  if (cards.length === 0) return EMPTY_FACETS;

  const sets = new Map<string, { label: string | null; cards: Set<string> }>();
  const rarities = new Map<string, Set<string>>();
  const colors = new Map<string, number>();
  const keywords = new Map<string, number>();
  const finishes = new Map<string, Set<string>>();
  const conditions = new Map<string, Set<string>>();
  const languages = new Map<string, Set<string>>();
  const locationCounts = new Map<string, Set<string>>();
  const locationNames = new Map(locations.map((location) => [location.id, location.name]));

  for (const card of cards) {
    for (const set of card.sets) {
      const entry = sets.get(set.code);
      if (entry === undefined) {
        sets.set(set.code, { label: set.name, cards: new Set([card.id]) });
      } else {
        entry.cards.add(card.id);
      }
    }

    for (const rarity of card.rarities) {
      addToSetMap(rarities, rarity, card.id);
    }

    const identity = card.colorIdentity.length === 0 ? ['C'] : card.colorIdentity;
    for (const color of identity) {
      colors.set(color, (colors.get(color) ?? 0) + 1);
    }

    for (const keyword of new Set(card.keywords)) {
      keywords.set(keyword, (keywords.get(keyword) ?? 0) + 1);
    }

    for (const copy of matchingCopies.get(card.id) ?? []) {
      if (copy.finish !== null) addToSetMap(finishes, copy.finish, card.id);
      if (copy.condition !== null) addToSetMap(conditions, copy.condition, card.id);
      if (copy.language !== null) addToSetMap(languages, copy.language.toLowerCase(), card.id);
      addToSetMap(locationCounts, copy.locationId, card.id);
    }
  }

  return {
    sets: facetValues(sets, 30),
    rarities: setMapValues(rarities),
    colors: [...colors.entries()]
      .map(([value, count]) => ({ value, label: value, count }))
      .sort((left, right) => left.value.localeCompare(right.value)),
    keywords: sortedCounts(keywords, 30),
    finishes: setMapValues(finishes),
    conditions: setMapValues(conditions),
    languages: setMapValues(languages),
    locations: [...locationCounts.entries()]
      .map(([value, cardIds]) => ({
        value,
        label: locationNames.get(value) ?? null,
        count: cardIds.size,
      }))
      .sort(
        (left, right) =>
          right.count - left.count || (left.label ?? '').localeCompare(right.label ?? ''),
      )
      .slice(0, 30),
  };
}

function addToSetMap(map: Map<string, Set<string>>, key: string, cardId: string): void {
  const set = map.get(key);
  if (set === undefined) {
    map.set(key, new Set([cardId]));
  } else {
    set.add(cardId);
  }
}

function facetValues(
  map: ReadonlyMap<string, { label: string | null; cards: Set<string> }>,
  limit: number,
): FacetValue[] {
  return [...map.entries()]
    .map(([value, entry]) => ({ value, label: entry.label, count: entry.cards.size }))
    .sort(compareFacetValues)
    .slice(0, limit);
}

function setMapValues(map: ReadonlyMap<string, Set<string>>): FacetValue[] {
  return [...map.entries()]
    .map(([value, cardIds]) => ({ value, label: value, count: cardIds.size }))
    .sort(compareFacetValues);
}

function sortedCounts(map: ReadonlyMap<string, number>, limit: number): FacetValue[] {
  return [...map.entries()]
    .map(([value, count]) => ({ value, label: value, count }))
    .sort(compareFacetValues)
    .slice(0, limit);
}

function compareFacetValues(left: FacetValue, right: FacetValue): number {
  return right.count - left.count || left.value.localeCompare(right.value);
}
