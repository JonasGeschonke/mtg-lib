import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ImportService } from '../../core/imports/import.service';
import {
  type ImportBatch,
  type ImportReview,
  type ImportReviewRow,
  type ImportRowDraft,
  type ImportSummary,
  type ParsedImport,
  emptyQuery,
} from '../../core/imports/import-types';
import { type LocationNode, LocationService } from '../../core/locations/location.service';
import { ImportPage } from './import';

function makeLocation(overrides: Partial<LocationNode> = {}): LocationNode {
  return {
    id: 'location-1',
    name: 'Binder A',
    parentId: null,
    locationType: 'binder',
    isDeck: false,
    directCopies: 0,
    activeDirectCopies: 0,
    subtreeCopies: 0,
    activeSubtreeCopies: 0,
    childCount: 0,
    descendantLocationCount: 0,
    ...overrides,
  };
}

function makeBatch(overrides: Partial<ImportBatch> = {}): ImportBatch {
  return {
    id: 'batch-1',
    source: 'manabox',
    fileName: 'collection.csv',
    fileFingerprint: 'fingerprint',
    status: 'applied',
    rowCount: 1,
    importedCount: 1,
    skippedCount: 0,
    destination: {},
    summary: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    appliedAt: '2026-12-01T10:05:00.000Z',
    ...overrides,
  };
}

function makeRow(overrides: Partial<ImportReviewRow> = {}): ImportReviewRow {
  return {
    rowNumber: 1,
    status: 'pending',
    query: { ...emptyQuery(), name: 'Sol Ring' },
    resolution: null,
    cardCopyId: null,
    error: null,
    ...overrides,
  };
}

function makeReview(overrides: Partial<ImportReview> = {}): ImportReview {
  const rows = overrides.rows ?? [makeRow()];
  return {
    batch: overrides.batch ?? makeBatch(),
    rows,
    counts: {
      rowCount: rows.length,
      resolved: rows.filter((row) => row.status === 'pending').length,
      imported: rows.filter((row) => row.status === 'imported').length,
      skipped: rows.filter((row) => row.status === 'skipped').length,
      unresolved: rows.filter((row) => row.status === 'unresolved').length,
      errors: rows.filter((row) => row.status === 'error').length,
    },
  };
}

function makeDraft(overrides: Partial<ImportRowDraft> = {}): ImportRowDraft {
  return {
    rowNumber: 1,
    raw: {},
    query: { ...emptyQuery(), name: 'Sol Ring' },
    warnings: [],
    ...overrides,
  };
}

function makeParsed(overrides: Partial<ParsedImport> = {}): ParsedImport {
  return {
    source: 'manabox',
    format: 'manabox',
    headers: [],
    mapping: {},
    editableMapping: false,
    rows: [makeDraft()],
    warnings: [],
    ...overrides,
  };
}

function makeSummary(overrides: Partial<ImportSummary> = {}): ImportSummary {
  return {
    batch: makeBatch(),
    importedThisRun: 2,
    alreadyImported: 0,
    skippedThisRun: 1,
    unresolved: 0,
    errors: 0,
    locationsCreated: 0,
    unresolvedRows: [],
    errorRows: [],
    ...overrides,
  };
}

interface RenderOptions {
  readonly locations?: readonly LocationNode[];
  readonly listLocations?: ReturnType<typeof vi.fn>;
}

function makeHarness(options: RenderOptions = {}) {
  const imports = {
    stageBatch: vi.fn(),
    resolveBatch: vi.fn(),
    remapRow: vi.fn(),
    applyBatch: vi.fn(),
    listBatches: vi.fn().mockResolvedValue([]),
  };
  const locations = {
    listLocations:
      options.listLocations ??
      vi.fn().mockResolvedValue((options.locations ?? []) as LocationNode[]),
    createLocation: vi.fn(),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: ImportService, useValue: imports },
      { provide: LocationService, useValue: locations },
    ],
  });

  return { imports, locations };
}

async function render(options: RenderOptions = {}) {
  const harness = makeHarness(options);
  const fixture = TestBed.createComponent(ImportPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();

  return {
    fixture,
    component: fixture.componentInstance,
    ...harness,
  };
}

function query<T extends Element = HTMLElement>(
  root: Element | { nativeElement: HTMLElement },
  selector: string,
): T {
  const host = root instanceof Element ? root : root.nativeElement;
  const element = host.querySelector(selector);
  if (element === null) throw new Error(`Missing element: ${selector}`);
  return element as T;
}

function queryAll<T extends Element = HTMLElement>(
  root: Element | { nativeElement: HTMLElement },
  selector: string,
): T[] {
  const host = root instanceof Element ? root : root.nativeElement;
  return [...host.querySelectorAll(selector)] as T[];
}

function buttonByText(
  root: Element | { nativeElement: HTMLElement },
  label: string,
): HTMLButtonElement | undefined {
  return queryAll<HTMLButtonElement>(root, 'button').find((button) =>
    (button.textContent ?? '').trim().includes(label),
  );
}

function text(fixture: { nativeElement: HTMLElement }): string {
  return (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ');
}

describe('ImportPage', () => {
  it('gives every unresolved-row input an accessible name', async () => {
    const { fixture, component } = await render();
    component.step.set('review');
    component.review.set(
      makeReview({
        rows: [
          makeRow({
            rowNumber: 4,
            status: 'unresolved',
            query: { ...emptyQuery(), name: 'Mystery Card', setCode: 'abc', collectorNumber: '7' },
          }),
        ],
      }),
    );
    fixture.detectChanges();

    const inputs = queryAll<HTMLInputElement>(fixture, 'table input');
    expect(inputs.map((input) => input.getAttribute('aria-label'))).toEqual([
      'Name for row 4',
      'Set code for row 4',
      'Collector number for row 4',
    ]);
  });

  it('shows an indeterminate progress bar while applying', async () => {
    const { fixture, component } = await render();
    component.step.set('applying');
    component.applying.set(true);
    fixture.detectChanges();

    const bar = query(fixture, '[role="progressbar"]');
    expect(bar.hasAttribute('aria-valuenow')).toBe(false);
    expect(bar.getAttribute('aria-label')).toBe('Import progress');
    expect(query(bar, 'div').className).toContain('w-full');
    expect(query(bar, 'div').className).not.toContain('w-1/3');
  });

  it('marks the current step and always shows where you are', async () => {
    const { fixture, component } = await render();

    expect(query(fixture, '[aria-current="step"]').textContent).toContain('Choose file');

    component.step.set('review');
    fixture.detectChanges();

    const current = query(fixture, '[aria-current="step"]');
    expect(current.textContent).toContain('Review');
    expect(queryAll(fixture, '[aria-current="step"]')).toHaveLength(1);
  });

  it('returns to file choice without discarding the parsed file, mapping, drafts, or summary', async () => {
    const { fixture, component } = await render({ locations: [makeLocation()] });

    const parsed = makeParsed({
      warnings: ['One warning'],
      headers: ['Card Name'],
      editableMapping: true,
    });
    const summary = makeSummary();
    const drafts = { 4: { name: 'Mystery Card', setCode: 'abc', collectorNumber: '7' } };

    component.step.set('review');
    component.batchId.set('batch-1');
    component.review.set(makeReview());
    component.parsed.set(parsed);
    component.mapping.set({ name: 'Card Name' });
    component.remapDrafts.set(drafts);
    component.summary.set(summary);
    fixture.detectChanges();

    buttonByText(fixture, 'Back')?.click();
    fixture.detectChanges();

    expect(component.step()).toBe('choose');
    expect(component.parsed()).toBe(parsed);
    expect(component.mapping()).toEqual({ name: 'Card Name' });
    expect(component.remapDrafts()).toEqual(drafts);
    expect(component.summary()).toBe(summary);
    expect(text(fixture)).toContain('Map headers');

    buttonByText(fixture, 'Review import')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.step()).toBe('review');
    expect(component.remapDrafts()).toEqual(drafts);
  });

  it('opens the stored summary instead of re-running an applied import', async () => {
    const { fixture, component, imports } = await render();
    const batch = makeBatch({
      summary: {
        importedThisRun: 2,
        alreadyImported: 0,
        skippedThisRun: 1,
        unresolved: 0,
        errors: 0,
        locationsCreated: 1,
      },
    });

    component.step.set('review');
    component.review.set(makeReview({ batch, rows: [makeRow({ status: 'imported' })] }));
    fixture.detectChanges();

    buttonByText(fixture, 'View import summary')?.click();
    fixture.detectChanges();

    expect(imports.applyBatch).not.toHaveBeenCalled();
    expect(component.step()).toBe('done');
    expect(text(fixture)).toContain('2 Card Copies created');
    expect(text(fixture)).toContain('1 Locations were created.');
  });

  it('explains why the disabled Review import button is unavailable', async () => {
    const { fixture } = await render();

    const button = buttonByText(fixture, 'Review import');
    expect(button?.disabled).toBe(true);
    expect(button?.getAttribute('aria-describedby')).toBe('review-import-hint');
    expect(query(fixture, '#review-import-hint').textContent).toContain(
      'Choose a file or paste a list',
    );
  });

  it('uses a non-destructive badge for parse warnings', async () => {
    const { fixture, component } = await render();
    component.parsed.set(makeParsed({ warnings: ['Unrecognised Finish "shiny".'] }));
    fixture.detectChanges();

    const badge = queryAll(fixture, '[data-slot="badge"]').find((element) =>
      (element.textContent ?? '').includes('warnings'),
    );
    expect(badge?.getAttribute('data-variant')).toBe('outline');
    expect(badge?.className).not.toContain('text-destructive');
  });

  it('removes Start over while an import is applying', async () => {
    const { fixture, component } = await render();
    component.step.set('applying');
    component.applying.set(true);
    fixture.detectChanges();

    expect(buttonByText(fixture, 'Start over')).toBeUndefined();

    component.startOver();
    expect(component.step()).toBe('applying');
  });

  it('announces a failed locations load and retries it', async () => {
    const listLocations = vi
      .fn()
      .mockRejectedValueOnce(new Error('The server is unavailable.'))
      .mockResolvedValueOnce([makeLocation({ id: 'location-1' })]);

    const { fixture, component } = await render({ listLocations });

    expect(query(fixture, '[role="alert"]').textContent).toContain('Locations could not be loaded');
    expect(text(fixture)).toContain('The server is unavailable.');

    buttonByText(fixture, 'Retry')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(listLocations).toHaveBeenCalledTimes(2);
    expect(component.locations()).toHaveLength(1);
    expect(text(fixture)).not.toContain('Locations could not be loaded');
    expect(query(fixture, '#import-destination option[value="location-1"]')).toBeTruthy();
  });

  it('scopes table headers and sizes row actions for coarse pointers', async () => {
    const { fixture, component } = await render();
    component.step.set('review');
    component.review.set(
      makeReview({
        rows: [
          makeRow(),
          makeRow({
            rowNumber: 2,
            status: 'unresolved',
            query: { ...emptyQuery(), name: 'Mystery' },
          }),
        ],
      }),
    );
    fixture.detectChanges();

    for (const header of queryAll(fixture, 'th')) {
      expect(header.getAttribute('scope')).toBe('col');
    }

    expect(buttonByText(fixture, 'Resolve')?.className).toContain('pointer-coarse:min-h-11');
  });

  it('shows the full Location path in the target options', async () => {
    const { fixture } = await render({
      locations: [
        makeLocation({ id: 'case-a', name: 'Case A', parentId: null, locationType: 'case' }),
        makeLocation({ id: 'binder-b', name: 'Binder B', parentId: 'case-a' }),
      ],
    });

    expect(query(fixture, '#import-destination option[value="binder-b"]').textContent?.trim()).toBe(
      'Case A / Binder B',
    );
  });
});
