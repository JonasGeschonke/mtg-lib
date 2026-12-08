import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { DeckSummary, DeckService } from '../../core/decks/deck.service';
import { DecklistReview, DecklistReviewLine } from '../../core/decks/decklist-review';
import { DecklistReviewService } from '../../core/decks/decklist-review.service';
import { Decks } from './decks';

function makeDeck(overrides: Partial<DeckSummary> = {}): DeckSummary {
  return {
    id: 'deck-other',
    name: 'Existing Deck',
    format: 'commander',
    formatName: 'Commander',
    notes: null,
    archivedAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    creatorName: 'Jonas',
    slotCount: 1,
    commanderCount: 0,
    cardCount: 1,
    commanderNames: [],
    warnings: [],
    warningCount: 0,
    ...overrides,
  };
}

function makeLine(overrides: Partial<DecklistReviewLine> = {}): DecklistReviewLine {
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

function makeReview(lines: readonly DecklistReviewLine[] = [makeLine()]): DecklistReview {
  return {
    lines,
    totals: {
      lineCount: lines.length,
      totalQuantity: lines.reduce((total, line) => total + line.quantity, 0),
      coveredLines: lines.filter((line) => line.status === 'covered').length,
      shortLines: lines.filter((line) => line.status === 'short').length,
      unownedLines: lines.filter((line) => line.status === 'unowned').length,
      ambiguousLines: lines.filter((line) => line.status === 'ambiguous').length,
      unresolvedLines: lines.filter((line) => line.status === 'unresolved').length,
      unreadableLines: lines.filter((line) => line.status === 'unreadable').length,
      unownedCopies: lines
        .filter((line) => line.status === 'unowned')
        .reduce((total, line) => total + line.quantity, 0),
      shortCopies: lines
        .filter((line) => line.status === 'short')
        .reduce((total, line) => total + line.shortBy, 0),
      missingCopies:
        lines
          .filter((line) => line.status === 'short')
          .reduce((total, line) => total + line.shortBy, 0) +
        lines
          .filter((line) => line.status === 'unowned')
          .reduce((total, line) => total + line.quantity, 0),
    },
  };
}

interface HarnessOptions {
  readonly reviewDecklist?: ReturnType<typeof vi.fn>;
}

function makeHarness(options: HarnessOptions = {}) {
  const decks = {
    listDecks: vi.fn().mockResolvedValue([makeDeck()]),
    createDeck: vi.fn(),
    createDeckFromReview: vi.fn().mockResolvedValue({ id: 'deck-new', name: 'New Deck' }),
  };
  const reviewer = {
    review: options.reviewDecklist ?? vi.fn().mockResolvedValue(makeReview()),
    preparing: signal(false),
    preparedCards: signal(0),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: DeckService, useValue: decks },
      { provide: DecklistReviewService, useValue: reviewer },
    ],
  });

  return { decks, reviewer };
}

async function render(options: HarnessOptions = {}) {
  const harness = makeHarness(options);
  const fixture = TestBed.createComponent(Decks);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();

  const body = document.body;
  const query = <T extends Element = HTMLElement>(selector: string): T => {
    const element = body.querySelector(selector);
    if (element === null) throw new Error(`Missing element: ${selector}`);
    return element as T;
  };
  const buttonByText = (label: string): HTMLButtonElement | undefined =>
    [...body.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      (button.textContent ?? '').trim().includes(label),
    );

  return { fixture, component: fixture.componentInstance, query, buttonByText, ...harness };
}

describe('Decks paste-decklist mode', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('offers paste mode while keeping Name and Format required', async () => {
    const { fixture, component, query, buttonByText } = await render();

    component.openCreate();
    fixture.detectChanges();
    buttonByText('Paste decklist')?.click();
    fixture.detectChanges();

    expect(query('#decklist-paste')).toBeTruthy();
    expect(query('#deck-name')).toBeTruthy();
    expect(query('#deck-format')).toBeTruthy();

    buttonByText('Review decklist')?.click();
    fixture.detectChanges();

    expect(query('#deck-name-error').textContent).toContain('A Deck needs a name.');
  });

  it('reviews the pasted list against the catalog and other Decks without creating one', async () => {
    const reviewDecklist = vi
      .fn()
      .mockResolvedValue(
        makeReview([makeLine({ status: 'short', shortBy: 2, ownedCopies: 2, availableCopies: 2 })]),
      );
    const { fixture, component, query, buttonByText, decks, reviewer } = await render({
      reviewDecklist,
    });

    component.openCreate();
    fixture.detectChanges();
    buttonByText('Paste decklist')?.click();
    fixture.detectChanges();

    component.form.controls.name.setValue('Atraxa Counter Tribal');
    const paste = query<HTMLTextAreaElement>('#decklist-paste');
    paste.value = '4 Sol Ring\n1 Mystery Card';
    paste.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    buttonByText('Review decklist')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(reviewDecklist).toHaveBeenCalledWith(
      '4 Sol Ring\n1 Mystery Card',
      new Set(['deck-other']),
    );
    expect(query('[data-status]').getAttribute('data-status')).toBe('short');
    expect(fixture.nativeElement.ownerDocument.body.textContent).toContain('Short by 2');
    expect(decks.createDeck).not.toHaveBeenCalled();
    expect(reviewer.review).toBe(reviewDecklist);

    // Enter in the shared form must not fall through to the empty-deck create path.
    await component.create();
    expect(decks.createDeck).not.toHaveBeenCalled();
  });

  it('confirms short and unowned lines, then creates the Deck and its Slots', async () => {
    const reviewDecklist = vi.fn().mockResolvedValue(
      makeReview([
        makeLine({ sourceLine: 1, quantity: 4, status: 'short', shortBy: 2 }),
        makeLine({ sourceLine: 2, quantity: 2, status: 'covered', sourceText: '2 Sol Ring' }),
        makeLine({
          sourceLine: 3,
          quantity: 1,
          name: 'Forest',
          status: 'ambiguous',
          cardId: null,
          cardName: null,
          shortBy: 1,
          sourceText: '1 Forest',
          candidates: [{ cardId: 'forest-a', name: 'Forest', setCodes: ['LEB'] }],
        }),
        makeLine({
          sourceLine: 4,
          quantity: 2,
          name: null,
          status: 'unreadable',
          cardId: null,
          cardName: null,
          shortBy: 2,
          sourceText: '2 (CMR) 1',
          warning: 'Line 4 has no Card name.',
        }),
      ]),
    );
    const { fixture, component, query, buttonByText, decks } = await render({ reviewDecklist });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.openCreate();
    fixture.detectChanges();
    buttonByText('Paste decklist')?.click();
    fixture.detectChanges();

    component.form.controls.name.setValue('Atraxa Counter Tribal');
    const paste = query<HTMLTextAreaElement>('#decklist-paste');
    paste.value = '4 Sol Ring\n2 Sol Ring\n1 Forest\n2 (CMR) 1';
    paste.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    buttonByText('Review decklist')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    buttonByText('Create Deck')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Create this Deck anyway?');
    expect(document.body.textContent).toContain('Sol Ring — 2 of 4 short');
    expect(decks.createDeckFromReview).not.toHaveBeenCalled();

    buttonByText('Create anyway')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(decks.createDeckFromReview).toHaveBeenCalledWith({
      name: 'Atraxa Counter Tribal',
      format: 'commander',
      notes: null,
      slots: [{ cardId: 'sol-ring', quantity: 6 }],
      warnings: [
        expect.objectContaining({ sourceLine: 3, status: 'ambiguous', original: '1 Forest' }),
        expect.objectContaining({ sourceLine: 4, status: 'unreadable', original: '2 (CMR) 1' }),
      ],
    });
    expect(navigate).toHaveBeenCalledWith(['/decks', 'deck-new']);
  });

  it('rejects a duplicate Deck name with a field error', async () => {
    const reviewDecklist = vi.fn().mockResolvedValue(makeReview());
    const { fixture, component, query, buttonByText, decks } = await render({ reviewDecklist });

    component.openCreate();
    fixture.detectChanges();
    buttonByText('Paste decklist')?.click();
    fixture.detectChanges();

    component.form.controls.name.setValue('Existing Deck');
    const paste = query<HTMLTextAreaElement>('#decklist-paste');
    paste.value = '4 Sol Ring';
    paste.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    buttonByText('Review decklist')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    buttonByText('Create Deck')?.click();
    fixture.detectChanges();

    expect(query('#deck-name-error').textContent).toContain(
      'A Deck with this name already exists.',
    );
    expect(decks.createDeckFromReview).not.toHaveBeenCalled();
  });

  it('shows the catalog preparing state while the index warms', async () => {
    let resolveReview: (value: DecklistReview) => void = () => undefined;
    const reviewDecklist = vi.fn().mockReturnValue(
      new Promise<DecklistReview>((resolve) => {
        resolveReview = resolve;
      }),
    );
    const { fixture, component, query, buttonByText } = await render({ reviewDecklist });

    component.openCreate();
    fixture.detectChanges();
    buttonByText('Paste decklist')?.click();
    fixture.detectChanges();

    component.form.controls.name.setValue('Atraxa Counter Tribal');
    const paste = query<HTMLTextAreaElement>('#decklist-paste');
    paste.value = '4 Sol Ring';
    paste.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    buttonByText('Review decklist')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    // The service signal is what keeps the review surface out of a frozen state.
    const reviewer = TestBed.inject(DecklistReviewService) as unknown as {
      preparing: { set(value: boolean): void };
      preparedCards: { set(value: number): void };
    };
    reviewer.preparing.set(true);
    reviewer.preparedCards.set(1200);
    fixture.detectChanges();

    expect(query('app-decklist-review [role="status"]').textContent).toContain(
      'Preparing the local catalog',
    );
    expect(query('app-decklist-review [role="status"]').textContent).toContain('1200 Cards loaded');

    resolveReview(makeReview());
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('reports a failed review with the shared inline error', async () => {
    const reviewDecklist = vi.fn().mockRejectedValue(new Error('The catalog is unavailable.'));
    const { fixture, component, query, buttonByText } = await render({ reviewDecklist });

    component.openCreate();
    fixture.detectChanges();
    buttonByText('Paste decklist')?.click();
    fixture.detectChanges();

    component.form.controls.name.setValue('Atraxa Counter Tribal');
    const paste = query<HTMLTextAreaElement>('#decklist-paste');
    paste.value = '4 Sol Ring';
    paste.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    buttonByText('Review decklist')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const alert = query('[role="alert"]');
    expect(alert.textContent).toContain('Decklist not reviewed');
    expect(alert.textContent).toContain('The catalog is unavailable.');
  });
});
