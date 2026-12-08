import { TestBed } from '@angular/core/testing';
import { SupabaseService } from '../supabase/supabase.service';
import {
  LocationNode,
  LocationService,
  flattenLocationTree,
  locationAndDescendantIds,
  locationPathLabel,
  locationPathLabels,
} from './location.service';

function makeNode(
  overrides: Partial<LocationNode> & Pick<LocationNode, 'id' | 'name'>,
): LocationNode {
  return {
    parentId: null,
    locationType: 'box',
    isDeck: false,
    directCopies: 0,
    activeDirectCopies: 0,
    subtreeCopies: 0,
    activeSubtreeCopies: 0,
    childCount: 0,
    descendantLocationCount: 0,
    ...overrides,
  };
}

function configure(client: unknown): LocationService {
  TestBed.configureTestingModule({
    providers: [{ provide: SupabaseService, useValue: { client } }],
  });
  return TestBed.inject(LocationService);
}

describe('flattenLocationTree', () => {
  it('lists parents before their children with a depth', () => {
    const nodes = [
      makeNode({ id: 'b', name: 'Box B', parentId: 'a' }),
      makeNode({ id: 'a', name: 'Binder A' }),
      makeNode({ id: 'c', name: 'Case C' }),
      makeNode({ id: 'd', name: 'Sleeve D', parentId: 'b' }),
    ];

    expect(flattenLocationTree(nodes).map((row) => [row.node.id, row.depth])).toEqual([
      ['a', 0],
      ['b', 1],
      ['d', 2],
      ['c', 0],
    ]);
  });

  it('still shows orphaned rows instead of hiding them', () => {
    const nodes = [makeNode({ id: 'orphan', name: 'Orphan', parentId: 'missing' })];

    expect(flattenLocationTree(nodes)).toEqual([{ node: nodes[0], depth: 0 }]);
  });
});

describe('locationAndDescendantIds', () => {
  it('collects the Location and every descendant but not siblings', () => {
    const nodes = [
      makeNode({ id: 'a', name: 'A' }),
      makeNode({ id: 'b', name: 'B', parentId: 'a' }),
      makeNode({ id: 'c', name: 'C', parentId: 'b' }),
      makeNode({ id: 'sibling', name: 'Sibling' }),
    ];

    expect([...locationAndDescendantIds('a', nodes)].sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('locationPathLabels', () => {
  it('labels duplicate names with their full path', () => {
    const nodes = [
      makeNode({ id: 'case', name: 'Case' }),
      makeNode({ id: 'binder-a', name: 'Binder', parentId: 'case' }),
      makeNode({ id: 'binder-b', name: 'Binder', parentId: 'binder-a' }),
      makeNode({ id: 'trade', name: 'Trades' }),
    ];

    const labels = locationPathLabels(nodes);

    expect(labels.get('case')).toBe('Case');
    expect(labels.get('binder-a')).toBe('Case / Binder');
    expect(labels.get('binder-b')).toBe('Case / Binder / Binder');
    expect(locationPathLabel(nodes[2], nodes)).toBe('Case / Binder / Binder');
    expect(locationPathLabel(nodes[3], nodes)).toBe('Trades');
  });

  it('falls back to the Location name for an orphaned parent', () => {
    const nodes = [makeNode({ id: 'a', name: 'Loose Binder', parentId: 'missing' })];

    expect(locationPathLabels(nodes).get('a')).toBe('Loose Binder');
  });
});

describe('LocationService', () => {
  it('loads the tree through the database function', async () => {
    const nodes = [makeNode({ id: 'a', name: 'A' })];
    const rpc = vi.fn().mockResolvedValue({ data: nodes, error: null });
    const service = configure({ rpc });

    await expect(service.listLocations()).resolves.toEqual(nodes);
    expect(rpc).toHaveBeenCalledWith('list_locations');
  });

  it('loads Location detail with breadcrumbs, contents, and descendants', async () => {
    const detail = {
      location: { id: 'a', name: 'A' },
      breadcrumbs: [],
      counts: {},
      children: [],
      descendants: [],
      contents: [],
    };
    const rpc = vi.fn().mockResolvedValue({ data: detail, error: null });
    const service = configure({ rpc });

    await expect(service.getLocation('a')).resolves.toEqual(detail);
    expect(rpc).toHaveBeenCalledWith('location_detail', { target_id: 'a' });
  });

  it('creates a Location with an optional type and parent', async () => {
    const single = vi.fn().mockResolvedValue({
      data: { id: 'a', name: 'Binder A', parent_id: null, location_type: 'binder' },
      error: null,
    });
    const select = vi.fn().mockReturnValue({ single });
    const insert = vi.fn().mockReturnValue({ select });
    const service = configure({ from: vi.fn().mockReturnValue({ insert }) });

    await expect(
      service.createLocation({ name: '  Binder A ', parentId: null, locationType: 'binder' }),
    ).resolves.toEqual({
      id: 'a',
      name: 'Binder A',
      parentId: null,
      locationType: 'binder',
    });
    expect(insert).toHaveBeenCalledWith({
      name: 'Binder A',
      parent_id: null,
      location_type: 'binder',
    });
  });

  it('moves a subtree by reparenting the Location', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { location: { id: 'a' } }, error: null });
    const service = configure({ rpc });

    await service.moveLocation('a', 'b');

    expect(rpc).toHaveBeenCalledWith('move_location', {
      target_id: 'a',
      new_parent_id: 'b',
    });
  });

  it('moves direct contents or the whole subtree depending on the mode', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { movedCopies: 2 }, error: null });
    const service = configure({ rpc });

    await service.moveContents('a', 'b', 'contents');
    expect(rpc).toHaveBeenLastCalledWith('move_location_contents', {
      target_id: 'a',
      destination_id: 'b',
    });

    await service.moveContents('a', 'b', 'subtreeCopies');
    expect(rpc).toHaveBeenLastCalledWith('move_subtree_copies', {
      target_id: 'a',
      destination_id: 'b',
    });
  });

  it('bulk moves selected copies and reports the moved count', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { movedCopies: 2 }, error: null });
    const service = configure({ rpc });

    await expect(service.bulkMoveCopies(['copy-1', 'copy-2'], 'dest')).resolves.toBe(2);
    expect(rpc).toHaveBeenCalledWith('bulk_move_copies', {
      target_copy_ids: ['copy-1', 'copy-2'],
      destination_id: 'dest',
    });
  });

  it('skips the database when nothing is selected for a bulk move', async () => {
    const rpc = vi.fn();
    const service = configure({ rpc });

    await expect(service.bulkMoveCopies([], 'dest')).resolves.toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('deletes with an optional destination for a non-empty Location', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { deleted: true }, error: null });
    const service = configure({ rpc });

    await service.deleteLocation('a', 'b');
    expect(rpc).toHaveBeenCalledWith('delete_location', {
      target_id: 'a',
      destination_id: 'b',
    });
  });
});
