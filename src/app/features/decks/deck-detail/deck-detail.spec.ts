import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { DeckDetail, DeckService } from '../../../core/decks/deck.service';
import { CatalogSearchService } from '../../../core/catalog/catalog-search.service';
import { LocationService } from '../../../core/locations/location.service';
import { DeckDetailPage } from './deck-detail';

function makeDeck(): DeckDetail {
  return {
    id: 'deck-1',
    name: 'Reviewed Deck',
    format: 'commander',
    formatName: 'Commander',
    notes: null,
    parentId: null,
    archivedAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    creatorName: 'Jonas',
    slots: [],
    commanders: [],
    warnings: [],
    creationWarnings: [
      {
        sourceLine: 3,
        original: '1 Forest',
        quantity: 1,
        name: 'Forest',
        setCode: null,
        collectorNumber: null,
        status: 'ambiguous',
        message: 'Matches Forest, Forest',
        candidates: [
          { cardId: 'forest-a', name: 'Forest', setCodes: ['LEB'] },
          { cardId: 'forest-b', name: 'Forest', setCodes: ['UNF'] },
        ],
      },
      {
        sourceLine: 4,
        original: '2 (CMR) 1',
        quantity: 2,
        name: null,
        setCode: null,
        collectorNumber: null,
        status: 'unreadable',
        message: 'Line 4 has no Card name.',
        candidates: [],
      },
    ],
    counts: {
      slots: 0,
      commanders: 0,
      cards: 0,
      assignedSlots: 0,
      plannedSlots: 0,
      warningCount: 0,
    },
  };
}

describe('DeckDetailPage creation warnings', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('lists skipped decklist lines with their original text, reason, and candidates', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'deck-1' } } },
        },
        { provide: DeckService, useValue: { getDeck: vi.fn().mockResolvedValue(makeDeck()) } },
        { provide: CatalogSearchService, useValue: {} },
        { provide: LocationService, useValue: { listLocations: vi.fn().mockResolvedValue([]) } },
      ],
    });

    const fixture = TestBed.createComponent(DeckDetailPage);
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Skipped decklist lines');
    expect(text).toContain('Ambiguous · line 3');
    expect(text).toContain('1 Forest');
    expect(text).toContain('Candidates: Forest (LEB), Forest (UNF)');
    expect(text).toContain('Unreadable · line 4');
    expect(text).toContain('2 (CMR) 1');
    expect(text).toContain('Line 4 has no Card name.');
  });
});
