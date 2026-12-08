import type { CatalogIndex, IndexedCard } from '../catalog/catalog-index';
import { PlaintextEntry, parsePlaintext } from '../imports/plaintext';

/** How a pasted line stands against the browser catalog and the signed-in User's Collection. */
export type DecklistLineStatus =
  'covered' | 'short' | 'unowned' | 'ambiguous' | 'unresolved' | 'unreadable';

/** One Card that an ambiguous pasted name could mean. */
export interface DecklistCandidate {
  readonly cardId: string;
  readonly name: string;
  readonly setCodes: readonly string[];
}

/** One reviewed line from a pasted decklist; every line is kept, even when it cannot be read. */
export interface DecklistReviewLine {
  readonly sourceLine: number;
  /** The trimmed original line, so skipped lines can be shown and resolved later. */
  readonly sourceText: string;
  readonly quantity: number;
  readonly name: string | null;
  readonly setCode: string | null;
  readonly collectorNumber: string | null;
  readonly warning: string | null;
  readonly status: DecklistLineStatus;
  readonly cardId: string | null;
  readonly cardName: string | null;
  readonly ownedCopies: number;
  /** Copies of the Card currently sitting in any Deck that is not the one being planned. */
  readonly assignedCopies: number;
  /** Owned copies not already assigned to another Deck. */
  readonly availableCopies: number;
  readonly shortBy: number;
  readonly candidates: readonly DecklistCandidate[];
}

/** Review totals shown above the line list. Coverage is advisory and never blocks progress. */
export interface DecklistReviewTotals {
  readonly lineCount: number;
  /** Sum of parsed quantities across every line, including lines that did not resolve. */
  readonly totalQuantity: number;
  readonly coveredLines: number;
  readonly shortLines: number;
  readonly unownedLines: number;
  readonly ambiguousLines: number;
  readonly unresolvedLines: number;
  readonly unreadableLines: number;
  /** Copies on wholly unowned resolved lines. */
  readonly unownedCopies: number;
  /** Copies still missing on partially owned resolved lines. */
  readonly shortCopies: number;
  /** Every copy still needed after applying the User's free copies to resolved lines. */
  readonly missingCopies: number;
}

export interface DecklistReview {
  readonly lines: readonly DecklistReviewLine[];
  readonly totals: DecklistReviewTotals;
}

/**
 * Reviews a pasted plaintext decklist against the browser catalog index and the User's active
 * Card Copies. Section headers all count as mainboard; nothing here assigns Card Copies or
 * creates a Deck. Both are later, explicit steps.
 */
export function reviewDecklist(
  text: string,
  index: CatalogIndex,
  deckLocationIds: ReadonlySet<string>,
): DecklistReview {
  const cardsByName = cardsByExactName(index.cards);
  const availableByCard = new Map<string, number>();
  const lines: DecklistReviewLine[] = [];

  for (const entry of parsePlaintext(text)) {
    if (entry.query.name === null) {
      lines.push(makeLine(entry, { status: 'unreadable' }));
      continue;
    }

    const queryName = normalizeName(entry.query.name);
    const candidates = narrowCandidates(cardsByName.get(queryName) ?? [], entry.query.setCode);

    if (candidates.length === 0) {
      lines.push(makeLine(entry, { status: 'unresolved' }));
      continue;
    }

    if (candidates.length > 1) {
      lines.push(
        makeLine(entry, {
          status: 'ambiguous',
          candidates: candidates.map(candidateSummary),
        }),
      );
      continue;
    }

    const card = candidates[0];
    const ownedCopies = index.ownedByCard.get(card.id) ?? 0;
    const assignedCopies = (index.copiesByCard.get(card.id) ?? []).filter((copy) =>
      deckLocationIds.has(copy.locationId),
    ).length;
    const availableCopies = Math.max(0, ownedCopies - assignedCopies);
    const remaining = availableByCard.get(card.id) ?? availableCopies;
    const covered = Math.min(entry.quantity, remaining);
    availableByCard.set(card.id, remaining - covered);

    const shortBy = entry.quantity - covered;
    const status: DecklistLineStatus =
      ownedCopies === 0 ? 'unowned' : shortBy === 0 ? 'covered' : 'short';

    lines.push(
      makeLine(entry, {
        status,
        cardId: card.id,
        cardName: card.name,
        ownedCopies,
        assignedCopies,
        availableCopies,
        shortBy,
      }),
    );
  }

  return { lines, totals: totalsFor(lines) };
}

type LineOverrides = Partial<
  Omit<
    DecklistReviewLine,
    'sourceLine' | 'sourceText' | 'quantity' | 'name' | 'setCode' | 'collectorNumber' | 'warning'
  >
> &
  Pick<DecklistReviewLine, 'status'>;

/** Fills the fields every line shares from the parsed entry, leaving the outcome to the caller. */
function makeLine(entry: PlaintextEntry, overrides: LineOverrides): DecklistReviewLine {
  return {
    sourceLine: entry.sourceLine,
    sourceText: entry.sourceText,
    quantity: entry.quantity,
    name: entry.query.name,
    setCode: entry.query.setCode,
    collectorNumber: entry.query.collectorNumber,
    warning: entry.warning,
    cardId: null,
    cardName: null,
    ownedCopies: 0,
    assignedCopies: 0,
    availableCopies: 0,
    shortBy: entry.quantity,
    candidates: [],
    ...overrides,
  };
}

/**
 * Exact names from full Card names and individual faces. Both feed one map so a name that could
 * mean two different Cards is reported as ambiguous instead of depending on lookup order.
 */
function cardsByExactName(cards: readonly IndexedCard[]): ReadonlyMap<string, IndexedCard[]> {
  const byName = new Map<string, IndexedCard[]>();

  const add = (name: string, card: IndexedCard): void => {
    const key = normalizeName(name);
    const list = byName.get(key);
    if (list === undefined) {
      byName.set(key, [card]);
    } else if (!list.some((candidate) => candidate.id === card.id)) {
      list.push(card);
    }
  };

  for (const card of cards) {
    add(card.name, card);
    for (const face of card.faces) {
      add(face.name, card);
    }
  }

  return byName;
}

/** A pasted set code narrows the exact-name matches; a set nobody prints in is unresolved. */
function narrowCandidates(
  candidates: readonly IndexedCard[],
  setCode: string | null,
): readonly IndexedCard[] {
  if (setCode === null) return candidates;

  return candidates.filter((card) =>
    card.sets.some((set) => set.code.toLowerCase() === setCode.toLowerCase()),
  );
}

function candidateSummary(card: IndexedCard): DecklistCandidate {
  return {
    cardId: card.id,
    name: card.name,
    setCodes: card.sets.map((set) => set.code),
  };
}

function normalizeName(name: string): string {
  return name.normalize('NFKC').replaceAll('’', "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

function totalsFor(lines: readonly DecklistReviewLine[]): DecklistReviewTotals {
  const counts = {
    coveredLines: 0,
    shortLines: 0,
    unownedLines: 0,
    ambiguousLines: 0,
    unresolvedLines: 0,
    unreadableLines: 0,
  };
  let totalQuantity = 0;
  let unownedCopies = 0;
  let shortCopies = 0;

  for (const line of lines) {
    totalQuantity += line.quantity;
    switch (line.status) {
      case 'covered':
        counts.coveredLines++;
        break;
      case 'short':
        counts.shortLines++;
        shortCopies += line.shortBy;
        break;
      case 'unowned':
        counts.unownedLines++;
        unownedCopies += line.quantity;
        break;
      case 'ambiguous':
        counts.ambiguousLines++;
        break;
      case 'unresolved':
        counts.unresolvedLines++;
        break;
      case 'unreadable':
        counts.unreadableLines++;
        break;
    }
  }

  return {
    lineCount: lines.length,
    totalQuantity,
    unownedCopies,
    shortCopies,
    missingCopies: unownedCopies + shortCopies,
    ...counts,
  };
}
