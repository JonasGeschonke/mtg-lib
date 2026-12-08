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
import { lucideFolderTree, lucidePlus, lucideQrCode } from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import {
  LOCATION_TYPES,
  LocationNode,
  LocationService,
  LocationTreeRow,
  LocationType,
  flattenLocationTree,
} from '../../core/locations/location.service';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { FieldError } from '../../shared/ui/field-error/field-error';
import { InlineError } from '../../shared/ui/inline-error/inline-error';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { LocationPathPipe } from '../../shared/ui/location-path/location-path.pipe';
import { AppSelect } from '../../shared/ui/select/app-select';
import { LabelExportPanel } from '../../shared/labels/label-export';

@Component({
  selector: 'app-locations',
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
  providers: [provideIcons({ lucideFolderTree, lucidePlus, lucideQrCode })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './locations.html',
})
export class Locations {
  private readonly _locations = inject(LocationService);
  private readonly _formBuilder = inject(NonNullableFormBuilder);
  private readonly _createDialog = viewChild.required<HlmDialog>('createDialog');
  private readonly _labelDialog = viewChild.required<HlmDialog>('labelDialog');

  readonly nodes = signal<LocationNode[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly formError = signal<string | null>(null);

  readonly locationTypes = LOCATION_TYPES;
  /** Narrow screens stop indenting past this depth; the excess depth is shown as a marker. */
  readonly depthCap = 4;
  readonly treeRows = computed<LocationTreeRow[]>(() => flattenLocationTree(this.nodes()));
  readonly labelTargets = computed(() =>
    this.nodes().map((node) => ({ id: node.id, name: node.name })),
  );
  readonly totalCopies = computed(() =>
    this.nodes().reduce((total, node) => total + node.activeDirectCopies, 0),
  );
  readonly parentOptions = computed(() =>
    this.nodes().filter((node) => !node.isDeck && node.locationType !== 'deck'),
  );

  readonly form = this._formBuilder.group({
    name: ['', Validators.required],
    locationType: [''],
    parentId: [''],
  });

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    try {
      this.nodes.set(await this._locations.listLocations());
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'The Location tree failed to load.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(): void {
    this.form.reset({ name: '', locationType: '', parentId: '' });
    this.formError.set(null);
    this._createDialog().open();
  }

  openLabels(): void {
    if (this.nodes().length === 0) return;
    this._labelDialog().open();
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
      const location = await this._locations.createLocation({
        name: value.name,
        parentId: value.parentId === '' ? null : value.parentId,
        locationType: value.locationType === '' ? null : (value.locationType as LocationType),
      });

      toast.success(`${location.name} created.`);
      this._createDialog().close();
      await this.load();
    } catch (error) {
      this.formError.set(error instanceof Error ? error.message : 'The Location was not created.');
    } finally {
      this.submitting.set(false);
    }
  }

  typeLabel(node: LocationNode): string {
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
}
