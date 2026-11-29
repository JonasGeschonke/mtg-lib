import { guessMapping, normalizeHeader, parseDelimitedTable } from './delimited';
import type {
  HeaderMapping,
  ImportField,
  ImportRowDraft,
  ImportRowQuery,
  ImportSource,
  ParsedImport,
} from './import-types';
import { emptyQuery, IMPORT_FIELDS } from './import-types';
import {
  binderLocationType,
  normalizeCondition,
  normalizeCurrency,
  normalizeFinish,
  normalizeLanguage,
  parsePrice,
  parseProxy,
  parseQuantity,
  splitBinderPath,
} from './normalize';
import { parsePlaintext } from './plaintext';

const MANABOX_HEADERS = new Set(['manabox id', 'binder name', 'binder type', 'binder page']);

function mapped(
  record: Record<string, string>,
  mapping: HeaderMapping,
  field: ImportField,
): string {
  const header = mapping[field];
  if (header === undefined) return '';
  return (record[header] ?? '').trim();
}

function textValue(
  record: Record<string, string>,
  mapping: HeaderMapping,
  field: ImportField,
): string | null {
  const value = mapped(record, mapping, field);
  return value === '' ? null : value;
}

/** Turns one CSV record into a normalised query plus any warnings the review should show. */
export function buildQuery(
  record: Record<string, string>,
  mapping: HeaderMapping,
): { query: ImportRowQuery; warnings: string[] } {
  const warnings: string[] = [];
  const base = emptyQuery();

  const rawFinish = textValue(record, mapping, 'finish');
  const finish = normalizeFinish(rawFinish);
  if (rawFinish !== null && finish === null) {
    warnings.push(`Unrecognised Finish "${rawFinish}".`);
  }

  const rawCondition = textValue(record, mapping, 'condition');
  const condition = normalizeCondition(rawCondition);
  if (rawCondition !== null && condition === null) {
    warnings.push(`Unrecognised Condition "${rawCondition}".`);
  }

  const rawLanguage = textValue(record, mapping, 'language');
  const language = normalizeLanguage(rawLanguage);
  if (rawLanguage !== null && language === null) {
    warnings.push(`Unrecognised language "${rawLanguage}".`);
  }

  let purchasePrice = parsePrice(textValue(record, mapping, 'purchasePrice'));
  let purchaseCurrency = normalizeCurrency(textValue(record, mapping, 'purchaseCurrency'));

  if (purchasePrice !== null && purchaseCurrency === null) {
    warnings.push('Purchase price was dropped because no three-letter currency was present.');
    purchasePrice = null;
  }

  if (purchasePrice === null) {
    purchaseCurrency = null;
  }

  const binderName = textValue(record, mapping, 'binderName');
  const binderPath = splitBinderPath(binderName);

  return {
    query: {
      ...base,
      scryfallId: textValue(record, mapping, 'scryfallId'),
      name: textValue(record, mapping, 'name'),
      setCode: textValue(record, mapping, 'setCode')?.toLowerCase() ?? null,
      setName: textValue(record, mapping, 'setName'),
      collectorNumber: textValue(record, mapping, 'collectorNumber'),
      language,
      finish,
      condition,
      proxy: parseProxy(textValue(record, mapping, 'proxy')),
      binderPath,
      binderType:
        binderPath === null ? null : binderLocationType(textValue(record, mapping, 'binderType')),
      purchasePrice,
      purchaseCurrency,
      notes: textValue(record, mapping, 'notes'),
    },
    warnings,
  };
}

function expandRows(
  entries: readonly {
    raw: Record<string, string>;
    query: ImportRowQuery;
    warnings: readonly string[];
    quantity: number;
  }[],
  existing: ImportRowDraft[] = [],
): ImportRowDraft[] {
  const rows = [...existing];
  let rowNumber = existing.length;

  for (const entry of entries) {
    for (let copy = 0; copy < entry.quantity; copy += 1) {
      rowNumber += 1;
      rows.push({
        rowNumber,
        raw: entry.raw,
        query: entry.query,
        warnings: entry.warnings,
      });
    }
  }

  return rows;
}

function detectSource(headers: readonly string[], format: 'manabox' | 'delimited'): ImportSource {
  if (format === 'manabox') return 'manabox';

  const normalized = headers.map((header) => normalizeHeader(header));
  if (normalized.some((header) => MANABOX_HEADERS.has(header))) return 'manabox';
  return 'csv';
}

/**
 * Reads a ManaBox export, a header-mapped CSV, or a plaintext list. When a mapping is supplied
 * (from the review screen) it replaces the guessed mapping for the delimited formats.
 */
export function parseImport(
  text: string,
  fileName: string | null,
  override?: HeaderMapping,
): ParsedImport {
  const table = parseDelimitedTable(text);
  const csvNamed = /\.(csv|tsv)$/i.test(fileName ?? '');
  const recognisedHeaders =
    table === null
      ? 0
      : table.headers.filter((header) => Object.keys(guessMapping([header])).length > 0).length;
  const delimited = table !== null && (csvNamed || recognisedHeaders >= 2);

  if (delimited && table !== null) {
    const mapping = override ?? guessMapping(table.headers);
    const source = detectSource(table.headers, 'delimited');
    const warnings: string[] = [];

    for (const field of IMPORT_FIELDS) {
      if (mapping[field] === undefined) continue;
      if (!table.headers.includes(mapping[field])) {
        warnings.push(`The mapping for ${field} points at a missing column.`);
      }
    }

    const entries = table.records.map((record) => {
      const built = buildQuery(record, mapping);
      return {
        raw: record,
        query: built.query,
        warnings: built.warnings,
        quantity: mapping.quantity === undefined ? 1 : parseQuantity(record[mapping.quantity]),
      };
    });

    return {
      source,
      format: source === 'manabox' ? 'manabox' : 'delimited',
      headers: table.headers,
      mapping,
      editableMapping: true,
      rows: expandRows(entries),
      warnings,
    };
  }

  const entries = parsePlaintext(text);
  const warnings = entries
    .map((entry) => entry.warning)
    .filter((warning): warning is string => warning !== null);

  return {
    source: 'text',
    format: 'text',
    headers: [],
    mapping: {},
    editableMapping: false,
    rows: expandRows(
      entries.map((entry) => ({
        raw: { line: String(entry.sourceLine), text: entry.query.name ?? '' },
        query: entry.query,
        warnings: entry.warning === null ? [] : [entry.warning],
        quantity: entry.quantity,
      })),
    ),
    warnings,
  };
}

/** Human-readable name for the detected format, used on the review screen. */
export function importFormatLabel(format: ParsedImport['format']): string {
  switch (format) {
    case 'manabox':
      return 'ManaBox CSV';
    case 'delimited':
      return 'Header-mapped CSV';
    case 'text':
      return 'Plaintext list';
  }
}
