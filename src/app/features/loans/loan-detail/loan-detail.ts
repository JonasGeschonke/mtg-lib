import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideArrowLeftRight,
  lucideHandshake,
  lucideUndo2,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { AuthService } from '../../../core/auth/auth.service';
import { movementTypeLabel } from '../../../core/collection/collection.service';
import {
  LoanDetail,
  LoanItem,
  LoanMovement,
  LoanService,
  loanDirectionLabel,
} from '../../../core/loans/loan.service';
import { LocationNode, LocationService } from '../../../core/locations/location.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { InlineError } from '../../../shared/ui/inline-error/inline-error';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { LocationPathPipe } from '../../../shared/ui/location-path/location-path.pipe';
import { AppSelect } from '../../../shared/ui/select/app-select';

@Component({
  selector: 'app-loan-detail',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    NgIcon,
    HlmBadgeImports,
    HlmButtonImports,
    HlmDialogImports,
    HlmLabelImports,
    HlmSpinnerImports,
    EmptyState,
    ErrorState,
    InlineError,
    LoadingState,
    PageHeader,
    LocationPathPipe,
    AppSelect,
  ],
  providers: [
    provideIcons({ lucideArrowLeft, lucideArrowLeftRight, lucideHandshake, lucideUndo2 }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './loan-detail.html',
})
export class LoanDetailPage {
  private readonly _loans = inject(LoanService);
  private readonly _locations = inject(LocationService);
  private readonly _auth = inject(AuthService);
  private readonly _route = inject(ActivatedRoute);
  private readonly _formBuilder = inject(NonNullableFormBuilder);
  private readonly _returnDialog = viewChild.required<HlmDialog>('returnDialog');
  private readonly _loanId = this._route.snapshot.paramMap.get('id') ?? '';

  readonly loan = signal<LoanDetail | null>(null);
  readonly locations = signal<LocationNode[]>([]);
  readonly loading = signal(true);
  readonly notFound = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly returnSubmitting = signal(false);
  readonly returnError = signal<string | null>(null);
  readonly selectedReturnIds = signal<string[]>([]);

  readonly currentUserId = computed(() => this._auth.user()?.id ?? null);
  readonly isParty = computed(() => {
    const loan = this.loan();
    if (loan === null) return false;
    return loan.owner.id === this.currentUserId() || loan.custodian.id === this.currentUserId();
  });
  readonly canReturn = computed(() => this.loan()?.state === 'active' && this.isParty());
  readonly outstandingItems = computed(
    () => this.loan()?.items.filter((item) => item.returnedAt === null) ?? [],
  );
  readonly direction = computed(() => {
    const loan = this.loan();
    return loan === null ? '' : loanDirectionLabel(loan, this.currentUserId());
  });

  readonly returnForm = this._formBuilder.group({
    destinationId: [''],
  });

  constructor() {
    void this.load();
    void this.loadLocations();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.notFound.set(false);
    this.errorMessage.set(null);

    try {
      const loan = await this._loans.getLoan(this._loanId);

      if (loan === null) {
        this.notFound.set(true);
        return;
      }

      this.loan.set(loan);
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'The Loan failed to load.');
    } finally {
      this.loading.set(false);
    }
  }

  openReturn(): void {
    this.returnForm.reset({ destinationId: '' });
    this.returnError.set(null);
    this.selectedReturnIds.set(this.outstandingItems().map((item) => item.copyId));
    this._returnDialog().open();
  }

  closeReturn(): void {
    this._returnDialog().close();
  }

  toggleReturn(copyId: string): void {
    this.selectedReturnIds.update((selected) =>
      selected.includes(copyId) ? selected.filter((id) => id !== copyId) : [...selected, copyId],
    );
  }

  isReturnSelected(copyId: string): boolean {
    return this.selectedReturnIds().includes(copyId);
  }

  async submitReturn(): Promise<void> {
    if (this.returnSubmitting()) return;

    const loan = this.loan();
    if (loan === null) return;

    const destinationId = this.returnForm.controls.destinationId.value;
    if (destinationId === '') {
      this.returnError.set('Choose where the returned Card Copies will go.');
      return;
    }

    if (this.selectedReturnIds().length === 0) {
      this.returnError.set('Choose at least one outstanding Card Copy.');
      return;
    }

    this.returnSubmitting.set(true);
    this.returnError.set(null);

    try {
      const selected = this.selectedReturnIds();
      const allOutstanding = this.outstandingItems().every((item) =>
        selected.includes(item.copyId),
      );

      await this._loans.returnLoan(loan.id, allOutstanding ? null : selected, destinationId);
      this._returnDialog().close();
      toast.success(allOutstanding ? 'Card Copies returned.' : 'Return recorded.');
      await this.load();
    } catch (error) {
      this.returnError.set(
        error instanceof Error ? error.message : 'The return could not be recorded.',
      );
    } finally {
      this.returnSubmitting.set(false);
    }
  }

  async loadLocations(): Promise<void> {
    try {
      this.locations.set(await this._locations.listLocations());
    } catch {
      this.locations.set([]);
    }
  }

  itemPrinting(item: LoanItem): string {
    if (item.printing === null) return 'No specific Printing';
    return `${item.printing.setCode.toUpperCase()} · #${item.printing.collectorNumber} · ${item.printing.rarity} · ${item.printing.language}`;
  }

  itemAttributes(item: LoanItem): string {
    if (item.isProxy) return 'Proxy';
    return `${item.finish ?? '—'} · ${item.condition ?? '—'}`;
  }

  movementLabel(movement: LoanMovement): string {
    return movementTypeLabel(movement.movementType);
  }

  movementSummary(movement: LoanMovement): string {
    switch (movement.movementType) {
      case 'created':
        return `Added to ${movement.toLocationName ?? 'the Collection'}`;
      case 'location_change':
        return `${movement.fromLocationName ?? '—'} → ${movement.toLocationName ?? '—'}`;
      case 'loan':
        return `Lent to ${movement.toCustodianName ?? 'another User'} (${movement.fromLocationName ?? '—'} → ${movement.toLocationName ?? '—'})`;
      case 'return':
        return `Returned to ${movement.toCustodianName ?? 'the Owner'} (${movement.fromLocationName ?? '—'} → ${movement.toLocationName ?? '—'})`;
      case 'custody_change':
        return `${movement.fromCustodianName ?? '—'} → ${movement.toCustodianName ?? '—'}`;
      case 'archived':
        return 'Archived and removed from active use';
      case 'restored':
        return 'Restored to the Collection';
    }
  }
}
