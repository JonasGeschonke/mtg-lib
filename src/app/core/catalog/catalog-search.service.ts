import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from '../supabase/supabase.service';
import {
  CatalogIndex,
  CatalogPaletteResult,
  IndexedCopy,
  buildCatalogIndex,
  searchCatalogIndex,
  searchCatalogPalette,
} from './catalog-index';
import { CatalogCacheService } from './catalog-cache.service';

export type { CatalogPaletteResult };

export type SearchScope = 'catalog' | 'collection';
export type SearchSort = 'name' | 'mana_value' | 'color' | 'rarity' | 'release_date';
export type SortDirection = 'asc' | 'desc';
export type CardFinish = 'nonfoil' | 'foil' | 'etched';
export type CardCondition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';

/** Filter state owned by the search page and evaluated by the browser catalog index. */
export interface CatalogSearchFilters {
  readonly scope: SearchScope;
  readonly q: string;
  readonly typeLine: string;
  readonly colors: string[];
  readonly manaValueMin: number | null;
  readonly manaValueMax: number | null;
  readonly sets: string[];
  readonly rarities: string[];
  readonly commanderLegal: boolean;
  readonly keywords: string[];
  readonly powerMin: number | null;
  readonly powerMax: number | null;
  readonly powerText: string;
  readonly toughnessMin: number | null;
  readonly toughnessMax: number | null;
  readonly toughnessText: string;
  /** Catalog scope only: true = owned, false = unowned, null = either. */
  readonly owned: boolean | null;
  readonly locations: string[];
  readonly finishes: CardFinish[];
  readonly conditions: CardCondition[];
  readonly languages: string[];
  /** Collection filters: true = proxies only, false = genuine copies only, null = either. */
  readonly proxy: boolean | null;
  readonly sort: SearchSort;
  readonly direction: SortDirection;
  readonly page: number;
  readonly pageSize: number;
}

export interface FacetValue {
  readonly value: string;
  readonly label: string | null;
  readonly count: number;
}

export interface CatalogFacets {
  readonly sets: FacetValue[];
  readonly rarities: FacetValue[];
  readonly colors: FacetValue[];
  readonly keywords: FacetValue[];
  readonly finishes: FacetValue[];
  readonly conditions: FacetValue[];
  readonly languages: FacetValue[];
  readonly locations: FacetValue[];
}

export interface CatalogCard {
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
  readonly legalities: Record<string, string>;
  readonly gameChanger: boolean;
  readonly layout: string | null;
  readonly power: string | null;
  readonly toughness: string | null;
  readonly loyalty: string | null;
  readonly defense: string | null;
}

export interface CatalogFace {
  readonly faceIndex: number;
  readonly name: string;
  readonly manaCost: string | null;
  readonly typeLine: string | null;
  readonly oracleText: string | null;
  readonly colors: string[];
  readonly colorIdentity: string[];
  readonly power: string | null;
  readonly toughness: string | null;
  readonly loyalty: string | null;
  readonly defense: string | null;
  readonly imageUris: Record<string, string> | null;
}

export interface CatalogPrinting {
  readonly id: string;
  readonly scryfallId: string;
  readonly setCode: string;
  readonly setName: string | null;
  readonly collectorNumber: string;
  readonly language: string;
  readonly rarity: string;
  readonly finishes: CardFinish[];
  readonly releasedAt: string | null;
  readonly digital: boolean;
  readonly imageUris: Record<string, string> | null;
}

export interface CatalogSearchItem {
  readonly card: CatalogCard;
  readonly printing: CatalogPrinting | null;
  readonly faces: CatalogFace[];
  readonly ownedCopies: number;
  readonly matchingCopies: number;
}

export interface CatalogSearchResult {
  readonly items: CatalogSearchItem[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly facets: CatalogFacets;
}

export interface LocationOption {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
}

/** Shared catalog page size; the Collection table follows the same convention. */
export const SEARCH_PAGE_SIZE = 25;

export function defaultSearchFilters(): CatalogSearchFilters {
  return {
    scope: 'catalog',
    q: '',
    typeLine: '',
    colors: [],
    manaValueMin: null,
    manaValueMax: null,
    sets: [],
    rarities: [],
    commanderLegal: false,
    keywords: [],
    powerMin: null,
    powerMax: null,
    powerText: '',
    toughnessMin: null,
    toughnessMax: null,
    toughnessText: '',
    owned: null,
    locations: [],
    finishes: [],
    conditions: [],
    languages: [],
    proxy: null,
    sort: 'name',
    direction: 'asc',
    page: 1,
    pageSize: SEARCH_PAGE_SIZE,
  };
}

/**
 * Converts UI filter state into the snake_case-free JSON payload the database function reads.
 * Empty strings and empty selections are omitted so an untouched control never filters anything.
 */
export function toRpcFilters(filters: CatalogSearchFilters): Record<string, unknown> {
  const body: Record<string, unknown> = {
    scope: filters.scope,
    sort: filters.sort,
    direction: filters.direction,
    page: Math.max(1, Math.trunc(filters.page)),
    pageSize: Math.min(100, Math.max(1, Math.trunc(filters.pageSize))),
  };

  addText(body, 'q', filters.q);
  addText(body, 'typeLine', filters.typeLine);
  addTextArray(body, 'colors', filters.colors);
  addNumber(body, 'manaValueMin', filters.manaValueMin);
  addNumber(body, 'manaValueMax', filters.manaValueMax);
  addTextArray(body, 'sets', filters.sets);
  addTextArray(body, 'rarities', filters.rarities);
  addTextArray(body, 'keywords', filters.keywords);
  addNumber(body, 'powerMin', filters.powerMin);
  addNumber(body, 'powerMax', filters.powerMax);
  addText(body, 'powerText', filters.powerText);
  addNumber(body, 'toughnessMin', filters.toughnessMin);
  addNumber(body, 'toughnessMax', filters.toughnessMax);
  addText(body, 'toughnessText', filters.toughnessText);
  addTextArray(body, 'finishes', filters.finishes);
  addTextArray(body, 'conditions', filters.conditions);
  addTextArray(body, 'languages', filters.languages);
  addTextArray(body, 'locations', filters.locations);

  if (filters.commanderLegal) {
    body['commanderLegal'] = true;
  }

  if (filters.owned !== null) {
    body['owned'] = filters.owned;
  }

  if (filters.proxy !== null) {
    body['proxy'] = filters.proxy;
  }

  return body;
}

function addText(body: Record<string, unknown>, key: string, value: string): void {
  const trimmed = value.trim();
  if (trimmed.length > 0) {
    body[key] = trimmed;
  }
}

function addTextArray(body: Record<string, unknown>, key: string, values: readonly string[]): void {
  if (values.length > 0) {
    body[key] = [...values];
  }
}

function addNumber(body: Record<string, unknown>, key: string, value: number | null): void {
  if (value !== null && Number.isFinite(value)) {
    body[key] = value;
  }
}

interface IndexBase {
  readonly cards: Parameters<typeof buildCatalogIndex>[0];
  readonly faces: Parameters<typeof buildCatalogIndex>[1];
  readonly printings: Parameters<typeof buildCatalogIndex>[2];
  readonly locations: readonly LocationOption[];
}

const INDEX_PAGE_SIZE = 1000;

@Injectable({ providedIn: 'root' })
export class CatalogSearchService {
  private readonly _client = inject(SupabaseService).client;
  private readonly _cache = inject(CatalogCacheService);

  /** True while the browser index is being built for the first time this session. */
  readonly preparing = signal(false);
  readonly preparedCards = signal(0);

  private _base: Promise<IndexBase> | null = null;
  private _copies: Promise<readonly IndexedCopy[]> | null = null;
  private _index: CatalogIndex | null = null;
  private _refreshCatalog = false;

  /**
   * Searches the in-memory catalog index, then asks the database only for the Card details of
   * the visible page. Broad queries never reach the server as a filtering problem.
   */
  async search(filters: CatalogSearchFilters): Promise<CatalogSearchResult> {
    const index = await this.ensureIndex();
    const outcome = searchCatalogIndex(index, filters);
    const items = await this.fetchDetails(outcome.ids);

    return {
      items,
      total: outcome.total,
      page: Math.max(1, Math.trunc(filters.page)),
      pageSize: Math.min(100, Math.max(1, Math.trunc(filters.pageSize))),
      facets: outcome.facets,
    };
  }

  /**
   * Palette search over the same browser index. Cards are always local; the server is only
   * contacted to build the index once, never with the palette query.
   */
  async searchPalette(query: string, limit = 8): Promise<CatalogPaletteResult> {
    const index = await this.ensureIndex();
    return searchCatalogPalette(index, query, limit);
  }

  /**
   * Returns the browser catalog index, building it first when needed. Other features reuse this
   * index instead of growing the search service with their own queries.
   */
  async catalogIndex(): Promise<CatalogIndex> {
    return this.ensureIndex();
  }

  /** Reloads the signed-in User's active Card Copies; the catalog half of the index is kept. */
  refreshCopies(): void {
    this._copies = null;
    this._index = null;
  }

  /** Drops the whole index, for example after a catalog sync completes. */
  refresh(): void {
    this._base = null;
    this._copies = null;
    this._index = null;
    this._refreshCatalog = true;
    this.preparedCards.set(0);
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

  private async ensureIndex(): Promise<CatalogIndex> {
    if (this._index !== null) return this._index;

    this.preparing.set(true);
    try {
      this._base ??= this.loadBase().catch((error: unknown) => {
        this._base = null;
        throw error;
      });
      this._copies ??= this.loadCopies().catch((error: unknown) => {
        this._copies = null;
        throw error;
      });

      const [base, copies] = await Promise.all([this._base, this._copies]);
      this._index ??= buildCatalogIndex(
        base.cards,
        base.faces,
        base.printings,
        copies,
        base.locations,
      );
      return this._index;
    } finally {
      this.preparing.set(false);
    }
  }

  private async loadBase(): Promise<IndexBase> {
    const [version, locations] = await Promise.all([this.catalogVersion(), this.listLocations()]);

    if (version !== null && !this._refreshCatalog) {
      const cached = await this._cache.read(version);
      if (cached !== null) {
        this.preparedCards.set(cached.cards.length);
        return { ...cached, locations };
      }
    }

    const [cards, faces, printings] = await Promise.all([
      this.loadCards(),
      this.loadFaces(),
      this.loadPrintings(),
    ]);
    const base: IndexBase = { cards, faces, printings, locations };

    if (version !== null) {
      await this._cache.write(version, { cards, faces, printings });
    }
    this._refreshCatalog = false;

    return base;
  }

  /**
   * The daily sync timestamp is the catalog's freshness key. When it cannot be read, skip the
   * persistent cache entirely so stale data is never preferred over the live mirror.
   */
  private async catalogVersion(): Promise<string | null> {
    const { data, error } = await this._client
      .from('catalog_sync_state')
      .select('last_success_at')
      .maybeSingle();

    if (error !== null) return null;
    return (data?.last_success_at as string | null | undefined) ?? 'never';
  }

  private async loadCards(): Promise<Parameters<typeof buildCatalogIndex>[0]> {
    const cards: Parameters<typeof buildCatalogIndex>[0][number][] = [];
    let cursor: string | null = null;

    while (true) {
      let query = this._client
        .from('cards')
        .select(
          'id, oracle_id, name, mana_cost, mana_value, type_line, oracle_text, colors, color_identity, keywords, commander_legal, game_changer, layout, power, toughness, power_numeric, toughness_numeric, loyalty, defense',
        )
        .order('id')
        .limit(INDEX_PAGE_SIZE);

      if (cursor !== null) {
        query = query.gt('id', cursor);
      }

      const { data, error } = await query;
      if (error !== null) throw new Error(error.message);

      const rows = data ?? [];
      for (const row of rows) {
        cards.push({
          id: row.id as string,
          oracleId: row.oracle_id as string,
          name: row.name as string,
          manaCost: row.mana_cost as string | null,
          manaValue: numberOrNull(row.mana_value),
          typeLine: row.type_line as string | null,
          oracleText: row.oracle_text as string | null,
          colors: (row.colors ?? []) as string[],
          colorIdentity: (row.color_identity ?? []) as string[],
          keywords: (row.keywords ?? []) as string[],
          commanderLegal: row.commander_legal === true,
          gameChanger: row.game_changer === true,
          layout: row.layout as string | null,
          power: row.power as string | null,
          toughness: row.toughness as string | null,
          powerNumeric: numberOrNull(row.power_numeric),
          toughnessNumeric: numberOrNull(row.toughness_numeric),
          loyalty: row.loyalty as string | null,
          defense: row.defense as string | null,
        });
      }

      this.preparedCards.set(cards.length);
      if (rows.length < INDEX_PAGE_SIZE) break;
      cursor = rows[rows.length - 1].id as string;
    }

    return cards;
  }

  private async loadFaces(): Promise<Parameters<typeof buildCatalogIndex>[1]> {
    const faces: Parameters<typeof buildCatalogIndex>[1][number][] = [];
    let offset = 0;

    while (true) {
      const { data, error } = await this._client
        .from('card_faces')
        .select(
          'card_id, face_index, name, type_line, oracle_text, power, toughness, power_numeric, toughness_numeric',
        )
        .order('card_id')
        .order('face_index')
        .range(offset, offset + INDEX_PAGE_SIZE - 1);

      if (error !== null) throw new Error(error.message);

      const rows = data ?? [];
      for (const row of rows) {
        faces.push({
          cardId: row.card_id as string,
          faceIndex: Number(row.face_index),
          name: row.name as string,
          typeLine: row.type_line as string | null,
          oracleText: row.oracle_text as string | null,
          power: row.power as string | null,
          toughness: row.toughness as string | null,
          powerNumeric: numberOrNull(row.power_numeric),
          toughnessNumeric: numberOrNull(row.toughness_numeric),
        });
      }

      offset += rows.length;
      if (rows.length < INDEX_PAGE_SIZE) break;
    }

    return faces;
  }

  private async loadPrintings(): Promise<Parameters<typeof buildCatalogIndex>[2]> {
    const printings: Parameters<typeof buildCatalogIndex>[2][number][] = [];
    let cursor: string | null = null;

    while (true) {
      let query = this._client
        .from('printings')
        .select('id, card_id, set_code, set_name, rarity, released_at')
        .order('id')
        .limit(INDEX_PAGE_SIZE);

      if (cursor !== null) {
        query = query.gt('id', cursor);
      }

      const { data, error } = await query;
      if (error !== null) throw new Error(error.message);

      const rows = data ?? [];
      for (const row of rows) {
        printings.push({
          cardId: row.card_id as string,
          setCode: row.set_code as string,
          setName: row.set_name as string | null,
          rarity: row.rarity as string,
          releasedAt: row.released_at as string | null,
        });
      }

      if (rows.length < INDEX_PAGE_SIZE) break;
      cursor = rows[rows.length - 1].id as string;
    }

    return printings;
  }

  private async loadCopies(): Promise<readonly IndexedCopy[]> {
    const { data: userData, error: userError } = await this._client.auth.getUser();
    if (userError !== null) return [];

    const userId = userData.user?.id;
    if (userId === undefined) return [];

    const copies: IndexedCopy[] = [];
    let cursor: string | null = null;

    while (true) {
      let query = this._client
        .from('card_copies')
        .select('id, card_id, location_id, finish, condition, language, is_proxy')
        .eq('owner_id', userId)
        .is('archived_at', null)
        .order('id')
        .limit(INDEX_PAGE_SIZE);

      if (cursor !== null) {
        query = query.gt('id', cursor);
      }

      const { data, error } = await query;
      if (error !== null) throw new Error(error.message);

      const rows = data ?? [];
      for (const row of rows) {
        copies.push({
          id: row.id as string,
          cardId: row.card_id as string,
          locationId: row.location_id as string,
          finish: row.finish as CardFinish | null,
          condition: row.condition as CardCondition | null,
          language: row.language as string | null,
          proxy: row.is_proxy === true,
        });
      }

      if (rows.length < INDEX_PAGE_SIZE) break;
      cursor = rows[rows.length - 1].id as string;
    }

    return copies;
  }

  /** Fetches the full display payload for a page, passing only ids to the database. */
  private async fetchDetails(ids: readonly string[]): Promise<CatalogSearchItem[]> {
    if (ids.length === 0) return [];

    const byId = new Map<string, CatalogSearchItem>();
    for (let start = 0; start < ids.length; start += 100) {
      const chunk = ids.slice(start, start + 100);
      const { data, error } = await this._client.rpc('search_catalog', {
        filters: {
          ids: chunk,
          scope: 'catalog',
          sort: 'name',
          direction: 'asc',
          page: 1,
          pageSize: chunk.length,
          includeFacets: false,
        },
      });

      if (error !== null) throw new Error(error.message);
      if (data === null) throw new Error('The catalog search returned no data.');

      for (const item of (data as CatalogSearchResult).items) {
        byId.set(item.card.id, item);
      }
    }

    return ids
      .map((id) => byId.get(id))
      .filter((item): item is CatalogSearchItem => item !== undefined);
  }
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
