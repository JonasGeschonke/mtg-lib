import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../supabase/supabase.service';

export type LocationType = 'case' | 'binder' | 'box' | 'deck' | 'other';

export const LOCATION_TYPES: readonly LocationType[] = ['case', 'binder', 'box', 'deck', 'other'];

/** A Location summary from the tree, with its direct and subtree roll-ups. */
export interface LocationNode {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly locationType: LocationType | null;
  readonly isDeck: boolean;
  readonly directCopies: number;
  readonly activeDirectCopies: number;
  readonly subtreeCopies: number;
  readonly activeSubtreeCopies: number;
  readonly childCount: number;
  readonly descendantLocationCount: number;
}

export interface LocationBreadcrumb {
  readonly id: string;
  readonly name: string;
}

export interface LocationContent {
  readonly id: string;
  readonly cardName: string;
  readonly setCode: string | null;
  readonly collectorNumber: string | null;
  readonly finish: string | null;
  readonly condition: string | null;
  readonly isProxy: boolean;
  readonly archivedAt: string | null;
  readonly ownerName: string | null;
  readonly custodianName: string | null;
}

export interface LocationDescendant extends LocationNode {
  readonly depth: number;
}

export interface LocationCounts {
  readonly directCopies: number;
  readonly activeDirectCopies: number;
  readonly subtreeCopies: number;
  readonly activeSubtreeCopies: number;
  readonly childLocations: number;
  readonly descendantLocations: number;
}

export interface LocationDetailLocation {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly locationType: LocationType | null;
  readonly isDeck: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LocationDetail {
  readonly location: LocationDetailLocation;
  readonly breadcrumbs: LocationBreadcrumb[];
  readonly counts: LocationCounts;
  readonly children: LocationNode[];
  readonly descendants: LocationDescendant[];
  readonly contents: LocationContent[];
}

export interface LocationRecord {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly locationType: LocationType | null;
}

export interface LocationInput {
  readonly name: string;
  readonly parentId: string | null;
  readonly locationType: LocationType | null;
}

export interface MoveContentsResult {
  readonly movedCopies: number;
  readonly movedChildLocations?: number;
}

export type MoveContentsMode = 'contents' | 'subtreeCopies';

/** The minimum shape needed to label a Location option with its path. */
export type LocationLike = Pick<LocationNode, 'id' | 'name' | 'parentId'>;

/**
 * Labels every Location with its full path so options with duplicate names stay distinguishable,
 * for example "Case A / Binder B / Trades".
 */
export function locationPathLabels(
  locations: readonly LocationLike[],
): ReadonlyMap<string, string> {
  const byId = new Map(locations.map((location) => [location.id, location]));
  const labels = new Map<string, string>();

  const resolve = (location: LocationLike): string => {
    const known = labels.get(location.id);
    if (known !== undefined) return known;

    const names: string[] = [];
    const visited = new Set<string>();
    let current: LocationLike | undefined = location;

    while (current !== undefined && !visited.has(current.id)) {
      visited.add(current.id);
      names.unshift(current.name);
      current = current.parentId === null ? undefined : byId.get(current.parentId);
    }

    const label = names.join(' / ');
    labels.set(location.id, label);
    return label;
  };

  for (const location of locations) {
    resolve(location);
  }

  return labels;
}

export function locationPathLabel(
  location: LocationLike,
  locations: readonly LocationLike[],
): string {
  return locationPathLabels(locations).get(location.id) ?? location.name;
}

export interface LocationTreeRow {
  readonly node: LocationNode;
  readonly depth: number;
}

/** Flattens the Location tree into depth-first rows for indented navigation. */
export function flattenLocationTree(nodes: readonly LocationNode[]): LocationTreeRow[] {
  const childrenByParent = new Map<string | null, LocationNode[]>();

  for (const node of nodes) {
    const siblings = childrenByParent.get(node.parentId) ?? [];
    siblings.push(node);
    childrenByParent.set(node.parentId, siblings);
  }

  for (const siblings of childrenByParent.values()) {
    siblings.sort(
      (left, right) =>
        left.name.localeCompare(right.name, 'en', { sensitivity: 'base' }) ||
        left.id.localeCompare(right.id),
    );
  }

  const rows: LocationTreeRow[] = [];
  const visiting = new Set<string>();

  const visit = (parentId: string | null, depth: number): void => {
    for (const node of childrenByParent.get(parentId) ?? []) {
      if (visiting.has(node.id)) continue;
      visiting.add(node.id);
      rows.push({ node, depth });
      visit(node.id, depth + 1);
    }
  };

  visit(null, 0);

  // Defensive: show anything orphaned by bad data rather than hiding it.
  for (const node of nodes) {
    if (!visiting.has(node.id)) {
      rows.push({ node, depth: 0 });
    }
  }

  return rows;
}

/** A Location and its descendants cannot become their own parent or destination. */
export function locationAndDescendantIds(
  locationId: string,
  nodes: readonly LocationNode[],
): Set<string> {
  const descendants = new Set<string>([locationId]);
  let changed = true;

  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (node.parentId !== null && descendants.has(node.parentId) && !descendants.has(node.id)) {
        descendants.add(node.id);
        changed = true;
      }
    }
  }

  return descendants;
}

@Injectable({ providedIn: 'root' })
export class LocationService {
  private readonly _client = inject(SupabaseService).client;

  async listLocations(): Promise<LocationNode[]> {
    const { data, error } = await this._client.rpc('list_locations');

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data ?? []) as LocationNode[];
  }

  async getLocation(id: string): Promise<LocationDetail | null> {
    const { data, error } = await this._client.rpc('location_detail', { target_id: id });

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data as LocationDetail | null) ?? null;
  }

  async createLocation(input: LocationInput): Promise<LocationRecord> {
    const name = input.name.trim();
    if (name.length === 0) {
      throw new Error('A Location needs a name.');
    }

    const { data, error } = await this._client
      .from('locations')
      .insert({
        name,
        parent_id: input.parentId,
        location_type: input.locationType,
      })
      .select('id, name, parent_id, location_type')
      .single();

    if (error !== null) {
      throw new Error(error.message);
    }

    return mapRecord(data);
  }

  async updateLocation(id: string, input: LocationInput): Promise<LocationRecord> {
    const name = input.name.trim();
    if (name.length === 0) {
      throw new Error('A Location needs a name.');
    }

    const { data, error } = await this._client
      .from('locations')
      .update({
        name,
        parent_id: input.parentId,
        location_type: input.locationType,
      })
      .eq('id', id)
      .select('id, name, parent_id, location_type')
      .single();

    if (error !== null) {
      throw new Error(error.message);
    }

    return mapRecord(data);
  }

  /** Reparents a Location and its subtree; contained Card Copies stay where they are. */
  async moveLocation(id: string, parentId: string | null): Promise<LocationDetail> {
    const { data, error } = await this._client.rpc('move_location', {
      target_id: id,
      new_parent_id: parentId,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as LocationDetail;
  }

  /**
   * Moves either this Location's direct contents and child Locations, or every Card Copy in the
   * whole subtree. Each affected Card Copy gets its own Movement from the database trigger.
   */
  async moveContents(
    id: string,
    destinationId: string,
    mode: MoveContentsMode,
  ): Promise<MoveContentsResult> {
    const { data, error } = await this._client.rpc(
      mode === 'subtreeCopies' ? 'move_subtree_copies' : 'move_location_contents',
      { target_id: id, destination_id: destinationId },
    );

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as MoveContentsResult;
  }

  async bulkMoveCopies(copyIds: readonly string[], destinationId: string): Promise<number> {
    if (copyIds.length === 0) return 0;

    const { data, error } = await this._client.rpc('bulk_move_copies', {
      target_copy_ids: [...copyIds],
      destination_id: destinationId,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return Number((data as { movedCopies?: number } | null)?.movedCopies ?? 0);
  }

  /**
   * Guided deletion. An empty Location has no destination; a non-empty one is emptied first by
   * moving its contents and child Locations, then deleted. Decks cannot be deleted.
   */
  async deleteLocation(id: string, destinationId: string | null): Promise<void> {
    const { error } = await this._client.rpc('delete_location', {
      target_id: id,
      destination_id: destinationId,
    });

    if (error !== null) {
      throw new Error(error.message);
    }
  }
}

function mapRecord(row: Record<string, unknown>): LocationRecord {
  return {
    id: row['id'] as string,
    name: row['name'] as string,
    parentId: (row['parent_id'] as string | null) ?? null,
    locationType: (row['location_type'] as LocationType | null) ?? null,
  };
}
