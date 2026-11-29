import { TestBed } from '@angular/core/testing';
import { SupabaseService } from '../supabase/supabase.service';
import {
  CatalogSearchItem,
  CatalogSearchService,
  defaultSearchFilters,
  toRpcFilters,
} from './catalog-search.service';

const CARD_ROW = {
  id: 'card-sol-ring',
  oracle_id: 'oracle-sol-ring',
  name: 'Sol Ring',
  mana_cost: '{1}',
  mana_value: 1,
  type_line: 'Artifact',
  oracle_text: '{T}: Add {C}{C}.',
  colors: [],
  color_identity: [],
  keywords: [],
  commander_legal: true,
  game_changer: false,
  layout: 'normal',
  power: null,
  toughness: null,
  power_numeric: null,
  toughness_numeric: null,
  loyalty: null,
  defense: null,
};

const ITEM: CatalogSearchItem = {
  card: {
    id: 'card-sol-ring',
    oracleId: 'oracle-sol-ring',
    name: 'Sol Ring',
    manaCost: '{1}',
    manaValue: 1,
    typeLine: 'Artifact',
    oracleText: '{T}: Add {C}{C}.',
    colors: [],
    colorIdentity: [],
    keywords: [],
    legalities: { commander: 'legal' },
    gameChanger: false,
    layout: 'normal',
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
  },
  printing: null,
  faces: [],
  ownedCopies: 0,
  matchingCopies: 0,
};

interface FakeRows {
  readonly cards?: readonly unknown[];
  readonly card_faces?: readonly unknown[];
  readonly printings?: readonly unknown[];
  readonly locations?: readonly unknown[];
}

function configure(client: unknown): CatalogSearchService {
  TestBed.configureTestingModule({
    providers: [{ provide: SupabaseService, useValue: { client } }],
  });
  return TestBed.inject(CatalogSearchService);
}

/** Minimal stand-in for the Supabase query builder: every filter returns the same chain. */
function fakeClient(rows: FakeRows, rpc: ReturnType<typeof vi.fn>): unknown {
  return {
    from: (table: keyof FakeRows) => {
      const tableChain: Record<string, unknown> = {};
      for (const method of ['select', 'order', 'limit', 'gt', 'range', 'eq', 'is']) {
        tableChain[method] = () => tableChain;
      }
      tableChain['then'] = (resolve: (value: unknown) => unknown) =>
        resolve({ data: [...(rows[table] ?? [])], error: null });
      return tableChain;
    },
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
    rpc,
  };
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
  it('loads the index once, filters on the device, and fetches only page details', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { items: [ITEM], total: 1, page: 1, pageSize: 1, facets: {} },
      error: null,
    });
    const service = configure(fakeClient({ cards: [CARD_ROW] }, rpc));

    const result = await service.search(defaultSearchFilters());

    expect(result.total).toBe(1);
    expect(result.items).toEqual([ITEM]);
    expect(result.facets.sets).toEqual([]);
    expect(rpc).toHaveBeenCalledWith('search_catalog', {
      filters: {
        ids: ['card-sol-ring'],
        scope: 'catalog',
        sort: 'name',
        direction: 'asc',
        page: 1,
        pageSize: 1,
        includeFacets: false,
      },
    });

    await service.search(defaultSearchFilters());
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('surfaces a database error from the details request', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'permission denied' } });
    const service = configure(fakeClient({ cards: [CARD_ROW] }, rpc));

    await expect(service.search(defaultSearchFilters())).rejects.toThrow('permission denied');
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
