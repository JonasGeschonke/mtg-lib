import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideAlertTriangle, lucideArchive, lucideLayers, lucidePlus } from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import {
  DECK_FORMATS,
  DeckFormat,
  DeckService,
  DeckSummary,
  formatCardCount,
} from '../../core/decks/deck.service';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { FieldError } from '../../shared/ui/field-error/field-error';
import { InlineError } from '../../shared/ui/inline-error/inline-error';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { AppSelect } from '../../shared/ui/select/app-select';

@Component({
  selector: 'app-decks',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    NgIcon,
    HlmBadgeImports,
    HlmButtonImports,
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
  ],
  providers: [provideIcons({ lucideAlertTriangle, lucideArchive, lucideLayers, lucidePlus })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './decks.html',
})
export class Decks {
  private readonly _decks = inject(DeckService);
  private readonly _formBuilder = inject(NonNullableFormBuilder);
  private readonly _createDialog = viewChild.required<HlmDialog>('createDialog');

  readonly decks = signal<DeckSummary[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly includeArchived = signal(false);
  readonly submitting = signal(false);
  readonly formError = signal<string | null>(null);
  readonly formatOptions = DECK_FORMATS;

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
    this._createDialog().open();
  }

  closeCreate(): void {
    this._createDialog().close();
  }

  async create(): Promise<void> {
    if (this.submitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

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

  cardCount(deck: DeckSummary): string {
    return formatCardCount(deck.cardCount);
  }

  commanderLabel(deck: DeckSummary): string {
    return deck.commanderNames.length === 0 ? 'No commander' : deck.commanderNames.join(' + ');
  }
}
