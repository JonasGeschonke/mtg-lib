import type { ImportRowQuery } from './import-types';
import { emptyQuery } from './import-types';
import { normalizeCondition } from './normalize';

export interface PlaintextEntry {
  readonly sourceLine: number;
  /** The trimmed original line, kept so a review can show exactly what the user pasted. */
  readonly sourceText: string;
  readonly quantity: number;
  readonly query: ImportRowQuery;
  readonly warning: string | null;
}

const SECTION_HEADERS =
  /^(deck|mainboard|sideboard|maybeboard|commander|companion|tokens?|planeswalker|creatures?|lands?|instants?|sorceries|artifacts?|enchantments?)\s*:?\s*$/i;

const LINE_MARKERS = /\*(f|e)\*|\[(foil|etched)\]\s*|\((foil|etched)\)\s*/gi;

const CONDITION_MARKER = /\s*[[(](NM|LP|MP|HP|DMG)[\])]\s*/i;

interface SetSuffix {
  readonly name: string;
  readonly setCode: string | null;
  readonly collectorNumber: string | null;
}

/** Removes a quantity prefix and returns the count plus the remaining line. */
export function splitQuantity(line: string): { quantity: number; rest: string } {
  const prefixed = /^(?:x|qty\s*)?(\d{1,4})\s*[xX]?\s+(.+)$/.exec(line.trim());
  if (prefixed !== null) {
    return {
      quantity: Math.max(1, Number.parseInt(prefixed[1], 10)),
      rest: prefixed[2].trim(),
    };
  }

  return { quantity: 1, rest: line.trim() };
}

/** Finds a set code and optional collector number in the common plaintext suffixes. */
export function splitSetSuffix(rest: string): SetSuffix {
  const parenthesised = /^(.*?)\s*\(([A-Za-z0-9]{2,6})\)\s*([A-Za-z0-9-]+)?\s*$/.exec(rest);
  if (parenthesised !== null) {
    return {
      name: parenthesised[1].trim(),
      setCode: parenthesised[2],
      collectorNumber: parenthesised[3] ?? null,
    };
  }

  const bracketedWithCollector = /^(.*?)\s*\[([A-Za-z0-9]{2,6})\]\s*([A-Za-z0-9-]+)?\s*$/.exec(
    rest,
  );
  if (bracketedWithCollector !== null) {
    return {
      name: bracketedWithCollector[1].trim(),
      setCode: bracketedWithCollector[2],
      collectorNumber: bracketedWithCollector[3] ?? null,
    };
  }

  const bracketedPair = /^(.*?)\s*\[([A-Za-z0-9]{2,6})\s*:\s*([A-Za-z0-9-]+)\]\s*$/.exec(rest);
  if (bracketedPair !== null) {
    return {
      name: bracketedPair[1].trim(),
      setCode: bracketedPair[2],
      collectorNumber: bracketedPair[3],
    };
  }

  const piped = /^(.*?)\s*\|\s*([A-Za-z0-9]{2,6})\s*\|\s*([A-Za-z0-9-]+)\s*$/.exec(rest);
  if (piped !== null) {
    return {
      name: piped[1].trim(),
      setCode: piped[2],
      collectorNumber: piped[3],
    };
  }

  return { name: rest.trim(), setCode: null, collectorNumber: null };
}

/**
 * Parses a plaintext deck or collection list. Recognises quantity prefixes, `(SET) 123` and
 * `[SET] 123` suffixes, foil/etched markers, and condition markers. Section headers and
 * comments are skipped rather than imported as Cards.
 */
export function parsePlaintext(text: string): PlaintextEntry[] {
  const entries: PlaintextEntry[] = [];
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);

  lines.forEach((line, index) => {
    const sourceLine = index + 1;
    const trimmed = line.trim();
    if (trimmed === '') return;

    // Comments and section headings.
    if (/^\/\//.test(trimmed) || /^#/.test(trimmed)) return;
    if (SECTION_HEADERS.test(trimmed)) return;
    if (/^[A-Za-z][A-Za-z ]{2,30}:$/.test(trimmed)) return;

    const withoutSideboard = trimmed.replace(/^SB:\s*/i, '');
    const { quantity, rest } = splitQuantity(withoutSideboard);
    if (rest === '') return;

    let cleaned = rest;
    let finish: 'foil' | 'etched' | null = null;

    cleaned = cleaned.replace(LINE_MARKERS, (_match, short, word) => {
      const marker = String(short ?? word).toLowerCase();
      finish = marker === 'e' || marker === 'etched' ? 'etched' : 'foil';
      return ' ';
    });

    let condition: 'NM' | 'LP' | 'MP' | 'HP' | 'DMG' | null = null;
    cleaned = cleaned.replace(CONDITION_MARKER, (_match, grade: string) => {
      condition = normalizeCondition(grade);
      return ' ';
    });

    const suffix = splitSetSuffix(cleaned.replace(/\s+/g, ' ').trim());
    const name = suffix.name.replace(/\s+/g, ' ').trim();

    if (name === '') {
      entries.push({
        sourceLine,
        sourceText: trimmed,
        quantity: Math.min(quantity, 1000),
        query: emptyQuery(),
        warning: `Line ${sourceLine} has no Card name.`,
      });
      return;
    }

    entries.push({
      sourceLine,
      sourceText: trimmed,
      quantity: Math.min(quantity, 1000),
      query: {
        ...emptyQuery(),
        name,
        setCode: suffix.setCode?.toLowerCase() ?? null,
        collectorNumber: suffix.collectorNumber,
        finish,
        condition,
      },
      warning: null,
    });
  });

  return entries;
}
