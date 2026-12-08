import type {
  DecklistCandidate,
  DecklistReview,
  DecklistReviewLine,
  DecklistLineStatus,
} from './decklist-review';

/** A line the review could not turn into a Card, kept so the created Deck can explain it. */
export type DecklistSkippedStatus = Extract<
  DecklistLineStatus,
  'ambiguous' | 'unresolved' | 'unreadable'
>;

/** One pasted line skipped during Deck creation, stored with the Deck for later resolution. */
export interface DeckCreationWarning {
  readonly sourceLine: number;
  /** The trimmed original line, exactly as the user pasted it. */
  readonly original: string;
  readonly quantity: number;
  readonly name: string | null;
  readonly setCode: string | null;
  readonly collectorNumber: string | null;
  readonly status: DecklistSkippedStatus;
  readonly message: string;
  /** The Cards an ambiguous line could mean; empty for every other status. */
  readonly candidates: readonly DecklistCandidate[];
}

/** One resolved Card and how many planned Slots to create for it. */
export interface DeckCreationSlot {
  readonly cardId: string;
  readonly quantity: number;
}

/** A resolved line that is short or unowned; coverage is advisory and only prompts confirmation. */
export interface DeckCreationShortfall {
  readonly cardName: string;
  readonly quantity: number;
  readonly shortBy: number;
  readonly status: Extract<DecklistLineStatus, 'short' | 'unowned'>;
}

export interface DeckCreationPlan {
  /** One entry per resolved Card, with the quantities from every pasted line summed. */
  readonly slots: readonly DeckCreationSlot[];
  /** Lines that will not become Slots, with enough detail to fix them later. */
  readonly warnings: readonly DeckCreationWarning[];
  readonly shortfalls: readonly DeckCreationShortfall[];
  readonly missingCopies: number;
}

/** Turns a review into the Deck writes it implies without touching the catalog or Collection again. */
export function planDeckCreation(review: DecklistReview): DeckCreationPlan {
  const slots = new Map<string, DeckCreationSlot>();
  const warnings: DeckCreationWarning[] = [];
  const shortfalls = new Map<string, DeckCreationShortfall>();

  for (const line of review.lines) {
    if (line.cardId !== null) {
      const existing = slots.get(line.cardId);
      slots.set(line.cardId, {
        cardId: line.cardId,
        quantity: (existing?.quantity ?? 0) + line.quantity,
      });
    } else if (isSkippedStatus(line.status)) {
      warnings.push(warningFor(line));
    }

    if (line.status === 'short' || line.status === 'unowned') {
      const key = line.cardId ?? `${line.name ?? 'unknown'}|${line.sourceLine}`;
      const existing = shortfalls.get(key);
      shortfalls.set(key, {
        cardName: line.cardName ?? line.name ?? 'Unknown Card',
        quantity: (existing?.quantity ?? 0) + line.quantity,
        shortBy: (existing?.shortBy ?? 0) + line.shortBy,
        status: existing?.status === 'unowned' ? 'unowned' : line.status,
      });
    }
  }

  return {
    slots: [...slots.values()],
    warnings,
    shortfalls: [...shortfalls.values()],
    missingCopies: review.totals.missingCopies,
  };
}

function isSkippedStatus(status: DecklistLineStatus): status is DecklistSkippedStatus {
  return status === 'ambiguous' || status === 'unresolved' || status === 'unreadable';
}

function warningFor(line: DecklistReviewLine): DeckCreationWarning {
  const status = line.status as DecklistSkippedStatus;

  return {
    sourceLine: line.sourceLine,
    original: line.sourceText,
    quantity: line.quantity,
    name: line.name,
    setCode: line.setCode,
    collectorNumber: line.collectorNumber,
    status,
    message: warningMessage(line, status),
    candidates: status === 'ambiguous' ? line.candidates : [],
  };
}

function warningMessage(line: DecklistReviewLine, status: DecklistSkippedStatus): string {
  switch (status) {
    case 'ambiguous':
      return 'More than one Card matches this name.';
    case 'unresolved':
      return 'No Card matches this name.';
    case 'unreadable':
      return line.warning ?? 'This line could not be read.';
  }
}

export function deckCreationWarningLabel(status: DecklistSkippedStatus): string {
  switch (status) {
    case 'ambiguous':
      return 'Ambiguous';
    case 'unresolved':
      return 'Unknown Card';
    case 'unreadable':
      return 'Unreadable';
  }
}
