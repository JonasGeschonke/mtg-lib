import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideRefreshCw } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import {
  CollectionService,
  defaultCollectionFilters,
} from '../../core/collection/collection.service';
import { DeckService } from '../../core/decks/deck.service';
import { LoanService, defaultLoanFilters } from '../../core/loans/loan.service';
import { LocationService } from '../../core/locations/location.service';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { InlineBusy } from '../../shared/ui/inline-busy/inline-busy';
import { InlineError } from '../../shared/ui/inline-error/inline-error';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';

interface DashboardStatistics {
  readonly cardCopies: number;
  readonly decks: number;
  readonly locations: number;
  readonly activeLoans: number;
}

type DashboardStatKey = 'card-copies' | 'decks' | 'locations' | 'active-loans';

interface DashboardStat {
  readonly key: DashboardStatKey;
  readonly label: string;
  readonly value: number;
  readonly hint: string;
}

@Component({
  selector: 'app-dashboard',
  imports: [
    RouterLink,
    NgIcon,
    HlmButtonImports,
    HlmCardImports,
    EmptyState,
    ErrorState,
    InlineBusy,
    InlineError,
    LoadingState,
    PageHeader,
  ],
  providers: [provideIcons({ lucideRefreshCw })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
})
export class Dashboard {
  private readonly _collection = inject(CollectionService);
  private readonly _decks = inject(DeckService);
  private readonly _locations = inject(LocationService);
  private readonly _loans = inject(LoanService);

  readonly counts = signal<DashboardStatistics | null>(null);
  /** True only when both active and archived Card Copies are absent. */
  readonly collectionEmpty = signal(false);
  /** True only for the first load; refreshes keep the current statistics on screen. */
  readonly loading = signal(true);
  readonly refreshing = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly tiles = computed<DashboardStat[]>(() => {
    const counts = this.counts();
    if (counts === null) return [];

    return [
      {
        key: 'card-copies',
        label: 'Card Copies',
        value: counts.cardCopies,
        hint: 'Active in your Collection',
      },
      { key: 'decks', label: 'Decks', value: counts.decks, hint: 'Active Decks' },
      {
        key: 'locations',
        label: 'Locations',
        value: counts.locations,
        hint: 'Including Deck locations',
      },
      {
        key: 'active-loans',
        label: 'Active Loans',
        value: counts.activeLoans,
        hint: 'Still outstanding',
      },
    ];
  });

  constructor() {
    void this.load();
  }

  /** Loads every statistic from the same services and scopes as the screens they summarize. */
  async load(): Promise<void> {
    const firstLoad = this.counts() === null;
    if (firstLoad) {
      this.loading.set(true);
    } else {
      this.refreshing.set(true);
    }
    this.errorMessage.set(null);

    try {
      const [cardCopies, archivedCardCopies, decks, locations, loans] = await Promise.all([
        this._collection.countCopies(defaultCollectionFilters()),
        this._collection.countCopies({ ...defaultCollectionFilters(), archived: true }),
        this._decks.listDecks(true),
        this._locations.listLocations(),
        this._loans.listLoans(defaultLoanFilters()),
      ]);

      this.collectionEmpty.set(cardCopies === 0 && archivedCardCopies === 0);
      this.counts.set({
        cardCopies,
        decks: decks.filter((deck) => deck.archivedAt === null).length,
        locations: locations.length,
        activeLoans: loans.total,
      });
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'The Dashboard statistics failed to load.',
      );
    } finally {
      this.loading.set(false);
      this.refreshing.set(false);
    }
  }
}
