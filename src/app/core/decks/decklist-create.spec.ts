import { DecklistReview, DecklistReviewLine } from './decklist-review';
import { planDeckCreation } from './decklist-create';

function line(overrides: Partial<DecklistReviewLine>): DecklistReviewLine {
  return {
    sourceLine: 1,
    sourceText: '4 Sol Ring',
    quantity: 4,
    name: 'Sol Ring',
    setCode: null,
    collectorNumber: null,
    warning: null,
    status: 'covered',
    cardId: 'sol-ring',
    cardName: 'Sol Ring',
    ownedCopies: 4,
    assignedCopies: 0,
    availableCopies: 4,
    shortBy: 0,
    candidates: [],
    ...overrides,
  };
}

function review(lines: readonly DecklistReviewLine[]): DecklistReview {
  return {
    lines,
    totals: {
      lineCount: lines.length,
      totalQuantity: lines.reduce((total, item) => total + item.quantity, 0),
      coveredLines: lines.filter((item) => item.status === 'covered').length,
      shortLines: lines.filter((item) => item.status === 'short').length,
      unownedLines: lines.filter((item) => item.status === 'unowned').length,
      ambiguousLines: lines.filter((item) => item.status === 'ambiguous').length,
      unresolvedLines: lines.filter((item) => item.status === 'unresolved').length,
      unreadableLines: lines.filter((item) => item.status === 'unreadable').length,
      unownedCopies: lines
        .filter((item) => item.status === 'unowned')
        .reduce((total, item) => total + item.quantity, 0),
      shortCopies: lines
        .filter((item) => item.status === 'short')
        .reduce((total, item) => total + item.shortBy, 0),
      missingCopies: lines
        .filter((item) => item.status === 'short' || item.status === 'unowned')
        .reduce((total, item) => total + item.shortBy, 0),
    },
  };
}

describe('planDeckCreation', () => {
  it('sums quantities per resolved Card and keeps skipped lines as warnings', () => {
    const plan = planDeckCreation(
      review([
        line({ sourceLine: 1, quantity: 4 }),
        line({ sourceLine: 2, quantity: 2, sourceText: '2 Sol Ring' }),
        line({
          sourceLine: 3,
          quantity: 1,
          status: 'ambiguous',
          name: 'Forest',
          cardId: null,
          cardName: null,
          sourceText: '1 Forest',
          candidates: [{ cardId: 'forest-a', name: 'Forest', setCodes: ['LEB'] }],
        }),
        line({
          sourceLine: 4,
          quantity: 2,
          status: 'unreadable',
          name: null,
          cardId: null,
          cardName: null,
          sourceText: '2 (CMR) 1',
          warning: 'Line 4 has no Card name.',
        }),
      ]),
    );

    expect(plan.slots).toEqual([{ cardId: 'sol-ring', quantity: 6 }]);
    expect(plan.warnings).toEqual([
      expect.objectContaining({
        sourceLine: 3,
        original: '1 Forest',
        status: 'ambiguous',
        candidates: [{ cardId: 'forest-a', name: 'Forest', setCodes: ['LEB'] }],
      }),
      expect.objectContaining({
        sourceLine: 4,
        original: '2 (CMR) 1',
        status: 'unreadable',
        message: 'Line 4 has no Card name.',
      }),
    ]);
  });

  it('reports short and unowned lines for the create-anyway confirmation', () => {
    const plan = planDeckCreation(
      review([
        line({ sourceLine: 1, quantity: 4, status: 'short', shortBy: 2 }),
        line({
          sourceLine: 2,
          quantity: 1,
          status: 'unowned',
          name: 'Mana Crypt',
          cardId: 'mana-crypt',
          cardName: 'Mana Crypt',
          shortBy: 1,
          sourceText: '1 Mana Crypt',
        }),
      ]),
    );

    expect(plan.shortfalls).toEqual([
      { cardName: 'Sol Ring', quantity: 4, shortBy: 2, status: 'short' },
      { cardName: 'Mana Crypt', quantity: 1, shortBy: 1, status: 'unowned' },
    ]);
    expect(plan.missingCopies).toBe(3);
  });
});
