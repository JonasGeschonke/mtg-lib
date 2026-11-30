import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAlertTriangle,
  lucideArchive,
  lucideArchiveRestore,
  lucideArrowLeft,
  lucideCheck,
  lucidePencil,
  lucidePlus,
  lucideSearch,
  lucideX,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import {
  CatalogSearchItem,
  CatalogSearchService,
  defaultSearchFilters,
} from '../../../core/catalog/catalog-search.service';
import {
  DECK_FORMATS,
  DeckDetail,
  DeckFormat,
  DeckService,
  DeckSlot,
  colorIdentityLabel,
  formatCardCount,
  warningCodeLabel,
} from '../../../core/decks/deck.service';
import { LocationNode, LocationService } from '../../../core/locations/location.service';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../../shared/ui/page-header/page-header';

type AddMode = 'slot' | 'commander';

@Component({
  selector: 'app-deck-detail',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    NgIcon,
    HlmAlertImports,
    HlmBadgeImports,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSpinnerImports,
    HlmTextareaImports,
    ErrorState,
    LoadingState,
    PageHeader,
  ],
  providers: [
    provideIcons({
      lucideAlertTriangle,
      lucideArchive,
      lucideArchiveRestore,
      lucideArrowLeft,
      lucideCheck,
      lucidePencil,
      lucidePlus,
      lucideSearch,
      lucideX,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './deck-detail.html',
})
export class DeckDetailPage {
  private readonly _decks = inject(DeckService);
  private readonly _locations = inject(LocationService);
  private readonly _catalog = inject(CatalogSearchService);
  private readonly _route = inject(ActivatedRoute);
  private readonly _formBuilder = inject(NonNullableFormBuilder);
  private readonly _editDialog = viewChild.required<HlmDialog>('editDialog');
  private readonly _archiveDialog = viewChild.required<HlmDialog>('archiveDialog');
  private readonly _addDialog = viewChild.required<HlmDialog>('addDialog');

  private readonly _deckId = this._route.snapshot.paramMap.get('id') ?? '';

  readonly deck = signal<DeckDetail | null>(null);
  readonly locations = signal<LocationNode[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly editSubmitting = signal(false);
  readonly editError = signal<string | null>(null);
  readonly archiveSubmitting = signal(false);
  readonly archiveError = signal<string | null>(null);
  readonly restoreSubmitting = signal(false);

  readonly addMode = signal<AddMode>('slot');
  readonly addQuery = signal('');
  readonly addResults = signal<CatalogSearchItem[]>([]);
  readonly addSearching = signal(false);
  readonly addSubmitting = signal<string | null>(null);
  readonly addError = signal<string | null>(null);

  readonly formatOptions = DECK_FORMATS;

  readonly isArchived = computed(() => this.deck() !== null && this.deck()?.archivedAt !== null);
  readonly commanderIds = computed(
    () => this.deck()?.commanders.map((commander) => commander.cardId) ?? [],
  );
  readonly canAddCommander = computed(() => this.commanderIds().length < 2);
  readonly hasAssignedCopies = computed(
    () => this.deck()?.slots.some((slot) => slot.copyId !== null) ?? false,
  );
  readonly warnings = computed(() => this.deck()?.warnings ?? []);
  readonly counts = computed(() => this.deck()?.counts ?? null);
  readonly destinationOptions = computed(() =>
    this.locations().filter((location) => location.id !== this._deckId),
  );
  readonly commanderLabel = computed(() => {
    const commanders = this.deck()?.commanders ?? [];
    return commanders.length === 0
      ? 'No commander designated'
      : commanders.map((commander) => commander.cardName).join(' + ');
  });

  readonly editForm = this._formBuilder.group({
    name: ['', Validators.required],
    format: ['commander' as DeckFormat, Validators.required],
    notes: [''],
  });

  readonly archiveForm = this._formBuilder.group({
    destinationId: [''],
  });

  readonly searchForm = this._formBuilder.group({
    query: [''],
  });

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    try {
      const [deck, locations] = await Promise.all([
        this._decks.getDeck(this._deckId),
        this._locations.listLocations(),
      ]);

      if (deck === null) {
        this.errorMessage.set('This Deck does not exist.');
        return;
      }

      this.deck.set(deck);
      this.locations.set(locations);
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'The Deck failed to load.');
    } finally {
      this.loading.set(false);
    }
  }

  openEdit(): void {
    const deck = this.deck();
    if (deck === null) return;

    this.editForm.reset({
      name: deck.name,
      format: deck.format,
      notes: deck.notes ?? '',
    });
    this.editError.set(null);
    this._editDialog().open();
  }

  async saveEdit(): Promise<void> {
    if (this.editSubmitting()) return;
    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }

    const value = this.editForm.getRawValue();
    this.editSubmitting.set(true);
    this.editError.set(null);

    try {
      const deck = await this._decks.updateDeck(this._deckId, {
        name: value.name,
        format: value.format,
        notes: value.notes.trim() === '' ? null : value.notes.trim(),
      });
      this.deck.set(deck);
      this._editDialog().close();
      toast.success('Deck updated.');
    } catch (error) {
      this.editError.set(error instanceof Error ? error.message : 'The Deck was not updated.');
    } finally {
      this.editSubmitting.set(false);
    }
  }

  openArchive(): void {
    this.archiveForm.reset({ destinationId: this.destinationOptions()[0]?.id ?? '' });
    this.archiveError.set(null);
    this._archiveDialog().open();
  }

  async archive(): Promise<void> {
    if (this.archiveSubmitting()) return;

    const destinationId = this.archiveForm.getRawValue().destinationId;
    if (this.hasAssignedCopies() && destinationId === '') {
      this.archiveError.set('Choose a destination Location for the assigned Card Copies.');
      return;
    }

    this.archiveSubmitting.set(true);
    this.archiveError.set(null);

    try {
      const deck = await this._decks.archiveDeck(
        this._deckId,
        destinationId === '' ? null : destinationId,
      );
      this.deck.set(deck);
      this._archiveDialog().close();
      toast.success('Deck archived.');
    } catch (error) {
      this.archiveError.set(error instanceof Error ? error.message : 'The Deck was not archived.');
    } finally {
      this.archiveSubmitting.set(false);
    }
  }

  async restore(): Promise<void> {
    if (this.restoreSubmitting()) return;

    this.restoreSubmitting.set(true);

    try {
      this.deck.set(await this._decks.restoreDeck(this._deckId));
      toast.success('Deck restored.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The Deck was not restored.');
    } finally {
      this.restoreSubmitting.set(false);
    }
  }

  openAdd(mode: AddMode): void {
    if (this.isArchived()) return;
    this.addMode.set(mode);
    this.addQuery.set('');
    this.addResults.set([]);
    this.addError.set(null);
    this.searchForm.reset({ query: '' });
    this._addDialog().open();
  }

  setQuery(event: Event): void {
    this.addQuery.set((event.target as HTMLInputElement).value);
  }

  async searchCards(): Promise<void> {
    const query = this.addQuery().trim();
    this.addError.set(null);

    if (query.length === 0) {
      this.addResults.set([]);
      return;
    }

    this.addSearching.set(true);

    try {
      const result = await this._catalog.search({
        ...defaultSearchFilters(),
        q: query,
        pageSize: 20,
      });
      this.addResults.set(result.items);
    } catch (error) {
      this.addError.set(error instanceof Error ? error.message : 'The Card search failed.');
    } finally {
      this.addSearching.set(false);
    }
  }

  async addCard(item: CatalogSearchItem): Promise<void> {
    if (this.addSubmitting() !== null || this.isArchived()) return;

    this.addSubmitting.set(item.card.id);
    this.addError.set(null);

    try {
      if (this.addMode() === 'commander') {
        if (!this.canAddCommander()) {
          this.addError.set('A Deck can have at most two commanders.');
          return;
        }
        this.deck.set(
          await this._decks.setCommanders(this._deckId, [...this.commanderIds(), item.card.id]),
        );
      } else {
        this.deck.set(await this._decks.addSlots(this._deckId, item.card.id));
      }

      toast.success(`${item.card.name} added to ${this.deck()?.name ?? 'the Deck'}.`);
      this._addDialog().close();
    } catch (error) {
      this.addError.set(error instanceof Error ? error.message : 'The Card was not added.');
    } finally {
      this.addSubmitting.set(null);
    }
  }

  async removeSlot(slot: DeckSlot): Promise<void> {
    if (this.isArchived()) return;

    try {
      this.deck.set(await this._decks.removeSlot(slot.id));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The Deck Slot was not removed.');
    }
  }

  async removeCommander(cardId: string): Promise<void> {
    if (this.isArchived()) return;

    try {
      this.deck.set(
        await this._decks.setCommanders(
          this._deckId,
          this.commanderIds().filter((id) => id !== cardId),
        ),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The commander was not changed.');
    }
  }

  isCommander(slot: DeckSlot): boolean {
    return slot.commanderPosition !== null;
  }

  identityLabel(slot: DeckSlot): string {
    return colorIdentityLabel(slot.colorIdentity);
  }

  cardCount(): string {
    return formatCardCount(this.counts()?.cards ?? 0);
  }

  warningLabel(warningCode: Parameters<typeof warningCodeLabel>[0]): string {
    return warningCodeLabel(warningCode);
  }

  overlapLabel(slot: DeckSlot): string {
    return slot.alsoPlannedIn.map((deck) => deck.name).join(', ');
  }
}
