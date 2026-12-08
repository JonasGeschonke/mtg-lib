import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight, lucidePlus, lucideSearch, lucideX } from '@ng-icons/lucide';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCheckboxImports } from '@spartan-ng/helm/checkbox';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import {
  CatalogFacets,
  CatalogSearchFilters,
  CatalogSearchItem,
  CatalogSearchResult,
  CatalogSearchService,
  CardCondition,
  CardFinish,
  LocationOption,
  SearchScope,
  SearchSort,
  SortDirection,
  defaultSearchFilters,
} from '../../core/catalog/catalog-search.service';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { FilterChip, FilterGroup } from '../../shared/ui/filter-chip/filter-chip';
import { FilterPanel } from '../../shared/ui/filter-panel/filter-panel';
import { InlineBusy } from '../../shared/ui/inline-busy/inline-busy';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { LocationPathPipe } from '../../shared/ui/location-path/location-path.pipe';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Pagination } from '../../shared/ui/pagination/pagination';
import { AppSelect } from '../../shared/ui/select/app-select';
import { debouncedFilter } from '../../shared/util/filter-apply';
import { AddCopyDialog } from '../collection/add-copy-dialog/add-copy-dialog';
import { ClampText } from './clamp-text';

const EMPTY_FACETS: CatalogFacets = {
  sets: [],
  rarities: [],
  colors: [],
  keywords: [],
  finishes: [],
  conditions: [],
  languages: [],
  locations: [],
};

const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'] as const;
const FINISHES: readonly CardFinish[] = ['nonfoil', 'foil', 'etched'];
const CONDITIONS: readonly CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const SORTS: readonly { value: SearchSort; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'mana_value', label: 'Mana value' },
  { value: 'color', label: 'Color' },
  { value: 'rarity', label: 'Rarity' },
  { value: 'release_date', label: 'Release date' },
];

type ArrayFilterKey =
  | 'colors'
  | 'sets'
  | 'rarities'
  | 'keywords'
  | 'finishes'
  | 'conditions'
  | 'languages'
  | 'locations';

@Component({
  selector: 'app-search',
  imports: [
    RouterLink,
    NgIcon,
    HlmBadgeImports,
    HlmButtonImports,
    HlmCardImports,
    HlmCheckboxImports,
    HlmInputImports,
    HlmLabelImports,
    EmptyState,
    ErrorState,
    FilterChip,
    FilterGroup,
    FilterPanel,
    InlineBusy,
    LoadingState,
    LocationPathPipe,
    PageHeader,
    Pagination,
    AppSelect,
    AddCopyDialog,
    ClampText,
  ],
  providers: [
    provideIcons({
      lucideChevronRight,
      lucidePlus,
      lucideSearch,
      lucideX,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './search.html',
})
export class Search {
  private readonly _service = inject(CatalogSearchService);
  private readonly _route = inject(ActivatedRoute);
  private readonly _addCopy = viewChild.required(AddCopyDialog);

  readonly filters = signal<CatalogSearchFilters>(defaultSearchFilters());
  readonly result = signal<CatalogSearchResult | null>(null);
  readonly loading = signal(true);
  readonly preparing = this._service.preparing;
  readonly preparedCards = this._service.preparedCards;
  readonly errorMessage = signal<string | null>(null);
  readonly locations = signal<LocationOption[]>([]);
  readonly announcement = signal('');

  readonly facets = computed(() => this.result()?.facets ?? EMPTY_FACETS);
  readonly totalPages = computed(() => {
    const result = this.result();
    return result === null ? 1 : Math.max(1, Math.ceil(result.total / result.pageSize));
  });

  readonly activeFilterCount = computed(() => {
    const filters = this.filters();
    let count =
      filters.colors.length +
      filters.sets.length +
      filters.rarities.length +
      filters.keywords.length +
      filters.finishes.length +
      filters.conditions.length +
      filters.languages.length +
      filters.locations.length;

    if (filters.q.trim() !== '') count++;
    if (filters.typeLine.trim() !== '') count++;
    if (filters.manaValueMin !== null) count++;
    if (filters.manaValueMax !== null) count++;
    if (filters.powerMin !== null) count++;
    if (filters.powerMax !== null) count++;
    if (filters.powerText.trim() !== '') count++;
    if (filters.toughnessMin !== null) count++;
    if (filters.toughnessMax !== null) count++;
    if (filters.toughnessText.trim() !== '') count++;
    if (filters.commanderLegal) count++;
    if (filters.owned !== null) count++;
    if (filters.proxy !== null) count++;

    return count;
  });

  private readonly _applyFilters = debouncedFilter(() => void this.search());

  readonly colors = COLORS;
  readonly finishes = FINISHES;
  readonly conditions = CONDITIONS;
  readonly sorts = SORTS;

  private _requestId = 0;

  constructor() {
    void this.loadLocations();

    // Deep links such as /search?q=Sol%20Ring prefill the page and run the same local search.
    this._route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const patch: {
        q?: string;
        scope?: SearchScope;
        sort?: SearchSort;
        direction?: SortDirection;
      } = {};
      const query = params.get('q');
      const scope = params.get('scope');
      const sort = params.get('sort') as SearchSort | null;
      const direction = params.get('direction') as SortDirection | null;

      patch.q = query ?? '';
      if (scope === 'catalog' || scope === 'collection') patch.scope = scope;
      if (sort !== null && SORTS.some((option) => option.value === sort)) patch.sort = sort;
      if (direction === 'asc' || direction === 'desc') patch.direction = direction;

      if (Object.keys(patch).length > 0) {
        this.filters.update((filters) => ({ ...filters, ...patch, page: 1 }));
      }
      void this.search();
    });
  }

  private async loadLocations(): Promise<void> {
    try {
      this.locations.set(await this._service.listLocations());
    } catch {
      // A missing Location list should not stop catalog search from working.
      this.locations.set([]);
    }
  }

  async search(page?: number): Promise<void> {
    const pageChanged = page !== undefined && page !== this.filters().page;
    if (page !== undefined) {
      this.filters.update((filters) => ({ ...filters, page }));
    }

    if (pageChanged) {
      scrollToTop();
    }

    const requestId = ++this._requestId;
    this.loading.set(true);
    this.errorMessage.set(null);
    this.announcement.set('');

    try {
      const result = await this._service.search(this.filters());
      if (requestId !== this._requestId) {
        return;
      }
      this.result.set(result);
      this.announcement.set(describeResult(result));
    } catch (error) {
      if (requestId !== this._requestId) {
        return;
      }
      this.errorMessage.set(error instanceof Error ? error.message : 'The search failed.');
    } finally {
      if (requestId === this._requestId) {
        this.loading.set(false);
      }
    }
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    void this.search(1);
  }

  apply(): void {
    void this.search(1);
  }

  reset(): void {
    this.filters.set(defaultSearchFilters());
    void this.search();
  }

  openAddCopy(item: CatalogSearchItem): void {
    void this._addCopy().open(item.card, item.printing);
  }

  onCopiesCreated(count: number): void {
    toast.success(
      `Added ${count} ${count === 1 ? 'Card Copy' : 'Card Copies'} to your Collection.`,
    );
    this._service.refreshCopies();
    void this.search();
  }

  setScope(scope: SearchScope): void {
    this.filters.update((filters) => ({
      ...filters,
      scope,
      owned: scope === 'collection' ? null : filters.owned,
      page: 1,
    }));
    void this.search();
  }

  setQuery(event: Event): void {
    this.patch({ q: inputValue(event) });
    this._applyFilters();
  }

  setTypeLine(event: Event): void {
    this.patch({ typeLine: inputValue(event) });
    this._applyFilters();
  }

  setManaMin(event: Event): void {
    this.patch({ manaValueMin: numberValue(event) });
    this._applyFilters();
  }

  setManaMax(event: Event): void {
    this.patch({ manaValueMax: numberValue(event) });
    this._applyFilters();
  }

  setPowerMin(event: Event): void {
    this.patch({ powerMin: numberValue(event) });
    this._applyFilters();
  }

  setPowerMax(event: Event): void {
    this.patch({ powerMax: numberValue(event) });
    this._applyFilters();
  }

  setPowerText(event: Event): void {
    this.patch({ powerText: inputValue(event) });
    this._applyFilters();
  }

  setToughnessMin(event: Event): void {
    this.patch({ toughnessMin: numberValue(event) });
    this._applyFilters();
  }

  setToughnessMax(event: Event): void {
    this.patch({ toughnessMax: numberValue(event) });
    this._applyFilters();
  }

  setToughnessText(event: Event): void {
    this.patch({ toughnessText: inputValue(event) });
    this._applyFilters();
  }

  setCommanderLegal(value: boolean): void {
    this.patch({ commanderLegal: value });
    void this.search();
  }

  setOwned(event: Event): void {
    const value = selectValue(event);
    this.patch({ owned: value === 'owned' ? true : value === 'unowned' ? false : null });
    void this.search();
  }

  setProxy(event: Event): void {
    const value = selectValue(event);
    this.patch({ proxy: value === 'proxy' ? true : value === 'genuine' ? false : null });
    void this.search();
  }

  setSort(event: Event): void {
    this.patch({ sort: selectValue(event) as SearchSort });
    void this.search();
  }

  setDirection(event: Event): void {
    this.patch({ direction: selectValue(event) as SortDirection });
    void this.search();
  }

  toggleColor(value: string): void {
    this.toggle('colors', value);
  }

  toggleSet(value: string): void {
    this.toggle('sets', value);
  }

  toggleRarity(value: string): void {
    this.toggle('rarities', value);
  }

  toggleKeyword(value: string): void {
    this.toggle('keywords', value);
  }

  toggleFinish(value: CardFinish): void {
    this.toggle('finishes', value);
  }

  toggleCondition(value: CardCondition): void {
    this.toggle('conditions', value);
  }

  toggleLanguage(value: string): void {
    this.toggle('languages', value);
  }

  toggleLocation(value: string): void {
    this.toggle('locations', value);
  }

  isSelected(key: ArrayFilterKey, value: string): boolean {
    return (this.filters()[key] as readonly string[]).includes(value);
  }

  ownedValue(): string {
    const owned = this.filters().owned;
    return owned === true ? 'owned' : owned === false ? 'unowned' : 'any';
  }

  proxyValue(): string {
    const proxy = this.filters().proxy;
    return proxy === true ? 'proxy' : proxy === false ? 'genuine' : 'any';
  }

  cardImage(item: CatalogSearchItem): string | null {
    const printing = item.printing?.imageUris;
    if (printing?.['normal']) {
      return printing['normal'];
    }
    if (printing?.['small']) {
      return printing['small'];
    }
    const face = item.faces.find((candidate) => candidate.imageUris?.['normal']);
    return face?.imageUris?.['normal'] ?? null;
  }

  typeLine(item: CatalogSearchItem): string {
    if (item.card.typeLine) {
      return item.card.typeLine;
    }
    return item.faces
      .map((face) => face.typeLine)
      .filter((line): line is string => line !== null)
      .join(' // ');
  }

  oracleText(item: CatalogSearchItem): string {
    if (item.card.oracleText) {
      return item.card.oracleText;
    }
    return item.faces
      .map((face) => face.oracleText)
      .filter((text): text is string => text !== null)
      .join(' // ');
  }

  powerToughness(item: CatalogSearchItem): string | null {
    const power = item.card.power ?? item.faces[0]?.power ?? null;
    const toughness = item.card.toughness ?? item.faces[0]?.toughness ?? null;
    if (power === null && toughness === null) {
      return null;
    }
    return `${power ?? '?'}/${toughness ?? '?'}`;
  }

  private patch(patch: Partial<CatalogSearchFilters>): void {
    this.filters.update((filters) => ({ ...filters, ...patch, page: 1 }));
  }

  private toggle(key: ArrayFilterKey, value: string): void {
    const current = this.filters()[key] as readonly string[];
    const next = current.includes(value)
      ? current.filter((candidate) => candidate !== value)
      : [...current, value];

    this.filters.update(
      (filters) => ({ ...filters, [key]: next, page: 1 }) as CatalogSearchFilters,
    );
    void this.search();
  }
}

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement).value;
}

function selectValue(event: Event): string {
  return (event.target as HTMLSelectElement).value;
}

function numberValue(event: Event): number | null {
  const raw = inputValue(event).trim();
  if (raw === '') {
    return null;
  }

  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function scrollToTop(): void {
  if (typeof window === 'undefined') return;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function describeResult(result: CatalogSearchResult): string {
  const cards = `${result.total} ${result.total === 1 ? 'Card' : 'Cards'}`;
  return `Search complete. ${cards} found on page ${result.page}.`;
}
