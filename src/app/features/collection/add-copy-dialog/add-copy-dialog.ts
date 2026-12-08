import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCheckboxImports } from '@spartan-ng/helm/checkbox';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { AuthService } from '../../../core/auth/auth.service';
import type {
  CardCondition,
  CardFinish,
  CatalogCard,
  CatalogPrinting,
  LocationOption,
} from '../../../core/catalog/catalog-search.service';
import { CollectionPrinting, CollectionService } from '../../../core/collection/collection.service';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { InlineError } from '../../../shared/ui/inline-error/inline-error';
import { LocationPathPipe } from '../../../shared/ui/location-path/location-path.pipe';
import { AppSelect } from '../../../shared/ui/select/app-select';

const FINISHES: readonly CardFinish[] = ['nonfoil', 'foil', 'etched'];
const CONDITIONS: readonly CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];

/**
 * Manual add-copy flow opened from a catalog result.
 *
 * The Owner is always the signed-in User: the RLS policy allows a User to create only their own
 * Card Copies. Finish options come from the chosen Printing, and the first copy of a genuine Card
 * Copy defaults to nonfoil, NM, and the Printing language.
 */
@Component({
  selector: 'app-add-copy-dialog',
  imports: [
    ReactiveFormsModule,
    NgIcon,
    HlmBadgeImports,
    HlmButtonImports,
    HlmCheckboxImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSpinnerImports,
    HlmTextareaImports,
    FieldError,
    InlineError,
    LocationPathPipe,
    AppSelect,
  ],
  providers: [provideIcons({ lucidePlus })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './add-copy-dialog.html',
})
export class AddCopyDialog {
  private readonly _collection = inject(CollectionService);
  private readonly _auth = inject(AuthService);
  private readonly _formBuilder = inject(NonNullableFormBuilder);
  private readonly _dialog = viewChild.required<HlmDialog>('dialog');

  readonly created = output<number>();

  readonly targetCard = signal<CatalogCard | null>(null);
  readonly printings = signal<CollectionPrinting[]>([]);
  readonly locations = signal<LocationOption[]>([]);
  readonly selectedPrinting = signal<CollectionPrinting | null>(null);
  readonly proxy = signal(false);
  readonly loadingOptions = signal(false);
  readonly optionsError = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly formError = signal<string | null>(null);
  readonly creatingLocation = signal(false);

  readonly finishes = FINISHES;
  readonly conditions = CONDITIONS;
  readonly currentUserName = computed(() => this._auth.displayName() ?? 'You');
  readonly finishOptions = computed<readonly CardFinish[]>(
    () => this.selectedPrinting()?.finishes ?? FINISHES,
  );

  readonly form = this._formBuilder.group({
    printingId: [''],
    quantity: [1, [Validators.required, Validators.min(1), Validators.max(99), validWholeNumber]],
    finish: ['nonfoil' as CardFinish],
    condition: ['NM' as CardCondition],
    language: [''],
    locationId: ['', Validators.required],
    purchasePrice: [''],
    purchaseCurrency: [''],
    notes: [''],
  });

  readonly newLocationForm = this._formBuilder.group({
    name: ['', Validators.required],
  });

  async open(card: CatalogCard, initialPrinting: CatalogPrinting | null): Promise<void> {
    this.targetCard.set(card);
    this.formError.set(null);
    this.optionsError.set(null);
    this.proxy.set(false);
    this.selectedPrinting.set(null);
    this._dialog().open();

    await this.loadOptions(card, initialPrinting);
  }

  close(): void {
    this._dialog().close();
  }

  setProxy(value: boolean): void {
    this.proxy.set(value);

    if (value) {
      this.form.controls.finish.disable();
      this.form.controls.condition.disable();
    } else {
      this.form.controls.finish.enable();
      this.form.controls.condition.enable();
    }
  }

  onPrintingChange(event: Event): void {
    const id = selectValue(event);
    const printing = this.printings().find((candidate) => candidate.id === id) ?? null;
    this.selectedPrinting.set(printing);

    if (printing === null) return;

    const currentFinish = this.form.controls.finish.value;
    if (!printing.finishes.includes(currentFinish)) {
      this.form.controls.finish.setValue(defaultFinish(printing));
    }
    this.form.controls.language.setValue(printing.language);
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

  quantityError(): string {
    const control = this.form.controls.quantity;
    if (control.errors?.['required'] || control.value === null) {
      return 'Enter how many copies to add.';
    }
    if (control.errors?.['min']) return 'Add at least one copy.';
    if (control.errors?.['max']) return 'Add at most 99 copies at a time.';
    return 'Enter a whole number between 1 and 99.';
  }

  /** Full detail for the open option list; the closed select shows a compact summary instead. */
  printingOptionLabel(printing: CollectionPrinting): string {
    return (
      `${printing.setCode.toUpperCase()} · #${printing.collectorNumber} · ` +
      `${printing.setName ?? printing.setCode} (${printing.language}, ${printing.rarity}) — ` +
      printing.finishes.join(', ')
    );
  }

  /** Compact label shown while the Printing select is closed. */
  selectedPrintingSummary(): string {
    const printing = this.selectedPrinting();
    if (printing === null) return 'No specific Printing';
    return `${printing.setCode.toUpperCase()} · #${printing.collectorNumber} · ${printing.language}`;
  }

  async createLocation(): Promise<void> {
    if (this.creatingLocation()) return;
    if (this.newLocationForm.invalid) {
      this.newLocationForm.markAllAsTouched();
      return;
    }

    this.creatingLocation.set(true);
    this.optionsError.set(null);

    try {
      const location = await this._collection.createLocation(
        this.newLocationForm.getRawValue().name,
      );
      this.locations.update((locations) =>
        [...locations, location].sort((left, right) => left.name.localeCompare(right.name)),
      );
      this.form.controls.locationId.setValue(location.id);
      this.newLocationForm.reset();
    } catch (error) {
      this.optionsError.set(messageOf(error));
    } finally {
      this.creatingLocation.set(false);
    }
  }

  async submit(): Promise<void> {
    if (this.submitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const card = this.targetCard();
    if (card === null) return;

    const value = this.form.getRawValue();
    const isProxy = this.proxy();
    const printing = this.selectedPrinting();

    if (!isProxy && printing === null) {
      this.formError.set('Choose a Printing for a genuine Card Copy.');
      return;
    }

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

    this.submitting.set(true);
    this.formError.set(null);

    try {
      const ids = await this._collection.createCopies({
        cardId: card.id,
        printingId: printing?.id ?? null,
        finish: isProxy ? null : value.finish,
        condition: isProxy ? null : value.condition,
        language: value.language.trim() === '' ? null : value.language.trim(),
        locationId: value.locationId,
        quantity: value.quantity,
        proxy: isProxy,
        purchasePrice: price,
        purchaseCurrency: currency.length === 0 ? null : currency,
        notes: value.notes.trim() === '' ? null : value.notes.trim(),
      });

      this.created.emit(ids.length);
      this._dialog().close();
    } catch (error) {
      this.formError.set(messageOf(error));
    } finally {
      this.submitting.set(false);
    }
  }

  private async loadOptions(
    card: CatalogCard,
    initialPrinting: CatalogPrinting | null,
  ): Promise<void> {
    this.loadingOptions.set(true);
    this.printings.set([]);
    this.locations.set([]);

    try {
      const [printings, locations] = await Promise.all([
        this._collection.listPrintings(card.id),
        this._collection.listLocations(),
      ]);

      this.printings.set(printings);
      this.locations.set(locations);

      const chosen =
        printings.find((printing) => printing.id === initialPrinting?.id) ?? printings[0] ?? null;

      this.selectedPrinting.set(chosen);
      this.form.reset({
        printingId: chosen?.id ?? '',
        quantity: 1,
        finish: defaultFinish(chosen),
        condition: 'NM',
        language: chosen?.language ?? 'en',
        locationId: locations[0]?.id ?? '',
        purchasePrice: '',
        purchaseCurrency: '',
        notes: '',
      });
      this.form.controls.finish.enable();
      this.form.controls.condition.enable();
      this.proxy.set(false);
    } catch (error) {
      this.optionsError.set(messageOf(error));
    } finally {
      this.loadingOptions.set(false);
    }
  }
}

function validWholeNumber(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'number' && Number.isInteger(control.value)
    ? null
    : { wholeNumber: true };
}

function defaultFinish(printing: CollectionPrinting | null): CardFinish {
  if (printing !== null) {
    if (printing.finishes.includes('nonfoil')) return 'nonfoil';
    return printing.finishes[0] ?? 'nonfoil';
  }
  return 'nonfoil';
}

function parsePrice(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return 'invalid';
  return value;
}

function selectValue(event: Event): string {
  return (event.target as HTMLSelectElement).value;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'The Card Copy could not be created.';
}
