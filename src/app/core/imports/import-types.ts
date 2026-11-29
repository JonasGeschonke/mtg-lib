import type { CardCondition, CardFinish } from '../catalog/catalog-search.service';

export type ImportSource = 'manabox' | 'csv' | 'text';
export type ImportFormat = 'manabox' | 'delimited' | 'text';
export type ImportBatchStatus = 'pending' | 'reviewing' | 'applied' | 'failed';
export type ImportRowStatus = 'pending' | 'imported' | 'skipped' | 'unresolved' | 'error';
export type ImportResolutionMethod = 'scryfall_id' | 'set_collector' | 'name_set' | 'name';

/** Canonical fields a CSV header can be mapped to. */
export type ImportField =
  | 'name'
  | 'setCode'
  | 'setName'
  | 'collectorNumber'
  | 'scryfallId'
  | 'finish'
  | 'condition'
  | 'language'
  | 'proxy'
  | 'quantity'
  | 'binderName'
  | 'binderType'
  | 'purchasePrice'
  | 'purchaseCurrency'
  | 'notes';

export const IMPORT_FIELDS: readonly ImportField[] = [
  'name',
  'setCode',
  'setName',
  'collectorNumber',
  'scryfallId',
  'finish',
  'condition',
  'language',
  'proxy',
  'quantity',
  'binderName',
  'binderType',
  'purchasePrice',
  'purchaseCurrency',
  'notes',
];

export const IMPORT_FIELD_LABELS: Readonly<Record<ImportField, string>> = {
  name: 'Card name',
  setCode: 'Set code',
  setName: 'Set name',
  collectorNumber: 'Collector number',
  scryfallId: 'Scryfall id',
  finish: 'Finish',
  condition: 'Condition',
  language: 'Language',
  proxy: 'Proxy',
  quantity: 'Quantity',
  binderName: 'Binder or folder',
  binderType: 'Binder type',
  purchasePrice: 'Purchase price',
  purchaseCurrency: 'Purchase currency',
  notes: 'Notes',
};

/** A source header mapped to one canonical field. Unmapped fields are `null`. */
export type HeaderMapping = Partial<Record<ImportField, string>>;

/** The normalised lookup and Card Copy data for one imported physical copy. */
export interface ImportRowQuery {
  readonly scryfallId: string | null;
  readonly name: string | null;
  readonly setCode: string | null;
  readonly setName: string | null;
  readonly collectorNumber: string | null;
  readonly language: string | null;
  readonly finish: CardFinish | null;
  readonly condition: CardCondition | null;
  readonly proxy: boolean;
  /** Folder/binder segments, outermost first. `null` when the row has no binder. */
  readonly binderPath: string[] | null;
  readonly binderType: string | null;
  readonly purchasePrice: number | null;
  readonly purchaseCurrency: string | null;
  readonly notes: string | null;
}

/** One staged physical copy. Quantity is expanded before staging. */
export interface ImportRowDraft {
  readonly rowNumber: number;
  readonly raw: Record<string, string>;
  readonly query: ImportRowQuery;
  readonly warnings: readonly string[];
}

export interface ParsedImport {
  readonly source: ImportSource;
  readonly format: ImportFormat;
  readonly headers: readonly string[];
  readonly mapping: HeaderMapping;
  /** True when the review screen should offer a header mapping editor. */
  readonly editableMapping: boolean;
  readonly rows: readonly ImportRowDraft[];
  readonly warnings: readonly string[];
}

export interface ImportResolution {
  readonly status: 'resolved' | 'unresolved';
  readonly method: ImportResolutionMethod | null;
  readonly reason?: string;
  readonly cardId?: string;
  readonly cardName?: string;
  readonly printingId?: string | null;
  readonly setCode?: string | null;
  readonly setName?: string | null;
  readonly collectorNumber?: string | null;
  readonly language?: string | null;
  readonly finishes?: readonly CardFinish[];
  readonly existingCopies?: number;
}

export interface ImportBatch {
  readonly id: string;
  readonly source: ImportSource;
  readonly fileName: string | null;
  readonly fileFingerprint: string;
  readonly status: ImportBatchStatus;
  readonly rowCount: number;
  readonly importedCount: number;
  readonly skippedCount: number;
  readonly destination: Record<string, unknown>;
  readonly summary: ImportSummaryData | null;
  readonly createdAt: string;
  readonly appliedAt: string | null;
}

export interface ImportSummaryData {
  readonly importedThisRun?: number;
  readonly alreadyImported?: number;
  readonly skippedThisRun?: number;
  readonly unresolved?: number;
  readonly errors?: number;
  readonly locationsCreated?: number;
}

export interface ImportReviewRow {
  readonly rowNumber: number;
  readonly status: ImportRowStatus;
  readonly query: ImportRowQuery;
  readonly resolution: ImportResolution | null;
  readonly cardCopyId: string | null;
  readonly error: string | null;
}

export interface ImportReviewCounts {
  readonly rowCount: number;
  readonly resolved: number;
  readonly imported: number;
  readonly skipped: number;
  readonly unresolved: number;
  readonly errors: number;
}

export interface ImportReview {
  readonly batch: ImportBatch;
  readonly rows: ImportReviewRow[];
  readonly counts: ImportReviewCounts;
}

export interface ImportStageResult {
  readonly batch: ImportBatch;
  readonly inserted: number;
  readonly alreadyApplied: boolean;
}

export interface ImportApplyOptions {
  readonly fallbackLocationId: string;
  readonly parentLocationId: string | null;
  readonly recreateBinders: boolean;
  /** Skip rows whose Card, Printing, Finish, and Condition match an existing copy. */
  readonly skipExistingMatches: boolean;
}

export interface ImportProblemRow {
  readonly rowNumber: number;
  readonly name: string | null;
  readonly setCode: string | null;
  readonly collectorNumber: string | null;
  readonly reason: string | null;
}

export interface ImportSummary {
  readonly batch: ImportBatch;
  readonly importedThisRun: number;
  readonly alreadyImported: number;
  readonly skippedThisRun: number;
  readonly unresolved: number;
  readonly errors: number;
  readonly locationsCreated: number;
  readonly unresolvedRows: ImportProblemRow[];
  readonly errorRows: ImportProblemRow[];
}

export function emptyQuery(): ImportRowQuery {
  return {
    scryfallId: null,
    name: null,
    setCode: null,
    setName: null,
    collectorNumber: null,
    language: null,
    finish: null,
    condition: null,
    proxy: false,
    binderPath: null,
    binderType: null,
    purchasePrice: null,
    purchaseCurrency: null,
    notes: null,
  };
}

export function isImportField(value: string): value is ImportField {
  return (IMPORT_FIELDS as readonly string[]).includes(value);
}
