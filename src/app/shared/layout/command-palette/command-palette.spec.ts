import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { CatalogSearchService } from '../../../core/catalog/catalog-search.service';
import { DeckService, DeckSummary } from '../../../core/decks/deck.service';
import { LocationNode, LocationService } from '../../../core/locations/location.service';
import { CommandPalette } from './command-palette';

const DECK: DeckSummary = {
  id: 'deck-1',
  name: 'Atraxa Counters',
  format: 'commander',
  formatName: 'Commander',
  notes: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  creatorName: null,
  slotCount: 100,
  commanderCount: 1,
  cardCount: 100,
  commanderNames: ['Atraxa, Praetors’ Voice'],
  warnings: [],
  warningCount: 0,
};

const LOCATION: LocationNode = {
  id: 'location-1',
  name: 'Blue Binder',
  parentId: null,
  locationType: 'binder',
  isDeck: false,
  directCopies: 4,
  activeDirectCopies: 4,
  subtreeCopies: 4,
  activeSubtreeCopies: 4,
  childCount: 0,
  descendantLocationCount: 0,
};

interface PaletteHarness {
  readonly palette: CommandPalette;
  readonly router: { navigateByUrl: ReturnType<typeof vi.fn> };
  readonly listDecks: ReturnType<typeof vi.fn>;
  readonly listLocations: ReturnType<typeof vi.fn>;
}

function createPalette(): PaletteHarness {
  const router = { navigateByUrl: vi.fn() };
  const listDecks = vi.fn().mockResolvedValue([DECK]);
  const listLocations = vi.fn().mockResolvedValue([LOCATION]);
  const catalog = {
    preparing: signal(false),
    preparedCards: signal(0),
    searchPalette: vi.fn().mockResolvedValue({ cards: [], copies: [] }),
  };

  TestBed.configureTestingModule({
    providers: [
      { provide: Router, useValue: router },
      { provide: AuthService, useValue: { isAdministrator: () => false } },
      { provide: CatalogSearchService, useValue: catalog },
      { provide: DeckService, useValue: { listDecks } },
      { provide: LocationService, useValue: { listLocations } },
    ],
  });

  const palette = TestBed.runInInjectionContext(() => new CommandPalette());
  return { palette, router, listDecks, listLocations };
}

/** Replaces the dialog query that would otherwise need a rendered overlay. */
function stubDialog(
  palette: CommandPalette,
  state: ReturnType<typeof signal<'closed' | 'open'>> = signal<'closed' | 'open'>('closed'),
): { open: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn>; state: typeof state } {
  const dialog = { open: vi.fn(), close: vi.fn(), stateComputed: state };
  Object.defineProperty(palette, '_dialog', { value: () => dialog });
  return { ...dialog, state };
}

describe('CommandPalette', () => {
  it('has no active option and cannot activate anything while loading', () => {
    const { palette, router } = createPalette();

    palette.loading.set(true);

    expect(palette.hasVisibleEntries()).toBe(false);
    expect(palette.activeEntry()).toBeNull();
    expect(palette.activeEntryId()).toBeNull();

    palette.onKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('refreshes Decks and Locations every time it opens', async () => {
    const { palette, listDecks, listLocations } = createPalette();
    stubDialog(palette);

    palette.open();
    palette.open();
    await flush();

    expect(listDecks).toHaveBeenCalledTimes(2);
    expect(listLocations).toHaveBeenCalledTimes(2);
  });

  it('retries sources on the next open after a failed first load', async () => {
    const { palette, listDecks, listLocations } = createPalette();
    listDecks.mockRejectedValueOnce(new Error('offline'));
    listLocations.mockRejectedValueOnce(new Error('offline'));
    stubDialog(palette);

    palette.open();
    await flush();
    expect(entryLabels(palette)).not.toEqual(
      expect.arrayContaining(['Atraxa Counters', 'Blue Binder']),
    );

    palette.open();
    await flush();

    expect(listDecks).toHaveBeenCalledTimes(2);
    expect(listLocations).toHaveBeenCalledTimes(2);
    expect(entryLabels(palette)).toEqual(
      expect.arrayContaining(['Atraxa Counters', 'Blue Binder']),
    );
  });

  it('keeps the typed query when the shortcut opens an already-open palette', () => {
    const { palette } = createPalette();
    stubDialog(palette, signal<'closed' | 'open'>('open'));

    palette.query.set('sol ring');
    palette.open('');

    expect(palette.query()).toBe('sol ring');
  });
});

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function entryLabels(palette: CommandPalette): string[] {
  return palette
    .sections()
    .flatMap((section) => section.entries)
    .map((entry) => entry.label);
}
