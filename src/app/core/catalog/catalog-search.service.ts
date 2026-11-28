import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../supabase/supabase.service';

export type SearchScope = 'catalog' | 'collection';
export type SearchSort = 'name' | 'mana_value' | 'color' | 'rarity' | 'release_date';
export type SortDirection = 'asc' | 'desc';
export type CardFinish = 'nonfoil' | 'foil' | 'etched';
export type CardCondition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';

/** Filter state owned by the search page and sent to `search_catalog()`. */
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
    pageSize: 25,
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

@Injectable({ providedIn: 'root' })
export class CatalogSearchService {
  private readonly _client = inject(SupabaseService).client;

  async search(filters: CatalogSearchFilters): Promise<CatalogSearchResult> {
    const { data, error } = await this._client.rpc('search_catalog', {
      filters: toRpcFilters(filters),
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    if (data === null) {
      throw new Error('The catalog search returned no data.');
    }

    return data as CatalogSearchResult;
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
}
