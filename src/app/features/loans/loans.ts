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
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeftRight,
  lucideHandshake,
  lucidePlus,
  lucideSearch,
  lucideX,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { AuthService } from '../../core/auth/auth.service';
import {
  LoanFilters,
  LoanListState,
  LoanParty,
  LoanRole,
  LoanService,
  LoanSummary,
  LoanableCopy,
  defaultLoanFilters,
  loanCounterparty,
  loanDirectionLabel,
} from '../../core/loans/loan.service';
import { LocationNode, LocationService } from '../../core/locations/location.service';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { FieldError } from '../../shared/ui/field-error/field-error';
import { FilterBar } from '../../shared/ui/filter-bar/filter-bar';
import { InlineError } from '../../shared/ui/inline-error/inline-error';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { LocationPathPipe } from '../../shared/ui/location-path/location-path.pipe';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { AppSelect } from '../../shared/ui/select/app-select';
import { debouncedFilter } from '../../shared/util/filter-apply';

@Component({
  selector: 'app-loans',
  imports: [
    DatePipe,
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
    FilterBar,
    InlineError,
    LoadingState,
    LocationPathPipe,
    PageHeader,
    AppSelect,
  ],
  providers: [
    provideIcons({
      lucideArrowLeftRight,
      lucideHandshake,
      lucidePlus,
      lucideSearch,
      lucideX,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './loans.html',
})
export class Loans {
  private readonly _loans = inject(LoanService);
  private readonly _locations = inject(LocationService);
  private readonly _auth = inject(AuthService);
  private readonly _router = inject(Router);
  private readonly _formBuilder = inject(NonNullableFormBuilder);
  private readonly _createDialog = viewChild.required<HlmDialog>('createDialog');

  /** How many Card badges a list row shows before folding the rest into "+N more". */
  readonly rowItemLimit = 3;
  /** How many Card Copies the create dialog lists before offering "Show all". */
  readonly copyLimit = 8;

  readonly filters = signal<LoanFilters>(defaultLoanFilters());
  readonly loans = signal<LoanSummary[]>([]);
  readonly total = signal(0);
  readonly truncated = signal(false);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly people = signal<LoanParty[]>([]);
  readonly loanableCopies = signal<LoanableCopy[]>([]);
  readonly locations = signal<LocationNode[]>([]);
  readonly optionsLoading = signal(false);
  readonly optionsError = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly formError = signal<string | null>(null);
  readonly copyQuery = signal('');
  readonly showAllCopies = signal(false);
  readonly selectedCopyIds = signal<string[]>([]);

  readonly currentUserId = computed(() => this._auth.user()?.id ?? null);
  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();
    const defaults = defaultLoanFilters();
    return (
      filters.state !== defaults.state ||
      filters.role !== defaults.role ||
      filters.q.trim().length > 0
    );
  });
  readonly borrowerOptions = computed(() =>
    this.people().filter((person) => person.id !== this.currentUserId()),
  );
  readonly filteredCopies = computed(() => {
    const query = this.copyQuery().trim().toLowerCase();
    if (query.length === 0) return this.loanableCopies();

    return this.loanableCopies().filter(
      (copy) =>
        copy.cardName.toLowerCase().includes(query) ||
        (copy.printing?.setCode ?? '').toLowerCase().includes(query),
    );
  });
  readonly visibleCopies = computed(() =>
    this.showAllCopies() ? this.filteredCopies() : this.filteredCopies().slice(0, this.copyLimit),
  );
  readonly selectedCount = computed(() => this.selectedCopyIds().length);

  readonly form = this._formBuilder.group({
    borrowerId: ['', Validators.required],
    destinationId: ['', Validators.required],
    note: [''],
  });

  private readonly _applyFilters = debouncedFilter(() => void this.load());

  constructor() {
    void this.load();
    void this.loadOptions();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    try {
      const result = await this._loans.listLoans(this.filters());
      this.loans.set(result.items);
      this.total.set(result.total);
      this.truncated.set(result.truncated);
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Loans failed to load.');
    } finally {
      this.loading.set(false);
    }
  }

  async loadOptions(): Promise<void> {
    this.optionsLoading.set(true);
    this.optionsError.set(null);

    try {
      const [people, copies, locations] = await Promise.all([
        this._loans.listPeople(),
        this._loans.listLoanableCopies(),
        this._locations.listLocations(),
      ]);
      this.people.set(people);
      this.loanableCopies.set(copies);
      this.locations.set(locations);
    } catch (error) {
      this.optionsError.set(
        error instanceof Error ? error.message : 'The Loan options failed to load.',
      );
    } finally {
      this.optionsLoading.set(false);
    }
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    void this.load();
  }

  setQuery(event: Event): void {
    this.filters.update((filters) => ({ ...filters, q: inputValue(event) }));
    this._applyFilters();
  }

  setState(event: Event): void {
    this.filters.update((filters) => ({
      ...filters,
      state: selectValue(event) as LoanListState,
    }));
    void this.load();
  }

  setRole(event: Event): void {
    this.filters.update((filters) => ({ ...filters, role: selectValue(event) as LoanRole }));
    void this.load();
  }

  reset(): void {
    this.filters.set(defaultLoanFilters());
    void this.load();
  }

  async openCreate(): Promise<void> {
    this.form.reset({ borrowerId: '', destinationId: '', note: '' });
    this.copyQuery.set('');
    this.showAllCopies.set(false);
    this.selectedCopyIds.set([]);
    this.formError.set(null);

    if (this.loanableCopies().length === 0 || this.optionsError() !== null) {
      await this.loadOptions();
    }

    this._createDialog().open();
  }

  closeCreate(): void {
    this._createDialog().close();
  }

  setCopyQuery(event: Event): void {
    this.copyQuery.set(inputValue(event));
    this.showAllCopies.set(false);
  }

  revealAllCopies(): void {
    this.showAllCopies.set(true);
  }

  toggleCopy(copyId: string): void {
    this.selectedCopyIds.update((selected) =>
      selected.includes(copyId) ? selected.filter((id) => id !== copyId) : [...selected, copyId],
    );
  }

  isSelected(copyId: string): boolean {
    return this.selectedCopyIds().includes(copyId);
  }

  async create(): Promise<void> {
    if (this.submitting()) return;

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();

    if (this.selectedCopyIds().length === 0) {
      this.formError.set('Choose at least one Card Copy to lend.');
      return;
    }

    this.submitting.set(true);
    this.formError.set(null);

    try {
      const loan = await this._loans.createLoan({
        borrowerId: value.borrowerId,
        copyIds: this.selectedCopyIds(),
        destinationId: value.destinationId,
        note: value.note.trim() === '' ? null : value.note.trim(),
      });

      this._createDialog().close();
      toast.success('Loan recorded.');
      void this._router.navigate(['/loans', loan.id]);
    } catch (error) {
      this.formError.set(
        error instanceof Error ? error.message : 'The Loan could not be recorded.',
      );
    } finally {
      this.submitting.set(false);
    }
  }

  loanLabel(loan: LoanSummary): string {
    return loanDirectionLabel(loan, this.currentUserId());
  }

  counterparty(loan: LoanSummary): string {
    return loanCounterparty(loan, this.currentUserId()).displayName ?? 'Unknown User';
  }

  copySummary(copy: LoanableCopy): string {
    const printing =
      copy.printing === null
        ? 'No specific Printing'
        : `${copy.printing.setCode.toUpperCase()} · #${copy.printing.collectorNumber}`;
    const attributes = copy.isProxy ? 'Proxy' : `${copy.finish ?? '—'} · ${copy.condition ?? '—'}`;
    return `${printing} · ${attributes}`;
  }

  stateLabel(state: LoanListState): string {
    return state === 'active' ? 'Active' : state === 'returned' ? 'Returned' : 'All';
  }

  roleLabel(role: LoanRole): string {
    return role === 'all' ? 'Everyone' : role === 'lent' ? 'Lent by me' : 'Borrowed by me';
  }
}

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLSelectElement).value;
}

function selectValue(event: Event): string {
  return (event.target as HTMLSelectElement).value;
}
