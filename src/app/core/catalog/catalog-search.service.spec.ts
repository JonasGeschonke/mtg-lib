import { TestBed } from '@angular/core/testing';
import { SupabaseService } from '../supabase/supabase.service';
import {
  CatalogSearchResult,
  CatalogSearchService,
  defaultSearchFilters,
  toRpcFilters,
} from './catalog-search.service';

const EMPTY_RESULT: CatalogSearchResult = {
  items: [],
  total: 0,
  page: 1,
  pageSize: 25,
  facets: {
    sets: [],
    rarities: [],
    colors: [],
    keywords: [],
    finishes: [],
    conditions: [],
    languages: [],
    locations: [],
  },
};

function configure(client: unknown): CatalogSearchService {
  TestBed.configureTestingModule({
    providers: [{ provide: SupabaseService, useValue: { client } }],
  });
  return TestBed.inject(CatalogSearchService);
}

describe('toRpcFilters', () => {
  it('sends only the defaults when no filter is set', () => {
    expect(toRpcFilters(defaultSearchFilters())).toEqual({
      scope: 'catalog',
      sort: 'name',
      direction: 'asc',
      page: 1,
      pageSize: 25,
    });
  });

  it('trims text and omits empty selections', () => {
    const body = toRpcFilters({
      ...defaultSearchFilters(),
      q: '  bolts ',
      typeLine: '   ',
      colors: ['R'],
      sets: [],
      keywords: ['Flash'],
      manaValueMin: 0,
      powerText: ' * ',
    });

    expect(body['q']).toBe('bolts');
    expect(body).not.toHaveProperty('typeLine');
    expect(body).not.toHaveProperty('sets');
    expect(body['colors']).toEqual(['R']);
    expect(body['keywords']).toEqual(['Flash']);
    expect(body['manaValueMin']).toBe(0);
    expect(body['powerText']).toBe('*');
  });

  it('keeps genuine/proxy and ownership filters only when selected', () => {
    const body = toRpcFilters({
      ...defaultSearchFilters(),
      scope: 'collection',
      owned: true,
      proxy: false,
      commanderLegal: true,
      locations: ['7a3e2e3a-0000-4000-8000-000000000001'],
    });

    expect(body['scope']).toBe('collection');
    expect(body['owned']).toBe(true);
    expect(body['proxy']).toBe(false);
    expect(body['commanderLegal']).toBe(true);
    expect(body['locations']).toEqual(['7a3e2e3a-0000-4000-8000-000000000001']);
  });

  it('clamps pagination to the ranges the database accepts', () => {
    const body = toRpcFilters({ ...defaultSearchFilters(), page: 0, pageSize: 1000 });

    expect(body['page']).toBe(1);
    expect(body['pageSize']).toBe(100);
  });
});

describe('CatalogSearchService', () => {
  it('calls the search_catalog RPC with the mapped filters', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: EMPTY_RESULT, error: null });
    const service = configure({ rpc });

    const result = await service.search({ ...defaultSearchFilters(), q: 'bolt' });

    expect(result).toBe(EMPTY_RESULT);
    expect(rpc).toHaveBeenCalledWith('search_catalog', {
      filters: {
        scope: 'catalog',
        sort: 'name',
        direction: 'asc',
        page: 1,
        pageSize: 25,
        q: 'bolt',
      },
    });
  });

  it('surfaces a database error', async () => {
    const service = configure({
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: 'permission denied' } }),
    });

    await expect(service.search(defaultSearchFilters())).rejects.toThrow('permission denied');
  });

  it('rejects an empty response', async () => {
    const service = configure({
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    });

    await expect(service.search(defaultSearchFilters())).rejects.toThrow(
      'The catalog search returned no data.',
    );
  });

  it('maps Locations for the Collection filter', async () => {
    const order = vi.fn().mockResolvedValue({
      data: [{ id: 'location-1', name: 'Binder A', parent_id: null }],
      error: null,
    });
    const select = vi.fn().mockReturnValue({ order });
    const service = configure({ from: vi.fn().mockReturnValue({ select }) });

    await expect(service.listLocations()).resolves.toEqual([
      { id: 'location-1', name: 'Binder A', parentId: null },
    ]);
  });
});
