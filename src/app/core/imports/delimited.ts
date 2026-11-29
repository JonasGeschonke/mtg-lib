import type { HeaderMapping } from './import-types';

const DELIMITERS = [',', ';', '\t', '|'] as const;

/** Lower-cases a header and collapses punctuation so aliases compare reliably. */
export function normalizeHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Parses RFC 4180-style delimited text, including quoted fields with embedded commas, quotes,
 * and newlines. Blank trailing lines are dropped.
 */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let index = 0;

  const source = text.replace(/^\uFEFF/, '');

  const pushField = (): void => {
    row.push(field);
    field = '';
  };

  const pushRow = (): void => {
    pushField();
    const isBlank = row.length === 1 && row[0] === '';
    if (!isBlank) rows.push(row);
    row = [];
  };

  while (index < source.length) {
    const char = source[index];

    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        quoted = false;
        index += 1;
        continue;
      }
      field += char;
      index += 1;
      continue;
    }

    if (char === '"' && field === '') {
      quoted = true;
      index += 1;
      continue;
    }

    if (char === delimiter) {
      pushField();
      index += 1;
      continue;
    }

    if (char === '\r') {
      if (source[index + 1] === '\n') index += 1;
      pushRow();
      index += 1;
      continue;
    }

    if (char === '\n') {
      pushRow();
      index += 1;
      continue;
    }

    field += char;
    index += 1;
  }

  if (field !== '' || row.length > 0) {
    pushRow();
  }

  return rows;
}

function countCells(text: string, delimiter: string): number {
  const firstRecord = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  return parseDelimited(firstRecord, delimiter)[0]?.length ?? 0;
}

/** Chooses the delimiter that produces the most columns in the first record. */
export function detectDelimiter(text: string): string | null {
  let best: string | null = null;
  let bestCount = 1;

  for (const delimiter of DELIMITERS) {
    const count = countCells(text, delimiter);
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }

  return best;
}

export interface DelimitedTable {
  readonly delimiter: string;
  readonly headers: string[];
  readonly records: Record<string, string>[];
}

/** Splits a delimited file into normalised headers and records keyed by the original header. */
export function parseDelimitedTable(text: string): DelimitedTable | null {
  const delimiter = detectDelimiter(text);
  if (delimiter === null) return null;

  const rows = parseDelimited(text, delimiter);
  if (rows.length === 0) return null;

  const headers = rows[0].map((header) => header.trim());
  if (headers.every((header) => header === '')) return null;

  // A header-only CSV is a valid empty import, not a one-line plaintext card.
  if (rows.length === 1) {
    return looksLikeHeaderRow(headers) ? { delimiter, headers, records: [] } : null;
  }

  const records = rows.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((header, column) => {
      if (header === '') return;
      record[header] = (cells[column] ?? '').trim();
    });
    return record;
  });

  return { delimiter, headers, records };
}

const HEADER_ALIASES: Readonly<Record<string, readonly string[]>> = {
  name: ['name', 'card name', 'cardname', 'card'],
  setCode: ['set code', 'setcode', 'set', 'edition code', 'edition', 'set abbreviation'],
  setName: ['set name', 'setname', 'edition name'],
  collectorNumber: [
    'collector number',
    'collectornumber',
    'collector no',
    'collector',
    'card number',
    'number',
    'cn',
  ],
  scryfallId: ['scryfall id', 'scryfallid', 'scryfall'],
  finish: ['foil', 'finish', 'printing', 'is foil', 'isfoil', 'variant'],
  condition: ['condition', 'card condition', 'quality'],
  language: ['language', 'lang'],
  proxy: ['proxy', 'is proxy', 'isproxy', 'proxies'],
  quantity: ['quantity', 'qty', 'count', 'amount'],
  binderName: ['binder name', 'bindername', 'binder', 'folder', 'folder name', 'location'],
  binderType: ['binder type', 'bindertype', 'folder type'],
  purchasePrice: ['purchase price', 'purchaseprice', 'price', 'bought for', 'cost'],
  purchaseCurrency: [
    'purchase price currency',
    'purchasepricecurrency',
    'currency',
    'price currency',
  ],
  notes: ['notes', 'note', 'comment', 'comments'],
};

/** Guesses a canonical field for one header. */
export function guessField(header: string): keyof HeaderMapping | null {
  const normalized = normalizeHeader(header);
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(normalized)) return field as keyof HeaderMapping;
  }
  return null;
}

/**
 * Builds a header mapping. Later canonical fields never steal a header already used by an
 * earlier one, so a file with both "Set" and "Set name" maps predictably.
 */
export function guessMapping(headers: readonly string[]): HeaderMapping {
  const mapping: HeaderMapping = {};
  const used = new Set<string>();

  for (const header of headers) {
    const field = guessField(header);
    if (field === null || mapping[field] !== undefined) continue;
    if (used.has(header)) continue;
    mapping[field] = header;
    used.add(header);
  }

  return mapping;
}

/** True when a header row looks like real column headers rather than a plaintext list line. */
export function looksLikeHeaderRow(headers: readonly string[]): boolean {
  if (headers.length < 2) return false;
  const recognised = headers.filter((header) => guessField(header) !== null).length;
  if (recognised >= 2) return true;

  // Unknown but regular column headers: short labels without digits and no sentence punctuation.
  return headers.every(
    (header) =>
      header.trim().length > 0 &&
      header.trim().length <= 40 &&
      !/^\d+$/.test(header.trim()) &&
      !/[.!?]$/.test(header.trim()),
  );
}
