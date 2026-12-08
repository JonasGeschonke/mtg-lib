import { DatePipe } from '@angular/common';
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
  lucideArchive,
  lucideArchiveRestore,
  lucideArrowLeft,
  lucidePencil,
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
import { AuthService } from '../../../core/auth/auth.service';
import type {
  CardCondition,
  CardFinish,
  LocationOption,
} from '../../../core/catalog/catalog-search.service';
import {
  CollectionService,
  CopyDetail,
  MovementEntry,
  movementTypeLabel,
  printingImage,
} from '../../../core/collection/collection.service';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { InlineError } from '../../../shared/ui/inline-error/inline-error';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { Pagination } from '../../../shared/ui/pagination/pagination';
import { LocationPathPipe } from '../../../shared/ui/location-path/location-path.pipe';
import { AppSelect } from '../../../shared/ui/select/app-select';

const FINISHES: readonly CardFinish[] = ['nonfoil', 'foil', 'etched'];
const CONDITIONS: readonly CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const MOVEMENT_PAGE_SIZE = 10;

@Component({
  selector: 'app-copy-detail',
  imports: [
    DatePipe,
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
    Pagination,
    LocationPathPipe,
    AppSelect,
  ],
  providers: [provideIcons({ lucideArchive, lucideArchiveRestore, lucideArrowLeft, lucidePencil })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './copy-detail.html',
})
export class CopyDetailPage {
  private readonly _collection = inject(CollectionService);
  private readonly _auth = inject(AuthService);
  private readonly _route = inject(ActivatedRoute);
  private readonly _formBuilder = inject(NonNullableFormBuilder);
  private readonly _copyId = this._route.snapshot.paramMap.get('id') ?? '';
  private readonly _editDialog = viewChild.required<HlmDialog>('editDialog');
  private readonly _archiveDialog = viewChild.required<HlmAlertDialog>('archiveDialog');

  readonly copy = signal<CopyDetail | null>(null);
  readonly movements = signal<MovementEntry[]>([]);
  readonly movementTotal = signal(0);
  readonly movementPage = signal(1);
  readonly movementsLoading = signal(false);
  readonly movementsError = signal<string | null>(null);
  readonly locations = signal<LocationOption[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);
  readonly archivePending = signal(false);
  readonly restorePending = signal(false);

  readonly finishes = FINISHES;
  readonly conditions = CONDITIONS;
  readonly movementPageSize = MOVEMENT_PAGE_SIZE;

  readonly isOwner = computed(
    () => this.copy() !== null && this.copy()?.owner.id === this._auth.user()?.id,
  );

  readonly finishOptions = computed<readonly CardFinish[]>(
    () => this.copy()?.printing?.finishes ?? FINISHES,
  );

  readonly movementPages = computed(() =>
    Math.max(1, Math.ceil(this.movementTotal() / MOVEMENT_PAGE_SIZE)),
  );

  readonly form = this._formBuilder.group({
    finish: ['nonfoil' as CardFinish],
    condition: ['NM' as CardCondition],
    language: [''],
    locationId: ['', Validators.required],
    purchasePrice: [''],
    purchaseCurrency: [''],
    notes: [''],
  });

  constructor() {
    void this.load();
    void this.loadLocations();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.movementsError.set(null);

    try {
      const copy = await this._collection.getCopy(this._copyId);

      if (copy === null) {
        this.errorMessage.set('This Card Copy does not exist.');
        return;
      }

      this.copy.set(copy);
      this.movementPage.set(1);
      await this.loadMovements(1);
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'The Card Copy failed to load.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  async loadMovements(page: number): Promise<void> {
    const safePage = Math.max(1, page);
    this.movementsLoading.set(true);
    this.movementsError.set(null);

    try {
      const result = await this._collection.listMovements(
        this._copyId,
        safePage,
        MOVEMENT_PAGE_SIZE,
      );
      this.movements.set(result.items);
      this.movementTotal.set(result.total);
      this.movementPage.set(safePage);
    } catch (error) {
      this.movementsError.set(
        error instanceof Error ? error.message : 'The Movement history failed to load.',
      );
    } finally {
      this.movementsLoading.set(false);
    }
  }

  openEdit(): void {
    const copy = this.copy();
    if (copy === null || !this.isOwner()) return;

    this.formError.set(null);
    this.form.reset({
      finish: copy.finish ?? this.finishOptions()[0] ?? 'nonfoil',
      condition: copy.condition ?? 'NM',
      language: copy.language ?? '',
      locationId: copy.location.id,
      purchasePrice: copy.purchasePrice === null ? '' : String(copy.purchasePrice),
      purchaseCurrency: copy.purchaseCurrency ?? '',
      notes: copy.notes ?? '',
    });

    if (copy.isProxy) {
      this.form.controls.finish.disable();
      this.form.controls.condition.disable();
    } else {
      this.form.controls.finish.enable();
      this.form.controls.condition.enable();
    }

    this._editDialog().open();
  }

  onCurrencyInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const upper = input.value
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 3);
    input.value = upper;
    this.form.controls.purchaseCurrency.setValue(upper);
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const copy = this.copy();
    if (copy === null) return;

    const value = this.form.getRawValue();
    const price = parsePrice(value.purchasePrice);
    const currency = value.purchaseCurrency.trim().toUpperCase();

    if (price === 'invalid') {
      this.formError.set('Enter a purchase price of zero or more.');
      return;
    }

    if ((price === null) !== (currency.length === 0)) {
      this.formError.set('Enter both a purchase price and its three-letter currency.');
      return;
    }

    if (currency.length > 0 && !/^[A-Z]{3}$/.test(currency)) {
      this.formError.set('Use a three-letter currency code such as EUR or USD.');
      return;
    }

    this.saving.set(true);
    this.formError.set(null);

    try {
      await this._collection.updateCopy(copy.id, {
        finish: copy.isProxy ? null : value.finish,
        condition: copy.isProxy ? null : value.condition,
        language: value.language.trim() === '' ? null : value.language.trim(),
        locationId: value.locationId,
        purchasePrice: price,
        purchaseCurrency: currency.length === 0 ? null : currency,
        notes: value.notes.trim() === '' ? null : value.notes.trim(),
      });

      this._editDialog().close();
      toast.success('Card Copy updated.');
      await this.refresh();
    } catch (error) {
      this.formError.set(
        error instanceof Error ? error.message : 'The Card Copy could not be saved.',
      );
    } finally {
      this.saving.set(false);
    }
  }

  async archive(): Promise<void> {
    if (this.archivePending()) return;

    const copy = this.copy();
    if (copy === null || !this.isOwner()) return;

    this.archivePending.set(true);

    try {
      await this._collection.archiveCopy(copy.id);
      this._archiveDialog().close();
      toast.success('Card Copy archived.');
      await this.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The Card Copy could not be archived.');
    } finally {
      this.archivePending.set(false);
    }
  }

  async restore(): Promise<void> {
    if (this.restorePending()) return;

    const copy = this.copy();
    if (copy === null || !this.isOwner()) return;

    this.restorePending.set(true);

    try {
      await this._collection.restoreCopy(copy.id);
      toast.success('Card Copy restored.');
      await this.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The Card Copy could not be restored.');
    } finally {
      this.restorePending.set(false);
    }
  }

  /**
   * Reloads the Card Copy in place after a save, archive, or restore. The page keeps its current
   * data and scroll position instead of falling back to the full-page loading state.
   */
  private async refresh(): Promise<void> {
    try {
      const copy = await this._collection.getCopy(this._copyId);

      if (copy === null) {
        this.copy.set(null);
        this.errorMessage.set('This Card Copy no longer exists.');
        return;
      }

      this.copy.set(copy);
      await this.loadMovements(this.movementPage());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The Card Copy could not be refreshed.');
    }
  }

  image(): string | null {
    return printingImage(this.copy()?.printing ?? null);
  }

  printingLabel(copy: CopyDetail): string {
    const printing = copy.printing;
    if (printing === null) return 'No specific Printing';
    const set = printing.setName ?? printing.setCode.toUpperCase();
    return `${set} · #${printing.collectorNumber} · ${printing.rarity} · ${printing.language}`;
  }

  purchaseLabel(copy: CopyDetail): string {
    if (copy.purchasePrice === null || copy.purchaseCurrency === null) return 'Not recorded';
    return `${copy.purchasePrice} ${copy.purchaseCurrency}`;
  }

  movementSummary(entry: MovementEntry): string {
    switch (entry.movementType) {
      case 'created':
        return `Added to ${entry.toLocationName ?? 'the Collection'}`;
      case 'location_change':
        return `${entry.fromLocationName ?? '—'} → ${entry.toLocationName ?? '—'}`;
      case 'loan':
        return `Lent to ${entry.toCustodianName ?? 'another User'} (${entry.fromLocationName ?? '—'} → ${entry.toLocationName ?? '—'})`;
      case 'return':
        return `Returned to ${entry.toCustodianName ?? 'the Owner'} (${entry.fromLocationName ?? '—'} → ${entry.toLocationName ?? '—'})`;
      case 'custody_change':
        return `${entry.fromCustodianName ?? '—'} → ${entry.toCustodianName ?? '—'}`;
      case 'archived':
        return 'Archived and removed from active use';
      case 'restored':
        return 'Restored to the Collection';
    }
  }

  movementLabel(entry: MovementEntry): string {
    return movementTypeLabel(entry.movementType);
  }

  private async loadLocations(): Promise<void> {
    try {
      this.locations.set(await this._collection.listLocations());
    } catch {
      this.locations.set([]);
    }
  }
}

function parsePrice(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return 'invalid';
  return value;
}
