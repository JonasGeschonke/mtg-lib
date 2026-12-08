import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { SupabaseService } from '../supabase/supabase.service';
import {
  CollectionCopy,
  CollectionService,
  defaultCollectionFilters,
  groupCollectionCopies,
  toCollectionRpcFilters,
} from './collection.service';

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

function configure(client: unknown, userId = 'user-1'): CollectionService {
  TestBed.configureTestingModule({
    providers: [
      { provide: SupabaseService, useValue: { client } },
      { provide: AuthService, useValue: { user: () => ({ id: userId }) } },
    ],
  });
  return TestBed.inject(CollectionService);
}

describe('toCollectionRpcFilters', () => {
  it('sends page 1 at the unpaged size when no filter is set', () => {
    expect(toCollectionRpcFilters(defaultCollectionFilters())).toEqual({ page: 1, pageSize: 500 });
  });

  it('sends the requested page and page size', () => {
    expect(toCollectionRpcFilters(defaultCollectionFilters(), 3, 25)).toEqual({
      page: 3,
      pageSize: 25,
    });
  });

  it('clamps page and page size to the range the RPC accepts', () => {
    expect(toCollectionRpcFilters(defaultCollectionFilters(), 0, 0)).toEqual({
      page: 1,
      pageSize: 1,
    });
    expect(toCollectionRpcFilters(defaultCollectionFilters(), 2.9, 5000)).toEqual({
      page: 2,
      pageSize: 1000,
    });
  });

  it('trims text and omits empty selections', () => {
    const body = toCollectionRpcFilters({
      q: '  ring ',
      locations: ['location-1'],
      finishes: ['foil'],
      conditions: [],
      languages: ['ja'],
      proxy: false,
      archived: false,
    });

    expect(body['q']).toBe('ring');
    expect(body['locations']).toEqual(['location-1']);
    expect(body['finishes']).toEqual(['foil']);
    expect(body['languages']).toEqual(['ja']);
    expect(body['proxy']).toBe(false);
    expect(body).not.toHaveProperty('conditions');
    expect(body).not.toHaveProperty('archived');
  });

  it('asks for archived copies explicitly', () => {
    expect(toCollectionRpcFilters({ ...defaultCollectionFilters(), archived: true })).toEqual({
      page: 1,
      pageSize: 500,
      archived: true,
    });
  });
});

describe('groupCollectionCopies', () => {
  const copies = [
    makeCopy({ id: 'copy-1' }),
    makeCopy({
      id: 'copy-2',
      printing: {
        id: 'printing-2',
        setCode: 'lea',
        setName: 'Limited Edition Alpha',
        collectorNumber: '270',
        language: 'en',
        rarity: 'rare',
        finishes: ['nonfoil'],
        releasedAt: '1993-08-05',
        imageUris: null,
      },
      location: { id: 'location-2', name: 'Box B', parentId: null },
    }),
    makeCopy({
      id: 'copy-3',
      card: {
        id: 'card-2',
        oracleId: 'oracle-2',
        name: 'Arcane Signet',
        manaCost: '{2}',
        manaValue: 2,
        typeLine: 'Artifact',
        oracleText: null,
        colors: [],
        colorIdentity: [],
        keywords: [],
      },
      isProxy: true,
      printing: null,
    }),
  ];

  it('groups by Card and counts copies inside each group', () => {
    const groups = groupCollectionCopies(copies, 'card');

    expect(groups.map((group) => group.label)).toEqual(['Arcane Signet', 'Sol Ring']);
    expect(groups.find((group) => group.key === 'card-1')?.items).toHaveLength(2);
  });

  it('groups by Printing and keeps printings without a specific card together', () => {
    const groups = groupCollectionCopies(copies, 'printing');

    expect(groups.find((group) => group.key === 'printing-1')?.items).toHaveLength(1);
    expect(groups.find((group) => group.key === 'printing-2')?.items).toHaveLength(1);
    expect(groups.find((group) => group.key === 'card:card-2')?.label).toBe('No specific Printing');
  });

  it('groups by Location', () => {
    const groups = groupCollectionCopies(copies, 'location');

    expect(groups.find((group) => group.key === 'location-1')?.items).toHaveLength(2);
    expect(groups.find((group) => group.key === 'location-2')?.items).toHaveLength(1);
  });
});

describe('CollectionService', () => {
  it('calls list_collection_copies with the mapped filters and first page', async () => {
    const result = { items: [], total: 0, page: 1, pageSize: 500, truncated: false };
    const rpc = vi.fn().mockResolvedValue({ data: result, error: null });
    const service = configure({ rpc });

    await expect(service.listCopies({ ...defaultCollectionFilters(), q: 'ring' })).resolves.toBe(
      result,
    );
    expect(rpc).toHaveBeenCalledWith('list_collection_copies', {
      filters: { page: 1, pageSize: 500, q: 'ring' },
    });
  });

  it('requests a specific page and page size for the table', async () => {
    const result = { items: [], total: 60, page: 3, pageSize: 25, truncated: false };
    const rpc = vi.fn().mockResolvedValue({ data: result, error: null });
    const service = configure({ rpc });

    await service.listCopies(defaultCollectionFilters(), 3, 25);

    expect(rpc).toHaveBeenCalledWith('list_collection_copies', {
      filters: { page: 3, pageSize: 25 },
    });
  });

  it('can read only the total without loading a full page of Copies', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { items: [], total: 42, page: 1, pageSize: 1, truncated: true },
      error: null,
    });
    const service = configure({ rpc });

    await expect(service.countCopies(defaultCollectionFilters())).resolves.toBe(42);
    expect(rpc).toHaveBeenCalledWith('list_collection_copies', {
      filters: { page: 1, pageSize: 1 },
    });
  });

  it('creates one row per requested copy for the signed-in Owner', async () => {
    const select = vi.fn().mockResolvedValue({ data: [{ id: 'a' }, { id: 'b' }], error: null });
    const insert = vi.fn().mockReturnValue({ select });
    const service = configure({ from: vi.fn().mockReturnValue({ insert }) });

    const ids = await service.createCopies({
      cardId: 'card-1',
      printingId: 'printing-1',
      finish: 'foil',
      condition: 'NM',
      language: 'en',
      locationId: 'location-1',
      quantity: 2,
      proxy: false,
      purchasePrice: 4.5,
      purchaseCurrency: 'EUR',
      notes: null,
    });

    expect(ids).toEqual(['a', 'b']);
    expect(insert).toHaveBeenCalledTimes(1);
    const rows = insert.mock.calls[0][0] as Record<string, unknown>[];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      owner_id: 'user-1',
      custodian_id: 'user-1',
      finish: 'foil',
      condition: 'NM',
      is_proxy: false,
      purchase_price: 4.5,
      purchase_currency: 'EUR',
    });
  });

  it('reports an update that RLS did not apply as a non-owner edit', async () => {
    const select = vi.fn().mockResolvedValue({ data: [], error: null });
    const eq = vi.fn().mockReturnValue({ select });
    const update = vi.fn().mockReturnValue({ eq });
    const service = configure({ from: vi.fn().mockReturnValue({ update }) });

    await expect(service.updateCopy('copy-1', { notes: 'Mine' })).rejects.toThrow(
      'Only the Owner can edit this Card Copy.',
    );
  });

  it('archives an active Card Copy through the database function', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValue({ data: { id: 'copy-1', archivedAt: 'now' }, error: null });
    const service = configure({ rpc });

    await service.archiveCopy('copy-1');

    expect(rpc).toHaveBeenCalledWith('archive_card_copy', { target_id: 'copy-1' });
  });

  it('restores an archived Card Copy through the database function', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValue({ data: { id: 'copy-1', archivedAt: null }, error: null });
    const service = configure({ rpc });

    await service.restoreCopy('copy-1');

    expect(rpc).toHaveBeenCalledWith('restore_card_copy', { target_id: 'copy-1' });
  });
});
