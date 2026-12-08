import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAlertTriangle,
  lucideArchive,
  lucideClipboardPaste,
  lucideLayers,
  lucidePlus,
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
  DECK_FORMATS,
  DeckCreationIncompleteError,
  DeckFormat,
  DeckService,
  DeckSummary,
  formatCardCount,
} from '../../core/decks/deck.service';
import { DecklistReview } from '../../core/decks/decklist-review';
import { DecklistReviewService } from '../../core/decks/decklist-review.service';
import { planDeckCreation } from '../../core/decks/decklist-create';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { FieldError } from '../../shared/ui/field-error/field-error';
import { InlineError } from '../../shared/ui/inline-error/inline-error';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { AppSelect } from '../../shared/ui/select/app-select';
import { DecklistReviewComponent } from './decklist-review/decklist-review';

type CreateMode = 'empty' | 'paste';

@Component({
  selector: 'app-decks',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    NgIcon,
    HlmBadgeImports,
    HlmButtonImports,
    HlmAlertDialogImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSpinnerImports,
    HlmTextareaImports,
    EmptyState,
    ErrorState,
    FieldError,
    InlineError,
    LoadingState,
    PageHeader,
    AppSelect,
    DecklistReviewComponent,
  ],
  providers: [
    provideIcons({
      lucideAlertTriangle,
      lucideArchive,
      lucideClipboardPaste,
      lucideLayers,
      lucidePlus,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './decks.html',
})
export class Decks {
  private readonly _decks = inject(DeckService);
  private readonly _reviewer = inject(DecklistReviewService);
  private readonly _formBuilder = inject(NonNullableFormBuilder);
  private readonly _router = inject(Router);
  private readonly _createDialog = viewChild.required<HlmDialog>('createDialog');
  private readonly _confirmCreateDialog = viewChild.required<HlmAlertDialog>('confirmCreateDialog');

  readonly decks = signal<DeckSummary[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly includeArchived = signal(false);
  readonly submitting = signal(false);
  readonly formError = signal<string | null>(null);
  readonly formatOptions = DECK_FORMATS;

  readonly mode = signal<CreateMode>('empty');
  readonly decklistText = signal('');
  readonly review = signal<DecklistReview | null>(null);
  readonly reviewing = signal(false);
  readonly reviewError = signal<string | null>(null);
  readonly reviewAttempted = signal(false);
  readonly preparing = this._reviewer.preparing;
  readonly preparedCards = this._reviewer.preparedCards;
  readonly creationPlan = computed(() => {
    const review = this.review();
    return review === null ? null : planDeckCreation(review);
  });
  readonly shortfallSummary = computed(() => {
    const plan = this.creationPlan();
    if (plan === null) return [];
    return plan.shortfalls.map((shortfall) =>
      shortfall.status === 'unowned'
        ? `${shortfall.cardName} — ${shortfall.quantity} not in your Collection`
        : `${shortfall.cardName} — ${shortfall.shortBy} of ${shortfall.quantity} short`,
    );
  });

  readonly activeDecks = computed(() => this.decks().filter((deck) => deck.archivedAt === null));
  readonly archivedDecks = computed(() => this.decks().filter((deck) => deck.archivedAt !== null));
  readonly warningCount = computed(() =>
    this.activeDecks().reduce((total, deck) => total + deck.warningCount, 0),
  );

  readonly form = this._formBuilder.group({
    name: ['', Validators.required],
    format: ['commander' as DeckFormat, Validators.required],
    notes: [''],
  });

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    try {
      // Load archived Decks too, so the empty state can tell "no Decks" from "all archived".
      this.decks.set(await this._decks.listDecks(true));
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Decks failed to load.');
    } finally {
      this.loading.set(false);
    }
  }

  toggleArchived(): void {
    this.includeArchived.update((value) => !value);
  }

  openCreate(): void {
    this.form.reset({ name: '', format: 'commander', notes: '' });
    this.formError.set(null);
    this.mode.set('empty');
    this.decklistText.set('');
    this.review.set(null);
    this.reviewError.set(null);
    this.reviewAttempted.set(false);
    this._createDialog().open();
  }

  setMode(mode: CreateMode): void {
    this.mode.set(mode);
    this.reviewError.set(null);
  }

  onDecklistInput(event: Event): void {
    this.decklistText.set((event.target as HTMLTextAreaElement).value);
    this.review.set(null);
    this.reviewError.set(null);
  }

  /**
   * Reviews the pasted list in place. Name and Format are still required, but a short, unowned,
   * ambiguous, or unreadable line never blocks the review.
   */
  async reviewPasted(): Promise<void> {
    if (this.reviewing()) return;

    this.reviewAttempted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const text = this.decklistText().trim();
    if (text === '') return;

    this.reviewing.set(true);
    this.reviewError.set(null);
    this.review.set(null);

    try {
      const deckLocationIds = new Set(this.decks().map((deck) => deck.id));
      this.review.set(await this._reviewer.review(text, deckLocationIds));
    } catch (error) {
      this.reviewError.set(
        error instanceof Error ? error.message : 'The decklist could not be reviewed.',
      );
    } finally {
      this.reviewing.set(false);
    }
  }

  readonly decklistEmpty = computed(
    () => this.reviewAttempted() && this.decklistText().trim() === '',
  );

  closeCreate(): void {
    this._createDialog().close();
  }

  onNameInput(): void {
    this.clearControlError('name', 'duplicateName');
  }

  /** The empty-deck form's submit; paste mode creates through its explicit action instead. */
  async create(): Promise<void> {
    if (this.mode() !== 'empty') return;
    if (this.submitting()) return;
    if (!this.validateDetails()) return;

    const value = this.form.getRawValue();
    this.submitting.set(true);
    this.formError.set(null);

    try {
      const deck = await this._decks.createDeck({
        name: value.name,
        format: value.format,
        notes: value.notes.trim() === '' ? null : value.notes.trim(),
      });
      toast.success(`${deck.name} created.`);
      this._createDialog().close();
      await this.load();
    } catch (error) {
      this.formError.set(error instanceof Error ? error.message : 'The Deck was not created.');
    } finally {
      this.submitting.set(false);
    }
  }

  /** Creates from the reviewed pasted list, asking first when coverage is short or missing. */
  requestCreateFromReview(): void {
    if (this.submitting()) return;
    if (!this.validateDetails()) return;

    const plan = this.creationPlan();
    if (plan === null) return;

    this.formError.set(null);

    if (plan.missingCopies > 0) {
      this._confirmCreateDialog().open();
      return;
    }

    void this.createFromReview();
  }

  async createFromReview(): Promise<void> {
    const plan = this.creationPlan();
    if (plan === null || this.submitting()) return;
    if (!this.validateDetails()) return;

    const value = this.form.getRawValue();
    this.submitting.set(true);
    this.formError.set(null);

    try {
      const deck = await this._decks.createDeckFromReview({
        name: value.name,
        format: value.format,
        notes: value.notes.trim() === '' ? null : value.notes.trim(),
        slots: plan.slots,
        warnings: plan.warnings,
      });
      this._confirmCreateDialog().close();
      this._createDialog().close();
      toast.success(`${deck.name} created.`);
      await this._router.navigate(['/decks', deck.id]);
    } catch (error) {
      if (error instanceof DeckCreationIncompleteError) {
        this._confirmCreateDialog().close();
        this._createDialog().close();
        toast.error(error.message);
        await this.load();
        await this._router.navigate(['/decks', error.deck.id]);
      } else {
        this.formError.set(error instanceof Error ? error.message : 'The Deck was not created.');
      }
    } finally {
      this.submitting.set(false);
    }
  }

  cardCount(deck: DeckSummary): string {
    return formatCardCount(deck.cardCount);
  }

  commanderLabel(deck: DeckSummary): string {
    return deck.commanderNames.length === 0 ? 'No commander' : deck.commanderNames.join(' + ');
  }

  private validateDetails(): boolean {
    const value = this.form.getRawValue();

    if (!DECK_FORMATS.some((format) => format.value === value.format)) {
      this.form.controls.format.setErrors({
        ...this.form.controls.format.errors,
        invalidFormat: true,
      });
    } else {
      this.clearControlError('format', 'invalidFormat');
    }

    if (this.isDuplicateName(value.name)) {
      this.form.controls.name.setErrors({
        ...this.form.controls.name.errors,
        duplicateName: true,
      });
    } else {
      this.clearControlError('name', 'duplicateName');
    }

    this.form.markAllAsTouched();
    return this.form.valid;
  }

  private isDuplicateName(name: string): boolean {
    const normalized = name.trim().toLocaleLowerCase();
    if (normalized === '') return false;

    return this.decks().some((deck) => deck.name.trim().toLocaleLowerCase() === normalized);
  }

  private clearControlError(controlName: 'name' | 'format', errorName: string): void {
    const control = this.form.controls[controlName];
    const errors = control.errors;
    if (errors === null || !(errorName in errors)) return;

    const next = { ...errors };
    delete next[errorName];
    control.setErrors(Object.keys(next).length === 0 ? null : next);
  }
}
