import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import {
  type CatalogSearchItem,
  type CatalogSearchResult,
  CatalogSearchService,
} from '../../core/catalog/catalog-search.service';
import { CollectionService } from '../../core/collection/collection.service';
import { Search } from './search';

const ORACLE_TEXT =
  'Flying. When this creature enters, draw a card. Whenever another creature you control dies, put a +1/+1 counter on this creature.';

function makeItem(overrides: Partial<CatalogSearchItem> = {}): CatalogSearchItem {
  return {
    card: {
      id: 'card-1',
      oracleId: 'oracle-1',
      name: 'Test Card',
      manaCost: '{2}{U}',
      manaValue: 3,
      typeLine: 'Creature — Spirit',
      oracleText: ORACLE_TEXT,
      colors: ['U'],
      colorIdentity: ['U'],
      keywords: ['Flying'],
      legalities: {},
      gameChanger: false,
      layout: null,
      power: '2',
      toughness: '3',
      loyalty: null,
      defense: null,
      ...overrides.card,
    },
    printing: null,
    faces: [],
    ownedCopies: 0,
    matchingCopies: 0,
    ...overrides,
  };
}

function makeResult(overrides: Partial<CatalogSearchResult> = {}): CatalogSearchResult {
  return {
    items: [makeItem()],
    total: 1,
    page: 1,
    pageSize: 25,
    facets: {
      sets: [],
      rarities: [{ value: 'rare', label: null, count: 12 }],
      colors: [],
      keywords: [],
      finishes: [],
      conditions: [],
      languages: [],
      locations: [],
    },
    ...overrides,
  };
}

function makeCatalog(search: ReturnType<typeof vi.fn>) {
  return {
    search,
    listLocations: vi.fn().mockResolvedValue([]),
    preparing: signal(false),
    preparedCards: signal(0),
    refreshCopies: vi.fn(),
  };
}

type CatalogStub = ReturnType<typeof makeCatalog>;

function configure(catalog: CatalogStub) {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: CatalogSearchService, useValue: catalog },
      { provide: CollectionService, useValue: {} },
      { provide: AuthService, useValue: { displayName: () => 'Alice' } },
    ],
  });
}

async function render(result: CatalogSearchResult = makeResult()) {
  const search = vi.fn().mockResolvedValue(result);
  configure(makeCatalog(search));

  const fixture = TestBed.createComponent(Search);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();

  return { fixture, search };
}

function query<T extends Element = HTMLElement>(
  root: Element | { nativeElement: HTMLElement },
  selector: string,
) {
  const host = root instanceof Element ? root : root.nativeElement;
  const element = host.querySelector(selector);
  if (element === null) throw new Error(`Missing element: ${selector}`);
  return element as T;
}

describe('Search', () => {
  it('re-runs the search when the sort direction changes and keeps it when the sort field changes', async () => {
    const { fixture, search } = await render();

    const direction = query<HTMLSelectElement>(fixture, 'select[aria-label="Sort direction"]');
    direction.value = 'desc';
    direction.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ direction: 'desc' }));

    const sort = query<HTMLSelectElement>(fixture, '#search-sort');
    sort.value = 'rarity';
    sort.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'rarity', direction: 'desc' }),
    );
    expect(fixture.componentInstance.filters().direction).toBe('desc');
  });

  it('announces the completed result count', async () => {
    const { fixture } = await render(makeResult({ total: 2 }));

    const announcement = query(fixture, '#search-announcement');
    expect(announcement.getAttribute('role')).toBe('status');
    expect(announcement.getAttribute('aria-live')).toBe('polite');
    expect(announcement.textContent).toContain('2 Cards');
    expect(query(fixture, '#search-result-count').textContent).toContain('2 Cards');
  });

  it('lets the full oracle text be expanded and collapsed', async () => {
    const { fixture } = await render();

    const card = query(fixture, 'article');
    const text = query(card, '#oracle-card-1');
    expect(text.className).toContain('line-clamp-2');

    const toggle = [...card.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Read more'),
    );
    expect(toggle).toBeDefined();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(toggle?.getAttribute('aria-controls')).toBe('oracle-card-1');

    toggle?.click();
    fixture.detectChanges();

    expect(query(card, '#oracle-card-1').className).not.toContain('line-clamp-2');
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(toggle?.textContent).toContain('Show less');
  });

  it('gives every power and toughness input a persistent visible label', async () => {
    const { fixture } = await render();

    const fields = [
      ['search-power-min', 'Power from'],
      ['search-power-max', 'Power to'],
      ['search-toughness-min', 'Toughness from'],
      ['search-toughness-max', 'Toughness to'],
      ['search-power-text', 'Power text'],
      ['search-toughness-text', 'Toughness text'],
    ] as const;

    for (const [id, text] of fields) {
      const input = query<HTMLInputElement>(fixture, `#${id}`);
      const label = query<HTMLLabelElement>(fixture, `label[for="${id}"]`);

      expect(label.textContent?.trim()).toBe(text);
      expect(input.getAttribute('aria-label')).toBeNull();
    }
  });

  it('renders facet counts with an inherited contrast color instead of reduced opacity', async () => {
    const { fixture } = await render();

    const rarity = query(fixture, '[role="group"][aria-label="Rarity"]');
    const count = query(rarity, 'button span');

    expect(count.textContent).toBe('12');
    expect(count.className).not.toContain('opacity-70');
    expect(count.className).toContain('text-inherit');
    expect(count.className).toContain('font-normal');
  });

  it('does not mark every result card as a page-level heading', async () => {
    const { fixture } = await render();

    const card = query(fixture, 'article');
    expect(card.querySelector('h2')).toBeNull();
    expect(query(card, 'h3').textContent).toContain('Test Card');
    expect(query(fixture, '#search-results-heading').textContent).toContain('Search results');
  });

  it('exposes scope toggles and chips as pressed-state buttons', async () => {
    const { fixture } = await render();

    const catalog = [
      ...query(fixture, '[aria-label="Search scope"]').querySelectorAll('button'),
    ].find((button) => button.textContent?.includes('Catalog'));
    const collection = [
      ...query(fixture, '[aria-label="Search scope"]').querySelectorAll('button'),
    ].find((button) => button.textContent?.includes('Collection'));
    expect(catalog?.getAttribute('aria-pressed')).toBe('true');
    expect(collection?.getAttribute('aria-pressed')).toBe('false');

    collection?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(collection?.getAttribute('aria-pressed')).toBe('true');
    expect(catalog?.getAttribute('aria-pressed')).toBe('false');

    const color = query<HTMLButtonElement>(
      fixture,
      '[role="group"][aria-label="Color identity"] button',
    );
    expect(color.getAttribute('aria-pressed')).toBe('false');
    color.click();
    fixture.detectChanges();
    expect(color.getAttribute('aria-pressed')).toBe('true');
  });

  it('collapses the filter panel on small screens through the shared panel', async () => {
    const { fixture } = await render();

    const toggle = query<HTMLButtonElement>(fixture, 'app-filter-panel button');
    const content = query(fixture, `#${toggle.getAttribute('aria-controls')}`);

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(content.className).toContain('hidden');

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(content.className).not.toContain('hidden');
  });

  it('keeps the current results visible while a refresh is loading', async () => {
    let resolveRefresh: ((result: CatalogSearchResult) => void) | undefined;
    const search = vi
      .fn()
      .mockResolvedValueOnce(makeResult())
      .mockImplementationOnce(
        () =>
          new Promise<CatalogSearchResult>((resolve) => {
            resolveRefresh = resolve;
          }),
      );

    configure(makeCatalog(search));

    const fixture = TestBed.createComponent(Search);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(query(fixture, 'article')).toBeTruthy();

    const pending = fixture.componentInstance.search();
    fixture.detectChanges();

    expect(query(fixture, 'article')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Updating results');
    expect(query(fixture, '#search-announcement').textContent?.trim()).toBe('');

    resolveRefresh?.(makeResult({ total: 1 }));
    await pending;
    fixture.detectChanges();

    expect(query(fixture, 'article')).toBeTruthy();
    expect(fixture.nativeElement.textContent).not.toContain('Updating results');
    expect(query(fixture, '#search-announcement').textContent).toContain('Search complete');
  });

  it('auto-applies text filters through the shared debounced filter model', async () => {
    const { fixture, search } = await render();
    const callsBefore = search.mock.calls.length;

    const input = query<HTMLInputElement>(fixture, '#search-query');
    input.value = 'Sol Ring';
    input.dispatchEvent(new Event('input'));

    expect(search.mock.calls.length).toBe(callsBefore);

    await new Promise((resolve) => setTimeout(resolve, 350));
    fixture.detectChanges();

    expect(search.mock.calls.length).toBe(callsBefore + 1);
    expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'Sol Ring' }));
  });
});
