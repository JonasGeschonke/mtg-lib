import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import {
  SEARCH_PAGE_SIZE,
  type CardCondition,
  type CardFinish,
  type LocationOption,
} from '../catalog/catalog-search.service';
import { SupabaseService } from '../supabase/supabase.service';

export interface CollectionCard {
  readonly id: string;
  readonly oracleId: string;
  readonly name: string;
  readonly manaCost: string | null;
  readonly manaValue: number | null;
  readonly typeLine: string | null;
  readonly oracleText: string | null;
  readonly colors: string[];
  readonly colorIdentity: string[];
  readonly keywords: string[];
}

export interface CollectionPrinting {
  readonly id: string;
  readonly setCode: string;
  readonly setName: string | null;
  readonly collectorNumber: string;
  readonly language: string;
  readonly rarity: string;
  readonly finishes: CardFinish[];
  readonly releasedAt: string | null;
  readonly imageUris: Record<string, string> | null;
}

export interface PersonRef {
  readonly id: string;
  readonly displayName: string | null;
}

export interface LocationRef {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
}

/** One Card Copy as shown on the Collection page and the copy detail page. */
export interface CollectionCopy {
  readonly id: string;
  readonly finish: CardFinish | null;
  readonly condition: CardCondition | null;
  readonly language: string | null;
  readonly isProxy: boolean;
  readonly purchasePrice: number | null;
  readonly purchaseCurrency: string | null;
  readonly notes: string | null;
  readonly createdAt: string;
  readonly archivedAt: string | null;
  readonly card: CollectionCard;
  readonly printing: CollectionPrinting | null;
  readonly location: LocationRef;
  readonly owner: PersonRef;
  readonly custodian: PersonRef;
}

export type CopyDetail = CollectionCopy;

export interface CollectionResult {
  readonly items: CollectionCopy[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly truncated: boolean;
}

export type CollectionGroupBy = 'card' | 'printing' | 'location';

export interface CollectionFilters {
  readonly q: string;
  readonly locations: string[];
  readonly finishes: CardFinish[];
  readonly conditions: CardCondition[];
  readonly languages: string[];
  /** true = Proxies only, false = genuine copies only, null = either. */
  readonly proxy: boolean | null;
  /** false (default) = active copies only, true = archived copies only. */
  readonly archived: boolean;
}

export interface CollectionGroup {
  readonly key: string;
  readonly label: string;
  readonly sublabel: string | null;
  readonly items: CollectionCopy[];
}

export type MovementType =
  'created' | 'location_change' | 'custody_change' | 'loan' | 'return' | 'archived' | 'restored';

export interface MovementEntry {
  readonly id: string;
  readonly movementType: MovementType;
  readonly fromLocationName: string | null;
  readonly toLocationName: string | null;
  readonly fromCustodianName: string | null;
  readonly toCustodianName: string | null;
  readonly actorName: string | null;
  readonly note: string | null;
  readonly createdAt: string;
}

export interface NewCopyInput {
  readonly cardId: string;
  readonly printingId: string | null;
  readonly finish: CardFinish | null;
  readonly condition: CardCondition | null;
  readonly language: string | null;
  readonly locationId: string;
  readonly quantity: number;
  readonly proxy: boolean;
  readonly purchasePrice: number | null;
  readonly purchaseCurrency: string | null;
  readonly notes: string | null;
}

export interface CopyUpdate {
  readonly finish?: CardFinish | null;
  readonly condition?: CardCondition | null;
  readonly language?: string | null;
  readonly locationId?: string;
  readonly purchasePrice?: number | null;
  readonly purchaseCurrency?: string | null;
  readonly notes?: string | null;
}

export function defaultCollectionFilters(): CollectionFilters {
  return {
    q: '',
    locations: [],
    finishes: [],
    conditions: [],
    languages: [],
    proxy: null,
    archived: false,
  };
}

/** The list view loads a single generous page and warns when more Copies match. */
export const COLLECTION_UNPAGED_PAGE_SIZE = 500;

/** The table pages at the same size as the Search page. */
export const COLLECTION_TABLE_PAGE_SIZE = SEARCH_PAGE_SIZE;

/** The largest page the listing RPC will return. */
export const COLLECTION_MAX_PAGE_SIZE = 1000;

/** Converts the Collection filter state into the JSON payload the database function reads. */
export function toCollectionRpcFilters(
  filters: CollectionFilters,
  page = 1,
  pageSize = COLLECTION_UNPAGED_PAGE_SIZE,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    page: Math.max(1, Math.trunc(page)),
    pageSize: Math.min(COLLECTION_MAX_PAGE_SIZE, Math.max(1, Math.trunc(pageSize))),
  };

  const query = filters.q.trim();
  if (query.length > 0) body['q'] = query;
  if (filters.locations.length > 0) body['locations'] = [...filters.locations];
  if (filters.finishes.length > 0) body['finishes'] = [...filters.finishes];
  if (filters.conditions.length > 0) body['conditions'] = [...filters.conditions];
  if (filters.languages.length > 0) body['languages'] = [...filters.languages];
  if (filters.proxy !== null) body['proxy'] = filters.proxy;
  if (filters.archived) body['archived'] = true;

  return body;
}

/**
 * Groups Card Copies for display. Copies keep their server order inside a group; groups are
 * sorted by their visible label so the page stays predictable as filters change.
 */
export function groupCollectionCopies(
  copies: readonly CollectionCopy[],
  groupBy: CollectionGroupBy,
): CollectionGroup[] {
  const groups = new Map<
    string,
    { label: string; sublabel: string | null; items: CollectionCopy[] }
  >();

  for (const copy of copies) {
    const summary = groupSummary(copy, groupBy);
    const existing = groups.get(summary.key);

    if (existing === undefined) {
      groups.set(summary.key, {
        label: summary.label,
        sublabel: summary.sublabel,
        items: [copy],
      });
    } else {
      existing.items.push(copy);
    }
  }

  return [...groups.entries()]
    .map(([key, group]) => ({ key, ...group }))
    .sort(
      (left, right) =>
        left.label.localeCompare(right.label, 'en', { sensitivity: 'base' }) ||
        left.key.localeCompare(right.key),
    );
}

function groupSummary(
  copy: CollectionCopy,
  groupBy: CollectionGroupBy,
): { key: string; label: string; sublabel: string | null } {
  switch (groupBy) {
    case 'card':
      return {
        key: copy.card.id,
        label: copy.card.name,
        sublabel: copy.card.typeLine,
      };
    case 'printing':
      return {
        key: copy.printing?.id ?? `card:${copy.card.id}`,
        label:
          copy.printing === null
            ? 'No specific Printing'
            : `${copy.printing.setCode.toUpperCase()} · ${copy.printing.collectorNumber}`,
        sublabel:
          copy.printing === null
            ? copy.card.name
            : `${copy.card.name} — ${copy.printing.setName ?? copy.printing.setCode}`,
      };
    case 'location':
      return {
        key: copy.location.id,
        label: copy.location.name,
        sublabel: null,
      };
  }
}

export function printingImage(printing: CollectionPrinting | null): string | null {
  if (printing === null) return null;
  return printing.imageUris?.['normal'] ?? printing.imageUris?.['small'] ?? null;
}

export function movementTypeLabel(type: MovementType): string {
  switch (type) {
    case 'created':
      return 'Created';
    case 'location_change':
      return 'Location change';
    case 'custody_change':
      return 'Custody change';
    case 'loan':
      return 'Loaned';
    case 'return':
      return 'Returned';
    case 'archived':
      return 'Archived';
    case 'restored':
      return 'Restored';
  }
}

@Injectable({ providedIn: 'root' })
export class CollectionService {
  private readonly _client = inject(SupabaseService).client;
  private readonly _auth = inject(AuthService);

  async listCopies(
    filters: CollectionFilters,
    page = 1,
    pageSize = COLLECTION_UNPAGED_PAGE_SIZE,
  ): Promise<CollectionResult> {
    return this.queryCopies(filters, page, pageSize);
  }

  /** Reads just the number of matching Copies without loading a page of rows. */
  async countCopies(filters: CollectionFilters): Promise<number> {
    const result = await this.queryCopies(filters, 1, 1);
    return result.total;
  }

  private async queryCopies(
    filters: CollectionFilters,
    page: number,
    pageSize: number,
  ): Promise<CollectionResult> {
    const { data, error } = await this._client.rpc('list_collection_copies', {
      filters: toCollectionRpcFilters(filters, page, pageSize),
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    if (data === null) {
      throw new Error('The Collection query returned no data.');
    }

    return data as CollectionResult;
  }

  async getCopy(id: string): Promise<CopyDetail | null> {
    const { data, error } = await this._client.rpc('card_copy_detail', { target_id: id });

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data as CopyDetail | null) ?? null;
  }

  async listMovements(
    copyId: string,
    page = 1,
    pageSize = 20,
  ): Promise<{ items: MovementEntry[]; total: number }> {
    const offset = Math.max(0, page - 1) * pageSize;
    const { data, error, count } = await this._client
      .from('movements')
      .select(
        'id, movement_type, from_location_name, to_location_name, from_custodian_name, to_custodian_name, note, created_at, actor:profiles!movements_actor_id_fkey(display_name)',
        { count: 'exact' },
      )
      .eq('copy_id', copyId)
      .order('created_at', { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error !== null) {
      throw new Error(error.message);
    }

    return {
      items: (data ?? []).map((row) => ({
        id: row.id as string,
        movementType: row.movement_type as MovementType,
        fromLocationName: row.from_location_name as string | null,
        toLocationName: row.to_location_name as string | null,
        fromCustodianName: row.from_custodian_name as string | null,
        toCustodianName: row.to_custodian_name as string | null,
        actorName: actorName(row.actor),
        note: row.note as string | null,
        createdAt: row.created_at as string,
      })),
      total: count ?? 0,
    };
  }

  /** Printings already mirrored for a Card, newest first, for the add and edit forms. */
  async listPrintings(cardId: string): Promise<CollectionPrinting[]> {
    const { data, error } = await this._client
      .from('printings')
      .select(
        'id, set_code, set_name, collector_number, language, rarity, finishes, released_at, image_uris',
      )
      .eq('card_id', cardId)
      .order('released_at', { ascending: false, nullsFirst: false })
      .order('set_code')
      .order('collector_number');

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data ?? []).map((row) => ({
      id: row.id as string,
      setCode: row.set_code as string,
      setName: row.set_name as string | null,
      collectorNumber: row.collector_number as string,
      language: row.language as string,
      rarity: row.rarity as string,
      finishes: (row.finishes ?? []) as CardFinish[],
      releasedAt: row.released_at as string | null,
      imageUris: row.image_uris as Record<string, string> | null,
    }));
  }

  async listLocations(): Promise<LocationOption[]> {
    const { data, error } = await this._client
      .from('locations')
      .select('id, name, parent_id')
      .order('name');

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      parentId: row.parent_id as string | null,
    }));
  }

  async createLocation(name: string): Promise<LocationRef> {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      throw new Error('A Location needs a name.');
    }

    const { data, error } = await this._client
      .from('locations')
      .insert({ name: trimmed, location_type: 'other' })
      .select('id, name, parent_id')
      .single();

    if (error !== null) {
      throw new Error(error.message);
    }

    return {
      id: data.id as string,
      name: data.name as string,
      parentId: data.parent_id as string | null,
    };
  }

  /** Creates one Card Copy per requested quantity; each copy gets its own initial Movement. */
  async createCopies(input: NewCopyInput): Promise<string[]> {
    const userId = this._auth.user()?.id;
    if (userId === undefined) {
      throw new Error('Sign in before adding a Card Copy.');
    }

    const quantity = Math.min(99, Math.max(1, Math.trunc(input.quantity)));
    const row = {
      owner_id: userId,
      custodian_id: userId,
      location_id: input.locationId,
      card_id: input.cardId,
      printing_id: input.printingId,
      finish: input.proxy ? null : input.finish,
      condition: input.proxy ? null : input.condition,
      language: input.language,
      is_proxy: input.proxy,
      purchase_price: input.purchasePrice,
      purchase_currency: input.purchaseCurrency,
      notes: input.notes,
    };

    const { data, error } = await this._client
      .from('card_copies')
      .insert(Array.from({ length: quantity }, () => row))
      .select('id');

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data ?? []).map((created) => created.id as string);
  }

  async updateCopy(id: string, update: CopyUpdate): Promise<void> {
    const patch: Record<string, unknown> = {};

    if (update.finish !== undefined) patch['finish'] = update.finish;
    if (update.condition !== undefined) patch['condition'] = update.condition;
    if (update.language !== undefined) patch['language'] = update.language;
    if (update.locationId !== undefined) patch['location_id'] = update.locationId;
    if (update.purchasePrice !== undefined) patch['purchase_price'] = update.purchasePrice;
    if (update.purchaseCurrency !== undefined) patch['purchase_currency'] = update.purchaseCurrency;
    if (update.notes !== undefined) patch['notes'] = update.notes;

    const { data, error } = await this._client
      .from('card_copies')
      .update(patch)
      .eq('id', id)
      .select('id');

    if (error !== null) {
      throw new Error(error.message);
    }

    if ((data ?? []).length === 0) {
      throw new Error('Only the Owner can edit this Card Copy.');
    }
  }

  /** Archives a Copy, which hides it from active lists and unassigns its Deck Slots. */
  async archiveCopy(id: string): Promise<void> {
    const { data, error } = await this._client.rpc('archive_card_copy', { target_id: id });

    if (error !== null) {
      throw new Error(error.message);
    }

    if (data === null) {
      throw new Error('The Card Copy could not be archived.');
    }
  }

  /** Restores an archived Copy to active lists; its Movement history is retained. */
  async restoreCopy(id: string): Promise<void> {
    const { data, error } = await this._client.rpc('restore_card_copy', { target_id: id });

    if (error !== null) {
      throw new Error(error.message);
    }

    if (data === null) {
      throw new Error('The Card Copy could not be restored.');
    }
  }
}

/** PostgREST returns the embedded actor as an object for this many-to-one relation. */
function actorName(actor: unknown): string | null {
  const profile = Array.isArray(actor) ? actor[0] : actor;
  if (typeof profile !== 'object' || profile === null) return null;
  const displayName = (profile as { display_name?: unknown }).display_name;
  return typeof displayName === 'string' ? displayName : null;
}
