import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CollectionService } from '../../core/collection/collection.service';
import type { DeckSummary } from '../../core/decks/deck.service';
import { DeckService } from '../../core/decks/deck.service';
import { LoanService } from '../../core/loans/loan.service';
import type { LocationNode } from '../../core/locations/location.service';
import { LocationService } from '../../core/locations/location.service';
import { Dashboard } from './dashboard';

function makeDeck(archivedAt: string | null = null): DeckSummary {
  return {
    id: `deck-${archivedAt ?? 'active'}`,
    name: 'Deck',
    format: 'commander',
    formatName: 'Commander',
    notes: null,
    archivedAt,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
    creatorName: 'Alice',
    slotCount: 0,
    commanderCount: 0,
    cardCount: 0,
    commanderNames: [],
    warnings: [],
    warningCount: 0,
  };
}

function makeLocation(id: string): LocationNode {
  return {
    id,
    name: `Location ${id}`,
    parentId: null,
    locationType: 'box',
    isDeck: false,
    directCopies: 0,
    activeDirectCopies: 0,
    subtreeCopies: 0,
    activeSubtreeCopies: 0,
    childCount: 0,
    descendantLocationCount: 0,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });

  return { promise, resolve, reject };
}

interface DashboardMocks {
  collection: { countCopies: ReturnType<typeof vi.fn> };
  decks: { listDecks: ReturnType<typeof vi.fn> };
  locations: { listLocations: ReturnType<typeof vi.fn> };
  loans: { listLoans: ReturnType<typeof vi.fn> };
}

function configure(): DashboardMocks {
  const mocks: DashboardMocks = {
    collection: { countCopies: vi.fn().mockResolvedValue(0) },
    decks: { listDecks: vi.fn().mockResolvedValue([]) },
    locations: { listLocations: vi.fn().mockResolvedValue([]) },
    loans: { listLoans: vi.fn().mockResolvedValue({ items: [], total: 0, truncated: false }) },
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: CollectionService, useValue: mocks.collection },
      { provide: DeckService, useValue: mocks.decks },
      { provide: LocationService, useValue: mocks.locations },
      { provide: LoanService, useValue: mocks.loans },
    ],
  });

  return mocks;
}

function create() {
  return TestBed.createComponent(Dashboard);
}

/** Waits for the component's load/refresh cycle before asserting on the DOM. */
async function settle(fixture: ReturnType<typeof create>): Promise<void> {
  await vi.waitFor(() =>
    expect(fixture.componentInstance.loading() || fixture.componentInstance.refreshing()).toBe(
      false,
    ),
  );
  fixture.detectChanges();
}

async function render(): Promise<{ mocks: DashboardMocks; fixture: ReturnType<typeof create> }> {
  const mocks = configure();
  const fixture = create();
  fixture.detectChanges();
  await settle(fixture);
  return { mocks, fixture };
}

function statValue(fixture: { nativeElement: HTMLElement }, key: string): string | null {
  return (
    fixture.nativeElement
      .querySelector(`[data-stat="${key}"] [data-stat-value]`)
      ?.textContent?.trim() ?? null
  );
}

function text(fixture: { nativeElement: HTMLElement }): string {
  return (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ');
}

function button(fixture: { nativeElement: HTMLElement }, label: string): HTMLButtonElement {
  const match = [...fixture.nativeElement.querySelectorAll('button')].find((element) =>
    element.textContent?.includes(label),
  );
  if (match === undefined) throw new Error(`No button labelled ${label}`);
  return match;
}

describe('Dashboard', () => {
  it('renders the real count from each existing service', async () => {
    const mocks = configure();
    mocks.collection.countCopies.mockResolvedValue(12);
    mocks.decks.listDecks.mockResolvedValue([
      makeDeck(),
      makeDeck(),
      makeDeck('2026-11-02T10:00:00.000Z'),
    ]);
    mocks.locations.listLocations.mockResolvedValue([
      makeLocation('a'),
      makeLocation('b'),
      makeLocation('c'),
    ]);
    mocks.loans.listLoans.mockResolvedValue({ items: [], total: 4, truncated: false });

    const fixture = create();
    fixture.detectChanges();
    await settle(fixture);

    expect(statValue(fixture, 'card-copies')).toBe('12');
    expect(statValue(fixture, 'decks')).toBe('2');
    expect(statValue(fixture, 'locations')).toBe('3');
    expect(statValue(fixture, 'active-loans')).toBe('4');
  });

  it('counts with the same scope as the screens it summarizes', async () => {
    const { mocks } = await render();

    expect(mocks.collection.countCopies).toHaveBeenCalledWith(
      expect.objectContaining({ archived: false, q: '' }),
    );
    expect(mocks.collection.countCopies).toHaveBeenCalledWith(
      expect.objectContaining({ archived: true, q: '' }),
    );
    expect(mocks.decks.listDecks).toHaveBeenCalledWith(true);
    expect(mocks.locations.listLocations).toHaveBeenCalledTimes(1);
    expect(mocks.loans.listLoans).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'active', role: 'all', q: '' }),
    );
  });

  it('shows a loading state before the statistics arrive', async () => {
    const mocks = configure();
    const collection = deferred<number>();
    mocks.collection.countCopies.mockReturnValue(collection.promise);

    const fixture = create();
    fixture.detectChanges();

    expect(text(fixture)).toContain('Loading the Dashboard…');
    expect(fixture.nativeElement.querySelector('[data-stat="card-copies"]')).toBeNull();

    collection.resolve(3);
    await settle(fixture);

    expect(text(fixture)).not.toContain('Loading the Dashboard…');
    expect(statValue(fixture, 'card-copies')).toBe('3');
  });

  it('shows the empty state and catalog action when the Collection is genuinely empty', async () => {
    const { fixture } = await render();

    expect(text(fixture)).toContain('No Card Copies yet');
    const action = fixture.nativeElement.querySelector('a[href="/search"]');
    expect(action?.textContent?.trim()).toBe('Search the catalog');
  });

  it('does not call an archived-only Collection empty', async () => {
    const mocks = configure();
    mocks.collection.countCopies.mockImplementation((filters: { archived?: boolean }) =>
      Promise.resolve(filters.archived === true ? 2 : 0),
    );

    const fixture = create();
    fixture.detectChanges();
    await settle(fixture);

    expect(statValue(fixture, 'card-copies')).toBe('0');
    expect(text(fixture)).not.toContain('No Card Copies yet');
  });

  it('hides the empty state once the Collection has a Card Copy', async () => {
    const mocks = configure();
    mocks.collection.countCopies.mockResolvedValue(1);
    const populated = create();
    populated.detectChanges();
    await settle(populated);

    expect(text(populated)).not.toContain('No Card Copies yet');
  });

  it('shows an error with retry instead of misleading zeros when a statistic fails', async () => {
    const mocks = configure();
    mocks.loans.listLoans.mockRejectedValue(new Error('The server is unavailable.'));

    const fixture = create();
    fixture.detectChanges();
    await settle(fixture);

    expect(text(fixture)).toContain('Dashboard could not be loaded');
    expect(text(fixture)).toContain('The server is unavailable.');
    expect(fixture.nativeElement.querySelector('[data-stat]')).toBeNull();

    mocks.loans.listLoans.mockResolvedValue({ items: [], total: 0, truncated: false });
    button(fixture, 'Try again').click();
    fixture.detectChanges();
    await settle(fixture);

    expect(text(fixture)).not.toContain('Dashboard could not be loaded');
    expect(statValue(fixture, 'card-copies')).toBe('0');
  });

  it('keeps the statistics visible while refreshing instead of flashing the full-page loader', async () => {
    const { mocks, fixture } = await render();
    expect(statValue(fixture, 'card-copies')).toBe('0');

    const refresh = deferred<number>();
    mocks.collection.countCopies.mockReturnValue(refresh.promise);

    button(fixture, 'Refresh').click();
    fixture.detectChanges();

    expect(text(fixture)).toContain('Refreshing…');
    expect(text(fixture)).not.toContain('Loading the Dashboard…');
    expect(statValue(fixture, 'card-copies')).toBe('0');

    refresh.resolve(5);
    await settle(fixture);

    expect(text(fixture)).not.toContain('Refreshing…');
    expect(statValue(fixture, 'card-copies')).toBe('5');
  });

  it('keeps the last statistics and reports a failed refresh', async () => {
    const { mocks, fixture } = await render();

    mocks.decks.listDecks.mockRejectedValue(new Error('Decks are offline.'));
    button(fixture, 'Refresh').click();
    fixture.detectChanges();
    await settle(fixture);

    expect(text(fixture)).toContain('Dashboard could not be refreshed');
    expect(text(fixture)).toContain('Decks are offline.');
    expect(statValue(fixture, 'card-copies')).toBe('0');
  });
});
