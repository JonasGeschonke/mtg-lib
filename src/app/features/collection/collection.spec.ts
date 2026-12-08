import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import {
  type CollectionCopy,
  type CollectionResult,
  CollectionService,
} from '../../core/collection/collection.service';
import { Collection } from './collection';

function makeCopy(overrides: Partial<CollectionCopy> = {}): CollectionCopy {
  return {
    id: 'copy-1',
    finish: 'nonfoil',
    condition: 'NM',
    language: 'en',
    isProxy: false,
    purchasePrice: null,
    purchaseCurrency: null,
    notes: null,
    createdAt: '2026-11-29T10:00:00.000Z',
    archivedAt: null,
    card: {
      id: 'card-1',
      oracleId: 'oracle-1',
      name: 'Sol Ring',
      manaCost: '{1}',
      manaValue: 1,
      typeLine: 'Artifact',
      oracleText: null,
      colors: [],
      colorIdentity: [],
      keywords: [],
    },
    printing: {
      id: 'printing-1',
      setCode: 'cmr',
      setName: 'Commander Legends',
      collectorNumber: '1',
      language: 'en',
      rarity: 'uncommon',
      finishes: ['nonfoil', 'foil'],
      releasedAt: '2020-11-20',
      imageUris: null,
    },
    location: { id: 'location-1', name: 'Binder A', parentId: null },
    owner: { id: 'user-1', displayName: 'Alice' },
    custodian: { id: 'user-1', displayName: 'Alice' },
    ...overrides,
  };
}

async function render(result: CollectionResult) {
  const collection = {
    listCopies: vi.fn().mockResolvedValue(result),
    listLocations: vi.fn().mockResolvedValue([]),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: CollectionService, useValue: collection },
      {
        provide: ActivatedRoute,
        useValue: { queryParamMap: of(convertToParamMap({})) },
      },
    ],
  });

  const fixture = TestBed.createComponent(Collection);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();

  return fixture;
}

function text(fixture: { nativeElement: HTMLElement }): string {
  return (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ');
}

describe('Collection', () => {
  it('announces the result count', async () => {
    const fixture = await render({ items: [makeCopy()], total: 1, truncated: false });

    const count = fixture.nativeElement.querySelector('#collection-result-count');
    expect(count?.getAttribute('role')).toBe('status');
    expect(count?.getAttribute('aria-live')).toBe('polite');
    expect(text(fixture)).toContain('1 Card Copy across 1 Card');
  });

  it('describes the same data set in the total and distinct-card counts when truncated', async () => {
    const fixture = await render({
      items: [makeCopy(), makeCopy({ id: 'copy-2' })],
      total: 640,
      truncated: true,
    });

    expect(text(fixture)).toContain('Showing the first 2 of 640 Card Copies, spanning 1 Card');
    expect(text(fixture)).not.toContain('2 Cards');
  });

  it('exposes the full group header text on hover', async () => {
    const fixture = await render({ items: [makeCopy()], total: 1, truncated: false });

    const heading = fixture.nativeElement.querySelector('section header h2') as HTMLElement;
    const sublabel = fixture.nativeElement.querySelector('section header p') as HTMLElement;

    expect(heading.getAttribute('title')).toBe('Sol Ring');
    expect(sublabel.getAttribute('title')).toBe('Artifact');
  });

  it('labels the group-by toggle group with pressed states', async () => {
    const fixture = await render({ items: [makeCopy()], total: 1, truncated: false });

    const group = [...fixture.nativeElement.querySelectorAll('[role="group"]')].find(
      (element) => element.getAttribute('aria-label') === 'Group by',
    );
    expect(group).toBeDefined();

    const pressed = [...(group?.querySelectorAll('button') ?? [])].map((button) =>
      button.getAttribute('aria-pressed'),
    );
    expect(pressed).toContain('true');
    expect(pressed).toContain('false');
  });
});
