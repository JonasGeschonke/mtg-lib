import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideMove,
  lucidePencil,
  lucideQrCode,
  lucideTrash2,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmAlertDialog, HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import {
  LOCATION_TYPES,
  LocationContent,
  LocationDetail,
  LocationNode,
  LocationService,
  LocationType,
  MoveContentsMode,
  locationAndDescendantIds,
} from '../../../core/locations/location.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { InlineError } from '../../../shared/ui/inline-error/inline-error';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { LocationPathPipe } from '../../../shared/ui/location-path/location-path.pipe';
import { AppSelect } from '../../../shared/ui/select/app-select';
import { LabelExportPanel } from '../../../shared/labels/label-export';

@Component({
  selector: 'app-location-detail',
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
    EmptyState,
    ErrorState,
    FieldError,
    InlineError,
    LoadingState,
    PageHeader,
    LocationPathPipe,
    AppSelect,
    LabelExportPanel,
  ],
  providers: [
    provideIcons({
      lucideArrowLeft,
      lucideMove,
      lucidePencil,
      lucideQrCode,
      lucideTrash2,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './location-detail.html',
})
export class LocationDetailPage {
  private readonly _locations = inject(LocationService);
  private readonly _route = inject(ActivatedRoute);
  private readonly _router = inject(Router);
  private readonly _formBuilder = inject(NonNullableFormBuilder);
  private readonly _editDialog = viewChild.required<HlmDialog>('editDialog');
  private readonly _moveDialog = viewChild.required<HlmDialog>('moveDialog');
  private readonly _bulkDialog = viewChild.required<HlmDialog>('bulkDialog');
  private readonly _labelDialog = viewChild.required<HlmDialog>('labelDialog');
  private readonly _deleteDialog = viewChild.required<HlmAlertDialog>('deleteDialog');

  private readonly _locationId = this._route.snapshot.paramMap.get('id') ?? '';

  readonly detail = signal<LocationDetail | null>(null);
  readonly nodes = signal<LocationNode[]>([]);
  readonly loading = signal(true);
  readonly notFound = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly selectedCopyIds = signal<ReadonlySet<string>>(new Set());

  /** Narrow screens stop indenting past this depth; the excess depth is shown as a marker. */
  readonly depthCap = 4;

  readonly editSubmitting = signal(false);
  readonly moveSubmitting = signal(false);
  readonly bulkSubmitting = signal(false);
  readonly deleteSubmitting = signal(false);

  readonly editError = signal<string | null>(null);
  readonly moveError = signal<string | null>(null);
  readonly bulkError = signal<string | null>(null);
  readonly deleteError = signal<string | null>(null);

  readonly locationTypes = LOCATION_TYPES;

  readonly location = computed(() => this.detail()?.location ?? null);
  readonly labelTargets = computed(() => {
    const location = this.location();
    return location === null ? [] : [{ id: location.id, name: location.name }];
  });
  readonly counts = computed(() => this.detail()?.counts ?? null);
  readonly hasContents = computed(() => {
    const counts = this.counts();
    return counts !== null && (counts.directCopies > 0 || counts.childLocations > 0);
  });
  readonly selectedCount = computed(() => this.selectedCopyIds().size);
  readonly allSelected = computed(() => {
    const contents = this.detail()?.contents ?? [];
    return contents.length > 0 && contents.every((copy) => this.selectedCopyIds().has(copy.id));
  });
  readonly someSelected = computed(() => this.selectedCount() > 0 && !this.allSelected());

  /** Self and descendants cannot be selected as a new parent or move destination. */
  readonly restrictedIds = computed(() => locationAndDescendantIds(this._locationId, this.nodes()));

  readonly parentOptions = computed(() =>
    this.nodes().filter(
      (node) => !this.restrictedIds().has(node.id) && !node.isDeck && node.locationType !== 'deck',
    ),
  );

  readonly destinationOptions = computed(() =>
    this.nodes().filter((node) => node.id !== this._locationId),
  );

  /** Contents cannot be moved into the Location's own subtree. */
  readonly subtreeDestinationOptions = computed(() =>
    this.nodes().filter((node) => !this.restrictedIds().has(node.id)),
  );

  readonly editForm = this._formBuilder.group({
    name: ['', Validators.required],
    locationType: [''],
    parentId: [''],
  });

  readonly moveForm = this._formBuilder.group({
    mode: ['contents' as MoveContentsMode],
    destinationId: ['', Validators.required],
  });

  readonly bulkForm = this._formBuilder.group({
    destinationId: ['', Validators.required],
  });

  readonly deleteForm = this._formBuilder.group({
    destinationId: ['', Validators.required],
  });

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.notFound.set(false);
    this.errorMessage.set(null);

    try {
      const [detail, nodes] = await Promise.all([
        this._locations.getLocation(this._locationId),
        this._locations.listLocations(),
      ]);

      if (detail === null) {
        this.notFound.set(true);
        return;
      }

      this.detail.set(detail);
      this.nodes.set(nodes);
      this.selectedCopyIds.set(new Set());
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'The Location failed to load.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  typeLabel(node: LocationNode | LocationDetail['location']): string {
    if (node.isDeck) return 'deck';
    return node.locationType ?? 'unclassified';
  }

  indentStyle(depth: number): Record<string, string> {
    return { '--location-depth': String(depth) };
  }

  /** Marks depths past the narrow-screen indent cap so deep rows stay distinguishable. */
  depthOverflow(depth: number): string {
    return depth > this.depthCap ? '↳'.repeat(depth - this.depthCap) : '';
  }

  printingLabel(copy: LocationContent): string {
    if (copy.setCode === null || copy.collectorNumber === null) return 'No specific Printing';
    return `${copy.setCode.toUpperCase()} · #${copy.collectorNumber}`;
  }

  copyAttributes(copy: LocationContent): string {
    if (copy.isProxy) return 'Proxy';
    return `${copy.finish ?? '—'} · ${copy.condition ?? '—'}`;
  }

  isSelected(copyId: string): boolean {
    return this.selectedCopyIds().has(copyId);
  }

  toggleCopy(copyId: string): void {
    const next = new Set(this.selectedCopyIds());
    if (next.has(copyId)) {
      next.delete(copyId);
    } else {
      next.add(copyId);
    }
    this.selectedCopyIds.set(next);
  }

  toggleAll(): void {
    if (this.allSelected()) {
      this.selectedCopyIds.set(new Set());
      return;
    }

    this.selectedCopyIds.set(new Set((this.detail()?.contents ?? []).map((copy) => copy.id)));
  }

  openLabels(): void {
    if (this.location() === null) return;
    this._labelDialog().open();
  }

  openEdit(): void {
    const location = this.location();
    if (location === null) return;

    this.editForm.reset({
      name: location.name,
      locationType: location.locationType ?? '',
      parentId: location.parentId ?? '',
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
      await this._locations.updateLocation(this._locationId, {
        name: value.name,
        parentId: value.parentId === '' ? null : value.parentId,
        locationType: value.locationType === '' ? null : (value.locationType as LocationType),
      });

      toast.success('Location updated.');
      this._editDialog().close();
      await this.load();
    } catch (error) {
      this.editError.set(error instanceof Error ? error.message : 'The Location was not updated.');
    } finally {
      this.editSubmitting.set(false);
    }
  }

  openMove(): void {
    this.moveForm.reset({ mode: 'contents', destinationId: '' });
    this.moveError.set(null);
    this._moveDialog().open();
  }

  async moveContents(): Promise<void> {
    if (this.moveSubmitting()) return;
    if (this.moveForm.invalid) {
      this.moveForm.markAllAsTouched();
      return;
    }

    const value = this.moveForm.getRawValue();
    this.moveSubmitting.set(true);
    this.moveError.set(null);

    try {
      const result = await this._locations.moveContents(
        this._locationId,
        value.destinationId,
        value.mode,
      );

      const moved = result.movedCopies;
      toast.success(
        `${moved} ${moved === 1 ? 'Card Copy' : 'Card Copies'} moved${
          result.movedChildLocations
            ? ` with ${result.movedChildLocations} child ${
                result.movedChildLocations === 1 ? 'Location' : 'Locations'
              }`
            : ''
        }.`,
      );
      this._moveDialog().close();
      await this.load();
    } catch (error) {
      this.moveError.set(error instanceof Error ? error.message : 'The contents were not moved.');
    } finally {
      this.moveSubmitting.set(false);
    }
  }

  openBulkMove(): void {
    if (this.selectedCount() === 0) return;
    this.bulkForm.reset({ destinationId: '' });
    this.bulkError.set(null);
    this._bulkDialog().open();
  }

  async bulkMove(): Promise<void> {
    if (this.bulkSubmitting()) return;
    if (this.bulkForm.invalid) {
      this.bulkForm.markAllAsTouched();
      return;
    }

    const value = this.bulkForm.getRawValue();
    this.bulkSubmitting.set(true);
    this.bulkError.set(null);

    try {
      const moved = await this._locations.bulkMoveCopies(
        [...this.selectedCopyIds()],
        value.destinationId,
      );
      toast.success(`${moved} ${moved === 1 ? 'Card Copy' : 'Card Copies'} moved.`);
      this._bulkDialog().close();
      await this.load();
    } catch (error) {
      this.bulkError.set(
        error instanceof Error ? error.message : 'The Card Copies were not moved.',
      );
    } finally {
      this.bulkSubmitting.set(false);
    }
  }

  openDelete(): void {
    this.deleteForm.reset({ destinationId: '' });
    this.deleteError.set(null);
    this._deleteDialog().open();
  }

  async deleteLocation(): Promise<void> {
    if (this.deleteSubmitting()) return;

    if (this.hasContents() && this.deleteForm.invalid) {
      this.deleteForm.markAllAsTouched();
      return;
    }

    const value = this.deleteForm.getRawValue();

    this.deleteSubmitting.set(true);
    this.deleteError.set(null);

    try {
      await this._locations.deleteLocation(
        this._locationId,
        this.hasContents() ? value.destinationId : null,
      );
      toast.success('Location deleted.');
      this._deleteDialog().close();
      await this._router.navigate(['/locations']);
    } catch (error) {
      this.deleteError.set(
        error instanceof Error ? error.message : 'The Location was not deleted.',
      );
    } finally {
      this.deleteSubmitting.set(false);
    }
  }
}
