import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  DecklistReview,
  DecklistReviewLine,
  DecklistReviewTotals,
} from '../../../core/decks/decklist-review';
import { DecklistReviewComponent } from './decklist-review';

function makeLine(overrides: Partial<DecklistReviewLine> = {}): DecklistReviewLine {
  return {
    sourceLine: 1,
    sourceText: '1 Sol Ring',
    quantity: 1,
    name: 'Sol Ring',
    setCode: null,
    collectorNumber: null,
    warning: null,
    status: 'covered',
    cardId: 'sol-ring',
    cardName: 'Sol Ring',
    ownedCopies: 1,
    assignedCopies: 0,
    availableCopies: 1,
    shortBy: 0,
    candidates: [],
    ...overrides,
  };
}

function makeTotals(
  lines: readonly DecklistReviewLine[],
  overrides: Partial<DecklistReviewTotals> = {},
): DecklistReviewTotals {
  const count = (status: DecklistReviewLine['status']) =>
    lines.filter((line) => line.status === status).length;

  return {
    lineCount: lines.length,
    totalQuantity: lines.reduce((total, line) => total + line.quantity, 0),
    coveredLines: count('covered'),
    shortLines: count('short'),
    unownedLines: count('unowned'),
    ambiguousLines: count('ambiguous'),
    unresolvedLines: count('unresolved'),
    unreadableLines: count('unreadable'),
    unownedCopies: lines
      .filter((line) => line.status === 'unowned')
      .reduce((total, line) => total + line.quantity, 0),
    shortCopies: lines
      .filter((line) => line.status === 'short')
      .reduce((total, line) => total + line.shortBy, 0),
    missingCopies: lines
      .filter((line) => line.status === 'unowned' || line.status === 'short')
      .reduce(
        (total, line) => total + (line.status === 'unowned' ? line.quantity : line.shortBy),
        0,
      ),
    ...overrides,
  };
}

function makeReview(
  lines: readonly DecklistReviewLine[],
  totals: Partial<DecklistReviewTotals> = {},
): DecklistReview {
  return { lines, totals: makeTotals(lines, totals) };
}

function render(review: DecklistReview | null = null) {
  const fixture = TestBed.createComponent(DecklistReviewComponent);
  fixture.componentRef.setInput('review', review);
  fixture.detectChanges();
  return fixture;
}

function text(fixture: { nativeElement: HTMLElement }): string {
  return (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ');
}

describe('DecklistReviewComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  });

  it('waits on the preparing state instead of looking frozen', () => {
    const fixture = TestBed.createComponent(DecklistReviewComponent);
    fixture.componentRef.setInput('preparing', true);
    fixture.componentRef.setInput('preparedCards', 4200);
    fixture.detectChanges();

    const status = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(status.textContent).toContain('Preparing the local catalog');
    expect(status.textContent).toContain('4200 Cards loaded');
  });

  it('shows action failures through the shared announced alert', () => {
    const fixture = TestBed.createComponent(DecklistReviewComponent);
    fixture.componentRef.setInput('errorMessage', 'The catalog index could not be built.');
    fixture.detectChanges();

    const alert = fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement;
    expect(alert.textContent).toContain('Decklist not reviewed');
    expect(alert.textContent).toContain('The catalog index could not be built.');
  });

  it('summarises Cards and Collection gaps', () => {
    const fixture = render(
      makeReview(
        [
          makeLine(),
          makeLine({
            quantity: 2,
            status: 'short',
            shortBy: 1,
            ownedCopies: 1,
            availableCopies: 1,
          }),
          makeLine({ status: 'unowned', ownedCopies: 0, availableCopies: 0, shortBy: 1 }),
          makeLine({ status: 'ambiguous', name: 'Forest', cardId: null, shortBy: 1 }),
        ],
        {
          unownedCopies: 1,
          shortCopies: 1,
          missingCopies: 2,
          ambiguousLines: 1,
        },
      ),
    );

    expect(fixture.nativeElement.querySelector('#decklist-review-summary').textContent).toContain(
      '5 cards',
    );
    expect(text(fixture)).toContain('1 not in your Collection');
    expect(text(fixture)).toContain('1 short');
    expect(text(fixture)).toContain('1 ambiguous line');
  });

  it('marks every status and explains the shortfall per line', () => {
    const fixture = render(
      makeReview([
        makeLine({ status: 'covered' }),
        makeLine({
          quantity: 3,
          status: 'short',
          shortBy: 2,
          ownedCopies: 2,
          assignedCopies: 1,
          availableCopies: 1,
        }),
        makeLine({ status: 'unowned', ownedCopies: 0, availableCopies: 0, shortBy: 1 }),
        makeLine({
          status: 'ambiguous',
          name: 'Forest',
          cardId: null,
          candidates: [
            {
              cardId: 'forest-leb',
              name: 'Forest',
              setCodes: ['leb'],
            },
            {
              cardId: 'forest-unf',
              name: 'Forest',
              setCodes: ['unf'],
            },
          ],
        }),
        makeLine({ status: 'unresolved', name: 'Mystery Card', cardId: null }),
        makeLine({
          status: 'unreadable',
          name: null,
          cardId: null,
          warning: 'Line 9 has no Card name.',
        }),
      ]),
    );

    const statuses = [...fixture.nativeElement.querySelectorAll('[data-status]')].map((line) =>
      line.getAttribute('data-status'),
    );
    expect(statuses).toEqual([
      'covered',
      'short',
      'unowned',
      'ambiguous',
      'unresolved',
      'unreadable',
    ]);
    expect(text(fixture)).toContain('Short by 2');
    expect(text(fixture)).toContain('You own 2');
    expect(text(fixture)).toContain('1 in other Decks');
    expect(text(fixture)).toContain('Not in Collection');
    expect(text(fixture)).toContain('Forest (LEB), Forest (UNF)');
    expect(text(fixture)).toContain('No Card matches this name');
    expect(text(fixture)).toContain('Line 9 has no Card name');
  });

  it('does not announce anything as a line status before a review exists', () => {
    const fixture = render(null);
    expect(fixture.nativeElement.querySelectorAll('[data-status]')).toHaveLength(0);
  });
});
