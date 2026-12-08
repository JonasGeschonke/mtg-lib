import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAlertTriangle,
  lucideArrowLeft,
  lucideCheck,
  lucideFileText,
  lucidePlus,
  lucideRefreshCw,
  lucideUpload,
} from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import {
  LOCATION_TYPES,
  LocationNode,
  LocationService,
  LocationType,
} from '../../core/locations/location.service';
import { importFormatLabel, parseImport } from '../../core/imports/import-parser';
import { ImportService } from '../../core/imports/import.service';
import {
  HeaderMapping,
  IMPORT_FIELDS,
  IMPORT_FIELD_LABELS,
  ImportBatch,
  ImportField,
  ImportProblemRow,
  ImportReview,
  ImportReviewCounts,
  ImportReviewRow,
  ImportSummary,
  ImportRowQuery,
  ParsedImport,
} from '../../core/imports/import-types';
import { sha256Hex } from '../../core/imports/sha256';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { InlineError } from '../../shared/ui/inline-error/inline-error';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { LocationPathPipe } from '../../shared/ui/location-path/location-path.pipe';
import { AppSelect } from '../../shared/ui/select/app-select';

type Step = 'choose' | 'review' | 'applying' | 'done';

interface RemapDraft {
  readonly name: string;
  readonly setCode: string;
  readonly collectorNumber: string;
}

const VISIBLE_ROWS = 150;

interface WizardStep {
  readonly id: Step;
  readonly label: string;
}

const WIZARD_STEPS: readonly WizardStep[] = [
  { id: 'choose', label: 'Choose file' },
  { id: 'review', label: 'Review' },
  { id: 'applying', label: 'Import' },
  { id: 'done', label: 'Summary' },
];

@Component({
  selector: 'app-import',
  imports: [
    RouterLink,
    NgIcon,
    HlmBadgeImports,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSpinnerImports,
    HlmTextareaImports,
    ErrorState,
    InlineError,
    PageHeader,
    LocationPathPipe,
    AppSelect,
  ],
  providers: [
    provideIcons({
      lucideAlertTriangle,
      lucideArrowLeft,
      lucideCheck,
      lucideFileText,
      lucidePlus,
      lucideRefreshCw,
      lucideUpload,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import.html',
})
export class ImportPage {
  private readonly _imports = inject(ImportService);
  private readonly _locations = inject(LocationService);

  readonly step = signal<Step>('choose');
  readonly fileName = signal<string | null>(null);
  readonly fileText = signal('');
  readonly pastedText = signal('');
  readonly parsed = signal<ParsedImport | null>(null);
  readonly mapping = signal<HeaderMapping>({});
  readonly parseError = signal<string | null>(null);
  readonly staging = signal(false);
  readonly applying = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly locations = signal<LocationNode[]>([]);
  readonly locationsError = signal<string | null>(null);
  readonly destinationId = signal('');
  readonly parentId = signal('');
  readonly recreateBinders = signal(true);
  readonly skipExistingMatches = signal(true);
  readonly creatingLocation = signal(false);
  readonly newLocationName = signal('');
  readonly newLocationType = signal<LocationType>('binder');

  readonly review = signal<ImportReview | null>(null);
  readonly summary = signal<ImportSummary | null>(null);
  readonly batches = signal<ImportBatch[]>([]);
  readonly batchId = signal<string | null>(null);
  readonly showAllRows = signal(false);
  readonly remapDrafts = signal<Record<number, RemapDraft>>({});
  readonly remappingRow = signal<number | null>(null);
  readonly remapError = signal<string | null>(null);

  readonly fields = IMPORT_FIELDS;
  readonly fieldLabels = IMPORT_FIELD_LABELS;
  readonly locationTypes = LOCATION_TYPES;
  readonly visibleLimit = VISIBLE_ROWS;
  readonly formatLabel = importFormatLabel;
  readonly steps = WIZARD_STEPS;
  readonly currentStepIndex = computed(() =>
    this.steps.findIndex((item) => item.id === this.step()),
  );

  readonly destinationOptions = computed(() => this.locations());
  readonly parentOptions = computed(() =>
    this.locations().filter((node) => !node.isDeck && node.locationType !== 'deck'),
  );
  readonly rowCount = computed(() => this.parsed()?.rows.length ?? 0);
  readonly warningCount = computed(
    () =>
      (this.parsed()?.warnings.length ?? 0) +
      (this.parsed()?.rows.reduce((total, row) => total + row.warnings.length, 0) ?? 0),
  );
  readonly resolvedRows = computed(
    () => this.review()?.rows.filter((row) => row.status === 'pending') ?? [],
  );
  readonly unresolvedRows = computed(
    () => this.review()?.rows.filter((row) => row.status === 'unresolved') ?? [],
  );
  readonly errorRows = computed(
    () => this.review()?.rows.filter((row) => row.status === 'error') ?? [],
  );
  readonly existingMatchRows = computed(
    () =>
      this.review()?.rows.filter((row) => (row.resolution?.existingCopies ?? 0) > 0).length ?? 0,
  );
  readonly visibleResolvedRows = computed(() => {
    const rows = this.resolvedRows();
    return this.showAllRows() ? rows : rows.slice(0, VISIBLE_ROWS);
  });
  readonly reviewCounts = computed(() => this.review()?.counts ?? null);
  readonly hasStoredSummary = computed(() => (this.review()?.batch.summary ?? null) !== null);
  readonly canSubmitReview = computed(
    () => !this.applying() && (this.resolvedRows().length > 0 || this.hasStoredSummary()),
  );
  readonly canReview = computed(
    () =>
      this.parsed() !== null &&
      this.rowCount() > 0 &&
      this.destinationId() !== '' &&
      !this.staging(),
  );
  /** Why the Review import button is unavailable, so the disabled button can explain itself. */
  readonly reviewBlockedReason = computed(() => {
    if (this.staging()) return null;
    if (this.parsed() === null) return 'Choose a file or paste a list to enable review.';
    if (this.rowCount() === 0) return 'No Card rows were found, so there is nothing to review.';
    if (this.destinationId() === '') return 'Choose a Location to import into.';
    return null;
  });

  constructor() {
    void this.loadLocations();
    void this.loadBatches();
  }

  async loadLocations(): Promise<void> {
    this.locationsError.set(null);
    try {
      const locations = await this._locations.listLocations();
      this.locations.set(locations);

      if (this.destinationId() === '' && locations.length > 0) {
        this.destinationId.set(locations[0].id);
      }
      if (this.parentId() === '') {
        this.parentId.set(this.destinationId());
      }
    } catch (error) {
      this.locationsError.set(error instanceof Error ? error.message : 'Locations failed to load.');
    }
  }

  async loadBatches(): Promise<void> {
    try {
      this.batches.set(await this._imports.listBatches());
    } catch {
      // History is a convenience; it never blocks an import.
      this.batches.set([]);
    }
  }

  async onFileChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file === undefined) return;

    try {
      const text = await file.text();
      this.fileName.set(file.name);
      this.fileText.set(text);
      this.readParsed(text, file.name);
    } catch (error) {
      this.parseError.set(error instanceof Error ? error.message : 'The file could not be read.');
    } finally {
      input.value = '';
    }
  }

  onPastedInput(event: Event): void {
    this.pastedText.set((event.target as HTMLTextAreaElement).value);
  }

  readPasted(): void {
    const text = this.pastedText();
    this.fileName.set(null);
    this.fileText.set(text);
    this.readParsed(text, null);
  }

  onMappingChange(field: ImportField, event: Event): void {
    const header = (event.target as HTMLSelectElement).value;
    const next: HeaderMapping = { ...this.mapping() };

    if (header === '') {
      delete next[field];
    } else {
      next[field] = header;
    }

    this.mapping.set(next);
    this.readParsed(this.fileText(), this.fileName(), next);
  }

  mappingValue(field: ImportField): string {
    return this.mapping()[field] ?? '';
  }

  onDestinationChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.destinationId.set(value);
    if (this.parentId() === '') this.parentId.set(value);
  }

  onParentChange(event: Event): void {
    this.parentId.set((event.target as HTMLSelectElement).value);
  }

  onRecreateChange(event: Event): void {
    this.recreateBinders.set((event.target as HTMLInputElement).checked);
  }

  onSkipMatchesChange(event: Event): void {
    this.skipExistingMatches.set((event.target as HTMLInputElement).checked);
  }

  onNewLocationName(event: Event): void {
    this.newLocationName.set((event.target as HTMLInputElement).value);
  }

  onNewLocationType(event: Event): void {
    this.newLocationType.set((event.target as HTMLSelectElement).value as LocationType);
  }

  async createLocation(): Promise<void> {
    const name = this.newLocationName().trim();
    if (name === '' || this.creatingLocation()) return;

    this.creatingLocation.set(true);
    this.errorMessage.set(null);

    try {
      const created = await this._locations.createLocation({
        name,
        parentId: null,
        locationType: this.newLocationType(),
      });
      this.newLocationName.set('');
      await this.loadLocations();
      this.destinationId.set(created.id);
      this.parentId.set(created.id);
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'The Location could not be created.',
      );
    } finally {
      this.creatingLocation.set(false);
    }
  }

  async reviewImport(): Promise<void> {
    const parsed = this.parsed();
    if (parsed === null || !this.canReview()) return;

    // Stepping back to file choice keeps the review, so return to it without re-staging.
    if (this.review() !== null && this.batchId() !== null) {
      this.step.set('review');
      return;
    }

    this.staging.set(true);
    this.errorMessage.set(null);

    try {
      const fingerprint = sha256Hex(this.fileText());
      const staged = await this._imports.stageBatch({
        source: parsed.source,
        fileName: this.fileName(),
        fileFingerprint: fingerprint,
        rows: parsed.rows,
      });

      this.batchId.set(staged.batch.id);
      this.initDestinationFromBatch(staged.batch);

      const review = await this._imports.resolveBatch(staged.batch.id);
      this.applyReview(review);
      this.step.set('review');
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'The Import Batch could not be prepared.',
      );
    } finally {
      this.staging.set(false);
    }
  }

  async resumeBatch(batch: ImportBatch): Promise<void> {
    this.errorMessage.set(null);
    this.staging.set(true);

    try {
      this.batchId.set(batch.id);
      this.initDestinationFromBatch(batch);
      const review = await this._imports.resolveBatch(batch.id);
      this.applyReview(review);
      this.step.set('review');
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'The Import Batch could not be opened.',
      );
    } finally {
      this.staging.set(false);
    }
  }

  async applyImport(): Promise<void> {
    const batchId = this.batchId();
    if (batchId === null || this.destinationId() === '' || this.applying()) return;

    this.step.set('applying');
    this.applying.set(true);
    this.errorMessage.set(null);

    try {
      const summary = await this._imports.applyBatch(batchId, {
        fallbackLocationId: this.destinationId(),
        parentLocationId: this.parentId() === '' ? this.destinationId() : this.parentId(),
        recreateBinders: this.recreateBinders(),
        skipExistingMatches: this.skipExistingMatches(),
      });

      this.summary.set(summary);
      this.step.set('done');

      try {
        const review = await this._imports.resolveBatch(batchId);
        this.applyReview(review);
      } catch {
        // The applied summary is authoritative even if the refresh fails.
      }

      await this.loadBatches();
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'The Import Batch could not be applied.',
      );
      this.step.set('review');
    } finally {
      this.applying.set(false);
    }
  }

  /** The review screen's primary button imports pending rows, or reopens a stored summary. */
  primaryAction(): void {
    if (this.resolvedRows().length > 0) {
      void this.applyImport();
    } else {
      this.viewSummary();
    }
  }

  viewSummary(): void {
    const review = this.review();
    const batch = review?.batch;
    if (review === null || batch === undefined || batch.summary === null) return;

    const stored = batch.summary;
    this.summary.set({
      batch,
      importedThisRun: stored.importedThisRun ?? 0,
      alreadyImported: stored.alreadyImported ?? 0,
      skippedThisRun: stored.skippedThisRun ?? 0,
      unresolved: stored.unresolved ?? 0,
      errors: stored.errors ?? 0,
      locationsCreated: stored.locationsCreated ?? 0,
      unresolvedRows: review.rows.filter((row) => row.status === 'unresolved').map(problemRow),
      errorRows: review.rows.filter((row) => row.status === 'error').map(problemRow),
    });
    this.step.set('done');
  }

  remapDraft(rowNumber: number): RemapDraft {
    return (
      this.remapDrafts()[rowNumber] ?? {
        name: '',
        setCode: '',
        collectorNumber: '',
      }
    );
  }

  updateRemap(rowNumber: number, field: keyof RemapDraft, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.remapDrafts.update((drafts) => ({
      ...drafts,
      [rowNumber]: { ...this.remapDraft(rowNumber), [field]: value },
    }));
  }

  async remap(row: ImportReviewRow): Promise<void> {
    const batchId = this.batchId();
    if (batchId === null || this.remappingRow() !== null) return;

    const draft = this.remapDraft(row.rowNumber);
    const query: ImportRowQuery = {
      ...row.query,
      name: draft.name.trim() === '' ? row.query.name : draft.name.trim(),
      setCode: draft.setCode.trim() === '' ? null : draft.setCode.trim().toLowerCase(),
      collectorNumber: draft.collectorNumber.trim() === '' ? null : draft.collectorNumber.trim(),
    };

    this.remappingRow.set(row.rowNumber);
    this.remapError.set(null);

    try {
      const updated = await this._imports.remapRow(batchId, row.rowNumber, query);
      this.review.update((review) =>
        review === null ? review : replaceReviewRow(review, updated),
      );
    } catch (error) {
      this.remapError.set(
        error instanceof Error ? error.message : 'The row could not be remapped.',
      );
    } finally {
      this.remappingRow.set(null);
    }
  }

  /** Step back to file choice without discarding the parsed file, mapping, or review. */
  backToChoose(): void {
    if (this.step() === 'choose' || this.applying()) return;
    this.step.set('choose');
  }

  startOver(): void {
    // Never reset while an apply request is in flight; it still reports into this state.
    if (this.applying()) return;

    this.step.set('choose');
    this.fileName.set(null);
    this.fileText.set('');
    this.pastedText.set('');
    this.parsed.set(null);
    this.mapping.set({});
    this.parseError.set(null);
    this.errorMessage.set(null);
    this.review.set(null);
    this.summary.set(null);
    this.batchId.set(null);
    this.remapDrafts.set({});
    this.remapError.set(null);
    void this.loadBatches();
  }

  rowName(row: ImportReviewRow): string {
    return row.resolution?.cardName ?? row.query.name ?? '—';
  }

  rowPrinting(row: ImportReviewRow): string {
    const resolution = row.resolution;
    if (resolution?.setCode == null && resolution?.collectorNumber == null) {
      return row.query.setName ?? row.query.setCode ?? '—';
    }
    return `${(resolution?.setCode ?? '').toUpperCase()} · ${resolution?.collectorNumber ?? '—'}`;
  }

  rowAttributes(row: ImportReviewRow): string {
    if (row.query.proxy) return 'Proxy';
    const finish = row.query.finish ?? 'nonfoil';
    const condition = row.query.condition ?? 'NM';
    const language = row.query.language ?? row.resolution?.language ?? '—';
    return `${finish} · ${condition} · ${language}`;
  }

  rowStatusLabel(row: ImportReviewRow): string {
    switch (row.status) {
      case 'pending':
        return 'Ready';
      case 'imported':
        return 'Imported';
      case 'skipped':
        return 'Skipped';
      case 'unresolved':
        return 'Unresolved';
      case 'error':
        return 'Error';
    }
  }

  rowBadgeVariant(row: ImportReviewRow): 'secondary' | 'outline' | 'destructive' {
    if (row.status === 'error') return 'destructive';
    if (row.status === 'imported') return 'secondary';
    return 'outline';
  }

  batchStatusLabel(status: ImportBatch['status']): string {
    switch (status) {
      case 'pending':
        return 'Draft';
      case 'reviewing':
        return 'Reviewing';
      case 'applied':
        return 'Applied';
      case 'failed':
        return 'Failed';
    }
  }

  reviewCount(counts: ImportReviewCounts | null, key: keyof ImportReviewCounts): number {
    return counts?.[key] ?? 0;
  }

  openBatch(batch: ImportBatch): void {
    void this.resumeBatch(batch);
  }

  reviewProblems(): void {
    this.step.set('review');
  }

  private readParsed(text: string, name: string | null, mapping?: HeaderMapping): void {
    this.parseError.set(null);
    this.review.set(null);
    this.summary.set(null);
    this.batchId.set(null);

    if (text.trim() === '') {
      this.parsed.set(null);
      this.parseError.set('Choose a file or paste a list to import.');
      return;
    }

    try {
      const parsed = parseImport(text, name, mapping);
      this.parsed.set(parsed);
      this.mapping.set(parsed.mapping);

      if (parsed.rows.length === 0) {
        this.parseError.set('No Card rows were found in this file.');
      }
    } catch (error) {
      this.parsed.set(null);
      this.parseError.set(
        error instanceof Error ? error.message : 'This file could not be parsed.',
      );
    }
  }

  private initDestinationFromBatch(batch: ImportBatch): void {
    const fallback = batch.destination['fallbackLocationId'];
    const parent = batch.destination['parentLocationId'];
    const recreate = batch.destination['recreateBinders'];

    if (typeof fallback === 'string' && fallback !== '') {
      this.destinationId.set(fallback);
    }
    if (typeof parent === 'string' && parent !== '') {
      this.parentId.set(parent);
    }
    if (typeof recreate === 'boolean') {
      this.recreateBinders.set(recreate);
    }
  }

  private applyReview(review: ImportReview): void {
    this.review.set(review);

    const drafts: Record<number, RemapDraft> = {};
    for (const row of review.rows) {
      if (row.status !== 'unresolved') continue;
      drafts[row.rowNumber] = {
        name: row.query.name ?? '',
        setCode: row.query.setCode ?? '',
        collectorNumber: row.query.collectorNumber ?? '',
      };
    }
    this.remapDrafts.set(drafts);
  }
}

function problemRow(row: ImportReviewRow): ImportProblemRow {
  return {
    rowNumber: row.rowNumber,
    name: row.query.name,
    setCode: row.query.setCode,
    collectorNumber: row.query.collectorNumber,
    reason: row.error,
  };
}

function replaceReviewRow(review: ImportReview, updated: ImportReviewRow): ImportReview {
  const rows = review.rows.map((row) => (row.rowNumber === updated.rowNumber ? updated : row));

  return {
    ...review,
    rows,
    counts: recount(rows),
  };
}

function recount(rows: readonly ImportReviewRow[]): ImportReviewCounts {
  return {
    rowCount: rows.length,
    resolved: rows.filter((row) => row.status === 'pending').length,
    imported: rows.filter((row) => row.status === 'imported').length,
    skipped: rows.filter((row) => row.status === 'skipped').length,
    unresolved: rows.filter((row) => row.status === 'unresolved').length,
    errors: rows.filter((row) => row.status === 'error').length,
  };
}
