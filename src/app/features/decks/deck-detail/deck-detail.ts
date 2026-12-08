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
  lucideMapPin,
  lucidePackage,
  lucidePencil,
  lucidePlus,
  lucideSearch,
  lucideX,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmAlertDialog, HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';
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
  DeckCopyCandidate,
  DeckDetail,
  DeckFormat,
  DeckService,
  DeckSlot,
  DeckSlotAssignment,
  assignedCopyLabel,
  colorIdentityLabel,
  formatCardCount,
  isPresentSlot,
  warningCodeLabel,
} from '../../../core/decks/deck.service';
import {
  LocationNode,
  LocationService,
  locationAndDescendantIds,
} from '../../../core/locations/location.service';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { InlineError } from '../../../shared/ui/inline-error/inline-error';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { LocationPathPipe } from '../../../shared/ui/location-path/location-path.pipe';
import { AppSelect } from '../../../shared/ui/select/app-select';

type AddMode = 'slot' | 'commander';
type PresenceFilter = 'all' | 'present' | 'missing';

@Component({
  selector: 'app-deck-detail',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    NgIcon,
    HlmAlertDialogImports,
    HlmBadgeImports,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSpinnerImports,
    HlmTextareaImports,
    ErrorState,
    FieldError,
    InlineError,
    LoadingState,
    PageHeader,
    LocationPathPipe,
    AppSelect,
  ],
  providers: [
    provideIcons({
      lucideAlertTriangle,
      lucideArchive,
      lucideArchiveRestore,
      lucideArrowLeft,
      lucideCheck,
      lucideMapPin,
      lucidePackage,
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
  private readonly _assignDialog = viewChild.required<HlmDialog>('assignDialog');
  private readonly _unassignDialog = viewChild.required<HlmDialog>('unassignDialog');
  private readonly _conflictDialog = viewChild.required<HlmAlertDialog>('conflictDialog');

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

  readonly presenceFilter = signal<PresenceFilter>('all');

  readonly assignTargetSlotId = signal<string | null>(null);
  readonly assignQuery = signal('');
  readonly assignLocationId = signal('');
  readonly assignCandidates = signal<DeckCopyCandidate[]>([]);
  readonly assignLoading = signal(false);
  readonly assignSubmitting = signal(false);
  readonly assignError = signal<string | null>(null);
  readonly assignSelection = signal<Record<string, string>>({});

  readonly unassignTarget = signal<DeckSlot | null>(null);
  readonly unassignDestinationId = signal('');
  readonly unassignSubmitting = signal(false);
  readonly unassignError = signal<string | null>(null);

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

  readonly presentCount = computed(
    () => this.deck()?.slots.filter((slot) => isPresentSlot(slot)).length ?? 0,
  );
  readonly missingCount = computed(
    () => this.deck()?.slots.filter((slot) => !isPresentSlot(slot)).length ?? 0,
  );
  readonly filteredSlots = computed(() => {
    const slots = this.deck()?.slots ?? [];
    switch (this.presenceFilter()) {
      case 'present':
        return slots.filter((slot) => isPresentSlot(slot));
      case 'missing':
        return slots.filter((slot) => !isPresentSlot(slot));
      case 'all':
        return slots;
    }
  });
  readonly assignableSlots = computed(() => {
    const target = this.assignTargetSlotId();
    const slots = this.deck()?.slots ?? [];

    if (target !== null) {
      return slots.filter((slot) => slot.id === target && !isPresentSlot(slot));
    }

    return slots.filter((slot) => !isPresentSlot(slot));
  });
  readonly assignLocationOptions = computed(() =>
    this.locations().filter((location) => location.id !== this._deckId),
  );
  readonly assignSelectionEntries = computed<DeckSlotAssignment[]>(() => {
    const selection = this.assignSelection();
    return Object.entries(selection).map(([slotId, copyId]) => ({ slotId, copyId }));
  });
  readonly assignConflicts = computed(() => {
    const deckId = this.deck()?.id;
    const candidates = new Map(
      this.assignCandidates().map((candidate) => [candidate.id, candidate]),
    );

    return this.assignSelectionEntries().flatMap((entry) => {
      const candidate = candidates.get(entry.copyId);
      if (
        candidate === undefined ||
        candidate.assignedDeck === null ||
        candidate.assignedDeck.id === deckId
      ) {
        return [];
      }

      return [{ slotId: entry.slotId, copy: candidate, fromDeck: candidate.assignedDeck.name }];
    });
  });
  readonly unassignDestinations = computed(() =>
    this.locations().filter((location) => location.id !== this._deckId),
  );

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

  setPresenceFilter(filter: PresenceFilter): void {
    this.presenceFilter.set(filter);
  }

  openAssign(slot: DeckSlot | null): void {
    if (this.isArchived()) return;

    this.assignTargetSlotId.set(slot?.id ?? null);
    this.assignQuery.set('');
    this.assignLocationId.set('');
    this.assignSelection.set({});
    this.assignError.set(null);
    this.assignCandidates.set([]);
    this._assignDialog().open();
    void this.loadAssignCandidates();
  }

  async loadAssignCandidates(): Promise<void> {
    this.assignLoading.set(true);

    try {
      this.assignCandidates.set(await this._decks.listCopyCandidates(this._deckId));
    } catch (error) {
      this.assignError.set(
        error instanceof Error ? error.message : 'Available Card Copies failed to load.',
      );
    } finally {
      this.assignLoading.set(false);
    }
  }

  setAssignQuery(event: Event): void {
    this.assignQuery.set((event.target as HTMLInputElement).value);
  }

  setAssignLocation(event: Event): void {
    this.assignLocationId.set((event.target as HTMLSelectElement).value);
  }

  candidatesForSlot(slot: DeckSlot): DeckCopyCandidate[] {
    const query = this.assignQuery().trim().toLocaleLowerCase();
    const locationId = this.assignLocationId();
    const scope = locationId === '' ? null : locationAndDescendantIds(locationId, this.locations());
    const selection = this.assignSelection();
    const selectedElsewhere = new Set(
      Object.entries(selection)
        .filter(([slotId]) => slotId !== slot.id)
        .map(([, copyId]) => copyId),
    );

    return this.assignCandidates().filter((candidate) => {
      if (candidate.cardId !== slot.cardId) return false;
      if (scope !== null && !scope.has(candidate.location.id)) return false;
      if (selectedElsewhere.has(candidate.id)) return false;
      if (query === '') return true;

      const printing = candidate.printing;
      return (
        candidate.cardName.toLocaleLowerCase().includes(query) ||
        (printing !== null &&
          `${printing.setCode} ${printing.setName ?? ''} ${printing.collectorNumber}`
            .toLocaleLowerCase()
            .includes(query))
      );
    });
  }

  selectCopy(slotId: string, copyId: string): void {
    this.assignSelection.update((selection) => {
      const next = { ...selection };
      if (copyId === '') {
        delete next[slotId];
      } else {
        next[slotId] = copyId;
      }
      return next;
    });
  }

  selectedCopyId(slotId: string): string {
    return this.assignSelection()[slotId] ?? '';
  }

  copyLabel(candidate: DeckCopyCandidate): string {
    const parts = [
      candidate.printing === null
        ? 'No specific Printing'
        : `${candidate.printing.setCode.toUpperCase()} · ${candidate.printing.collectorNumber}`,
    ];

    if (candidate.isProxy) {
      parts.push('Proxy');
    } else {
      if (candidate.finish !== null) parts.push(candidate.finish);
      if (candidate.condition !== null) parts.push(candidate.condition);
    }

    parts.push(
      candidate.assignedDeck === null ? candidate.location.name : candidate.assignedDeck.name,
    );
    return parts.join(' · ');
  }

  requestAssign(): void {
    if (this.assignSubmitting()) return;

    if (this.assignSelectionEntries().length === 0) {
      this.assignError.set('Choose a Card Copy for at least one Slot.');
      return;
    }

    if (this.assignConflicts().length > 0) {
      this.assignError.set(null);
      this._conflictDialog().open();
      return;
    }

    void this.performAssign(false);
  }

  async performAssign(confirmConflict: boolean): Promise<void> {
    if (this.assignSubmitting()) return;

    this.assignSubmitting.set(true);
    this.assignError.set(null);

    try {
      const deck = await this._decks.assignSlots(
        this._deckId,
        this.assignSelectionEntries(),
        confirmConflict,
      );
      this.deck.set(deck);
      this._conflictDialog().close();
      this._assignDialog().close();
      toast.success('Card Copies assigned.');
    } catch (error) {
      this.assignError.set(
        error instanceof Error ? error.message : 'The Card Copies were not assigned.',
      );
    } finally {
      this.assignSubmitting.set(false);
    }
  }

  confirmAssign(): void {
    void this.performAssign(true);
  }

  openUnassign(slot: DeckSlot): void {
    if (this.isArchived()) return;

    this.unassignTarget.set(slot);
    this.unassignDestinationId.set('');
    this.unassignError.set(null);
    this._unassignDialog().open();
  }

  setUnassignDestination(event: Event): void {
    this.unassignDestinationId.set((event.target as HTMLSelectElement).value);
  }

  async unassign(): Promise<void> {
    const slot = this.unassignTarget();
    if (slot === null || this.unassignSubmitting()) return;

    this.unassignSubmitting.set(true);
    this.unassignError.set(null);

    try {
      const destinationId = this.unassignDestinationId();
      this.deck.set(
        await this._decks.unassignSlot(slot.id, destinationId === '' ? null : destinationId),
      );
      this._unassignDialog().close();
      toast.success(`${slot.cardName} unassigned.`);
    } catch (error) {
      this.unassignError.set(
        error instanceof Error ? error.message : 'The Card Copy was not unassigned.',
      );
    } finally {
      this.unassignSubmitting.set(false);
    }
  }

  isPresent(slot: DeckSlot): boolean {
    return isPresentSlot(slot);
  }

  copySummary(slot: DeckSlot): string | null {
    return slot.assignedCopy === null ? null : assignedCopyLabel(slot.assignedCopy);
  }

  presentLabel(): string {
    return `${this.presentCount()} of ${this.deck()?.slots.length ?? 0} present`;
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
