import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowDown,
  lucideArrowUp,
  lucideArrowUpDown,
  lucideSearch,
  lucideX,
} from '@ng-icons/lucide';
import { BrnHoverCardImports } from '@spartan-ng/brain/hover-card';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import type {
  CardCondition,
  CardFinish,
  LocationOption,
} from '../../core/catalog/catalog-search.service';
import {
  CollectionCopy,
  CollectionFilters,
  CollectionGroupBy,
  CollectionResult,
  CollectionService,
  CollectionGroup,
  COLLECTION_TABLE_PAGE_SIZE,
  COLLECTION_UNPAGED_PAGE_SIZE,
  defaultCollectionFilters,
  groupCollectionCopies,
  printingImage,
} from '../../core/collection/collection.service';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { FilterBar } from '../../shared/ui/filter-bar/filter-bar';
import { FilterChip, FilterGroup } from '../../shared/ui/filter-chip/filter-chip';
import { FilterPanel } from '../../shared/ui/filter-panel/filter-panel';
import { InlineBusy } from '../../shared/ui/inline-busy/inline-busy';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { LocationPathPipe } from '../../shared/ui/location-path/location-path.pipe';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Pagination } from '../../shared/ui/pagination/pagination';
import { AppSelect } from '../../shared/ui/select/app-select';
import { debouncedFilter } from '../../shared/util/filter-apply';

const FINISHES: readonly CardFinish[] = ['nonfoil', 'foil', 'etched'];
const CONDITIONS: readonly CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const GROUP_BY: readonly { value: CollectionGroupBy; label: string }[] = [
  { value: 'card', label: 'Card' },
  { value: 'printing', label: 'Printing' },
  { value: 'location', label: 'Location' },
];

type CollectionView = 'list' | 'table';
type CopySortColumn = 'name' | 'location';
type SortDirection = 'asc' | 'desc';

const PREVIEW_DELAY = 750;

@Component({
  selector: 'app-collection',
  imports: [
    RouterLink,
    NgIcon,
    HlmBadgeImports,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    BrnHoverCardImports,
    EmptyState,
    ErrorState,
    FilterBar,
    FilterChip,
    FilterGroup,
    FilterPanel,
    InlineBusy,
    LoadingState,
    LocationPathPipe,
    PageHeader,
    Pagination,
    AppSelect,
  ],
  providers: [
    provideIcons({ lucideArrowDown, lucideArrowUp, lucideArrowUpDown, lucideSearch, lucideX }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './collection.html',
})
export class Collection {
  private readonly _collection = inject(CollectionService);
  private readonly _route = inject(ActivatedRoute);

  readonly filters = signal<CollectionFilters>(defaultCollectionFilters());
  readonly groupBy = signal<CollectionGroupBy>('card');
  readonly view = signal<CollectionView>('list');
  readonly sortColumn = signal<CopySortColumn>('name');
  readonly sortDirection = signal<SortDirection>('asc');
  readonly result = signal<CollectionResult | null>(null);
  readonly page = signal(1);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly locations = signal<LocationOption[]>([]);

  readonly finishes = FINISHES;
  readonly conditions = CONDITIONS;
  readonly groupByOptions = GROUP_BY;
  readonly previewDelay = PREVIEW_DELAY;

  readonly totalPages = computed(() => {
    const result = this.result();
    return result === null ? 1 : Math.max(1, Math.ceil(result.total / result.pageSize));
  });

  readonly groups = computed<CollectionGroup[]>(() =>
    groupCollectionCopies(this.result()?.items ?? [], this.groupBy()),
  );

  readonly sortLabel = computed(() => (this.sortColumn() === 'name' ? 'Card' : 'Location'));

  readonly tableRows = computed(() => {
    const column = this.sortColumn();
    const direction = this.sortDirection() === 'asc' ? 1 : -1;

    return [...(this.result()?.items ?? [])].sort((left, right) => {
      const leftValue = column === 'name' ? left.card.name : left.location.name;
      const rightValue = column === 'name' ? right.card.name : right.location.name;
      const primary = leftValue.localeCompare(rightValue, 'en', {
        sensitivity: 'base',
        numeric: true,
      });
      if (primary !== 0) return primary * direction;

      return (
        left.card.name.localeCompare(right.card.name, 'en', {
          sensitivity: 'base',
          numeric: true,
        }) * direction
      );
    });
  });

  readonly distinctCards = computed(() => {
    const items = this.result()?.items ?? [];
    return new Set(items.map((item) => item.card.id)).size;
  });

  readonly activeFilterCount = computed(() => {
    const filters = this.filters();
    let count = 0;

    if (filters.q.trim() !== '') count++;
    if (filters.languages.length > 0) count++;
    if (filters.locations.length > 0) count++;
    if (filters.proxy !== null) count++;
    if (filters.archived) count++;

    return count + filters.finishes.length + filters.conditions.length;
  });

  private readonly _applyFilters = debouncedFilter(() => void this.search(1));

  private _requestId = 0;

  constructor() {
    void this.loadLocations();

    // Deep links such as /collection?q=Sol%20Ring prefill the Collection search.
    this._route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const query = params.get('q') ?? '';
      this.filters.update((filters) => ({ ...filters, q: query }));
      void this.search(1);
    });
  }

  private async loadLocations(): Promise<void> {
    try {
      this.locations.set(await this._collection.listLocations());
    } catch {
      // The Collection still works without the Location filter options.
      this.locations.set([]);
    }
  }

  async search(page?: number): Promise<void> {
    const paged = this.view() === 'table';
    const pageSize = paged ? COLLECTION_TABLE_PAGE_SIZE : COLLECTION_UNPAGED_PAGE_SIZE;
    const requestedPage = paged ? Math.max(1, page ?? this.page()) : 1;

    this.page.set(requestedPage);

    const requestId = ++this._requestId;
    this.loading.set(true);
    this.errorMessage.set(null);

    try {
      const result = await this._collection.listCopies(this.filters(), requestedPage, pageSize);
      if (requestId !== this._requestId) return;
      this.result.set(result);
    } catch (error) {
      if (requestId !== this._requestId) return;
      this.errorMessage.set(
        error instanceof Error ? error.message : 'The Collection failed to load.',
      );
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

  setQuery(event: Event): void {
    this.patch({ q: inputValue(event) });
    this._applyFilters();
  }

  setLanguage(event: Event): void {
    const value = inputValue(event).trim().toLowerCase();
    this.patch({ languages: value === '' ? [] : [value] });
    this._applyFilters();
  }

  setLocation(event: Event): void {
    const value = selectValue(event);
    this.patch({ locations: value === '' ? [] : [value] });
    void this.search(1);
  }

  setProxy(event: Event): void {
    const value = selectValue(event);
    this.patch({ proxy: value === 'proxy' ? true : value === 'genuine' ? false : null });
    void this.search(1);
  }

  setArchived(event: Event): void {
    this.patch({ archived: selectValue(event) === 'archived' });
    void this.search(1);
  }

  toggleFinish(finish: CardFinish): void {
    this.toggle('finishes', finish);
  }

  toggleCondition(condition: CardCondition): void {
    this.toggle('conditions', condition);
  }

  setGroupBy(groupBy: CollectionGroupBy): void {
    this.groupBy.set(groupBy);
  }

  setView(view: CollectionView): void {
    if (this.view() === view) return;
    this.view.set(view);
    this.page.set(1);
    void this.search();
  }

  sortBy(column: CopySortColumn): void {
    if (this.sortColumn() === column) {
      this.sortDirection.update((direction) => (direction === 'asc' ? 'desc' : 'asc'));
      return;
    }

    this.sortColumn.set(column);
    this.sortDirection.set('asc');
  }

  ariaSort(column: CopySortColumn): 'ascending' | 'descending' | 'none' {
    if (this.sortColumn() !== column) return 'none';
    return this.sortDirection() === 'asc' ? 'ascending' : 'descending';
  }

  sortIcon(column: CopySortColumn): string {
    if (this.sortColumn() !== column) return 'lucideArrowUpDown';
    return this.sortDirection() === 'asc' ? 'lucideArrowUp' : 'lucideArrowDown';
  }

  reset(): void {
    this.filters.set(defaultCollectionFilters());
    void this.search(1);
  }

  isSelected(key: 'finishes' | 'conditions', value: string): boolean {
    return (this.filters()[key] as readonly string[]).includes(value);
  }

  proxyValue(): string {
    const proxy = this.filters().proxy;
    return proxy === true ? 'proxy' : proxy === false ? 'genuine' : 'any';
  }

  archivedValue(): string {
    return this.filters().archived ? 'archived' : 'active';
  }

  locationValue(): string {
    return this.filters().locations[0] ?? '';
  }

  languageValue(): string {
    return this.filters().languages[0] ?? '';
  }

  image(copy: CollectionCopy): string | null {
    return printingImage(copy.printing);
  }

  printingLabel(copy: CollectionCopy): string {
    const printing = copy.printing;
    if (printing === null) return 'No specific Printing';
    const set = printing.setName ?? printing.setCode.toUpperCase();
    return `${set} · #${printing.collectorNumber} · ${printing.rarity} · ${printing.language}`;
  }

  printingSummary(copy: CollectionCopy): string {
    const printing = copy.printing;
    if (printing === null) return 'No specific Printing';
    const set = printing.setName ?? printing.setCode.toUpperCase();
    return `${set} · #${printing.collectorNumber}`;
  }

  copyAttributes(copy: CollectionCopy): string {
    if (copy.isProxy) return 'Proxy';
    return `${copy.finish ?? '—'} · ${copy.condition ?? '—'}`;
  }

  finishLabel(copy: CollectionCopy): string {
    return copy.isProxy ? '—' : (copy.finish ?? '—');
  }

  conditionLabel(copy: CollectionCopy): string {
    return copy.isProxy ? '—' : (copy.condition ?? '—');
  }

  languageLabel(copy: CollectionCopy): string {
    return copy.language ?? '—';
  }

  custodianLabel(copy: CollectionCopy): string {
    return copy.custodian.displayName ?? 'another User';
  }

  purchaseLabel(copy: CollectionCopy): string | null {
    if (copy.purchasePrice === null || copy.purchaseCurrency === null) return null;
    return `${copy.purchasePrice} ${copy.purchaseCurrency}`;
  }

  private patch(patch: Partial<CollectionFilters>): void {
    this.filters.update((filters) => ({ ...filters, ...patch }));
  }

  private toggle(key: 'finishes' | 'conditions', value: string): void {
    const current = this.filters()[key] as readonly string[];
    const next = current.includes(value)
      ? current.filter((candidate) => candidate !== value)
      : [...current, value];

    this.filters.update((filters) => ({ ...filters, [key]: next }) as CollectionFilters);
    void this.search(1);
  }
}

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement).value;
}

function selectValue(event: Event): string {
  return (event.target as HTMLSelectElement).value;
}
