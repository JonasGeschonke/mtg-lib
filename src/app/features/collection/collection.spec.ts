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

type ResultInput = Omit<CollectionResult, 'page' | 'pageSize'> &
  Partial<Pick<CollectionResult, 'page' | 'pageSize'>>;

async function render(result: ResultInput, listCopies?: ReturnType<typeof vi.fn>) {
  const { page = 1, pageSize = 500, ...rest } = result;
  const fullResult: CollectionResult = { ...rest, page, pageSize };
  const collection = {
    listCopies: listCopies ?? vi.fn().mockResolvedValue(fullResult),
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

function clickButton(fixture: Awaited<ReturnType<typeof render>>, label: string): void {
  const button = [...fixture.nativeElement.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  ) as HTMLButtonElement | undefined;

  button?.click();
  fixture.detectChanges();
}

async function clickAndSettle(
  fixture: Awaited<ReturnType<typeof render>>,
  label: string,
): Promise<void> {
  clickButton(fixture, label);
  await fixture.whenStable();
  fixture.detectChanges();
}

async function showTable(fixture: Awaited<ReturnType<typeof render>>) {
  await clickAndSettle(fixture, 'Table');
}

function pager(fixture: Awaited<ReturnType<typeof render>>): {
  text: string;
  previous: HTMLButtonElement;
  next: HTMLButtonElement;
} | null {
  const pagination = fixture.nativeElement.querySelector('app-pagination') as HTMLElement | null;
  if (pagination === null) return null;
  const buttons = pagination.querySelectorAll('button');
  return {
    text: (pagination.textContent ?? '').replace(/\s+/g, ' ').trim(),
    previous: buttons[0] as HTMLButtonElement,
    next: buttons[1] as HTMLButtonElement,
  };
}

function tableRowNames(fixture: Awaited<ReturnType<typeof render>>): string[] {
  return [...fixture.nativeElement.querySelectorAll('tbody tr')].map((row) =>
    ((row as HTMLElement).querySelector('a')?.textContent ?? '').trim(),
  );
}

function preview(): HTMLElement | null {
  return document.querySelector('[data-copy-preview]');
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
    expect(pager(fixture)).toBeNull();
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

  it('switches between the grouped list and the flat table without losing the filtered copies', async () => {
    const fixture = await render({
      items: [
        makeCopy(),
        makeCopy({
          id: 'copy-2',
          card: { ...makeCopy().card, id: 'card-2', name: 'Arcane Signet' },
        }),
      ],
      total: 2,
      truncated: false,
    });

    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('section').length).toBeGreaterThan(0);

    await showTable(fixture);

    expect(fixture.nativeElement.querySelector('table')).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(text(fixture)).toContain('Arcane Signet');
    expect(text(fixture)).toContain('Binder A');
    expect(fixture.nativeElement.querySelector('section')).toBeNull();

    clickButton(fixture, 'List');

    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('section').length).toBeGreaterThan(0);
  });

  it('sorts the table by card name and location', async () => {
    const fixture = await render({
      items: [
        makeCopy(),
        makeCopy({
          id: 'copy-2',
          card: { ...makeCopy().card, id: 'card-2', name: 'Arcane Signet' },
          location: { id: 'location-2', name: 'Case B', parentId: null },
        }),
      ],
      total: 2,
      truncated: false,
    });

    await showTable(fixture);

    expect(tableRowNames(fixture)).toEqual(['Arcane Signet', 'Sol Ring']);

    const locationHeader = fixture.nativeElement.querySelector(
      'th [data-sort-column="location"]',
    ) as HTMLButtonElement;
    locationHeader.click();
    fixture.detectChanges();
    expect(tableRowNames(fixture)).toEqual(['Sol Ring', 'Arcane Signet']);
    expect(locationHeader.closest('th')?.getAttribute('aria-sort')).toBe('ascending');

    locationHeader.click();
    fixture.detectChanges();
    expect(tableRowNames(fixture)).toEqual(['Arcane Signet', 'Sol Ring']);
    expect(locationHeader.closest('th')?.getAttribute('aria-sort')).toBe('descending');
  });

  it('opens the preview after a 750 ms hover and restarts the delay on re-entry', async () => {
    const fixture = await render({ items: [makeCopy()], total: 1, truncated: false });
    await showTable(fixture);
    vi.useFakeTimers();

    try {
      const row = fixture.nativeElement.querySelector('tbody tr') as HTMLElement;

      row.dispatchEvent(new MouseEvent('mouseenter'));
      vi.advanceTimersByTime(700);
      expect(preview()).toBeNull();

      vi.advanceTimersByTime(60);
      expect(preview()).not.toBeNull();
      expect(preview()?.textContent).toContain('Sol Ring');
      expect(preview()?.textContent).toContain('Commander Legends');
      expect(preview()?.textContent).toContain('Binder A');
      expect(preview()?.textContent).toContain('Alice');

      row.dispatchEvent(new MouseEvent('mouseleave'));
      vi.advanceTimersByTime(700);
      expect(preview()).toBeNull();

      row.dispatchEvent(new MouseEvent('mouseenter'));
      vi.advanceTimersByTime(700);
      expect(preview()).toBeNull();

      vi.advanceTimersByTime(60);
      expect(preview()).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the same preview when a table row receives keyboard focus', async () => {
    const fixture = await render({ items: [makeCopy()], total: 1, truncated: false });
    await showTable(fixture);
    vi.useFakeTimers();

    try {
      const row = fixture.nativeElement.querySelector('tbody tr') as HTMLElement;
      row.focus();
      vi.advanceTimersByTime(760);

      expect(preview()?.textContent).toContain('Sol Ring');
    } finally {
      vi.useRealTimers();
    }
  });

  it('pages the table server-side and disables the ends of the range', async () => {
    const listCopies = pagedListCopies();
    const fixture = await render({ items: [makeCopy()], total: 60, truncated: true }, listCopies);

    await showTable(fixture);

    expect(listCopies).toHaveBeenLastCalledWith(expect.anything(), 1, 25);
    expect(pager(fixture)?.text).toContain('Page 1 of 3');
    expect(pager(fixture)?.previous.disabled).toBe(true);
    expect(pager(fixture)?.next.disabled).toBe(false);

    await clickAndSettle(fixture, 'Next');

    expect(listCopies).toHaveBeenLastCalledWith(expect.anything(), 2, 25);
    expect(tableRowNames(fixture)).toEqual(['Page 2 Card']);
    expect(pager(fixture)?.text).toContain('Page 2 of 3');
    expect(pager(fixture)?.previous.disabled).toBe(false);
    expect(pager(fixture)?.next.disabled).toBe(false);

    await clickAndSettle(fixture, 'Next');

    expect(listCopies).toHaveBeenLastCalledWith(expect.anything(), 3, 25);
    expect(pager(fixture)?.text).toContain('Page 3 of 3');
    expect(pager(fixture)?.next.disabled).toBe(true);

    await clickAndSettle(fixture, 'Previous');

    expect(listCopies).toHaveBeenLastCalledWith(expect.anything(), 2, 25);
    expect(pager(fixture)?.text).toContain('Page 2 of 3');
  });

  it('returns to page 1 when a filter changes', async () => {
    const listCopies = pagedListCopies();
    const fixture = await render({ items: [makeCopy()], total: 60, truncated: true }, listCopies);
    await showTable(fixture);
    await clickAndSettle(fixture, 'Next');
    expect(pager(fixture)?.text).toContain('Page 2 of 3');

    const location = fixture.nativeElement.querySelector(
      '#collection-location',
    ) as HTMLSelectElement;
    location.value = '';
    location.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(listCopies).toHaveBeenLastCalledWith(expect.anything(), 1, 25);
    expect(pager(fixture)?.text).toContain('Page 1 of 3');
  });

  it('reports the full matching total while the table shows one page', async () => {
    const fixture = await render(
      { items: [makeCopy()], total: 60, truncated: true },
      pagedListCopies(),
    );

    await showTable(fixture);

    expect(text(fixture)).toContain('60 Card Copies');
    expect(text(fixture)).not.toContain('Showing the first');
  });

  it('disables paging while the next page loads and keeps the current rows', async () => {
    let resolvePage!: (result: CollectionResult) => void;
    const base = pagedListCopies();
    const listCopies = vi
      .fn()
      .mockImplementation((filters: unknown, page: number, pageSize: number) =>
        page === 2
          ? new Promise<CollectionResult>((resolve) => {
              resolvePage = resolve;
            })
          : base(filters, page, pageSize),
      );
    const fixture = await render({ items: [makeCopy()], total: 60, truncated: true }, listCopies);
    await showTable(fixture);

    pager(fixture)?.next.click();
    fixture.detectChanges();

    expect(pager(fixture)?.previous.disabled).toBe(true);
    expect(pager(fixture)?.next.disabled).toBe(true);
    expect(tableRowNames(fixture)).toEqual(['Page 1 Card']);

    resolvePage({
      items: [makeCopy({ id: 'copy-2' })],
      total: 60,
      page: 2,
      pageSize: 25,
      truncated: true,
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(pager(fixture)?.next.disabled).toBe(false);
    expect(tableRowNames(fixture)).toEqual(['Sol Ring']);
  });

  it('loads the full unpaged list when switching back from the table', async () => {
    const listCopies = vi
      .fn()
      .mockImplementation((_filters: unknown, page: number, pageSize: number) =>
        Promise.resolve({
          items: [makeCopy()],
          total: 640,
          page,
          pageSize,
          truncated: pageSize < 640,
        }),
      );
    const fixture = await render({ items: [makeCopy()], total: 640, truncated: true }, listCopies);
    await showTable(fixture);
    expect(pager(fixture)).not.toBeNull();

    await clickAndSettle(fixture, 'List');

    expect(listCopies).toHaveBeenLastCalledWith(expect.anything(), 1, 500);
    expect(pager(fixture)).toBeNull();
    expect(text(fixture)).toContain('Showing the first 1 of 640 Card Copies');
  });

  it('shows the shared error state when a page fails and retries that page', async () => {
    const base = pagedListCopies();
    let failNextPage = true;
    const listCopies = vi
      .fn()
      .mockImplementation((filters: unknown, page: number, pageSize: number) => {
        if (page === 2 && failNextPage) {
          failNextPage = false;
          return Promise.reject(new Error('The page failed to load.'));
        }
        return base(filters, page, pageSize);
      });
    const fixture = await render({ items: [makeCopy()], total: 60, truncated: true }, listCopies);
    await showTable(fixture);

    await clickAndSettle(fixture, 'Next');

    expect(text(fixture)).toContain('Collection could not be loaded');
    expect(text(fixture)).toContain('The page failed to load.');
    expect(fixture.nativeElement.querySelector('app-pagination')).toBeNull();

    await clickAndSettle(fixture, 'Try again');

    expect(listCopies).toHaveBeenLastCalledWith(expect.anything(), 2, 25);
    expect(pager(fixture)?.text).toContain('Page 2 of 3');
    expect(tableRowNames(fixture)).toEqual(['Page 2 Card']);
  });
});

function pagedListCopies() {
  return vi.fn().mockImplementation((_filters: unknown, page: number, pageSize: number) =>
    Promise.resolve({
      items: [
        makeCopy({
          id: `copy-${page}`,
          card: {
            ...makeCopy().card,
            id: `card-${page}`,
            name: page === 1 ? 'Page 1 Card' : `Page ${page} Card`,
          },
        }),
      ],
      total: 60,
      page,
      pageSize,
      truncated: page * pageSize < 60,
    }),
  );
}
