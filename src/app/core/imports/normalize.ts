import type { CardCondition, CardFinish } from '../catalog/catalog-search.service';

const FINISH_ALIASES: Readonly<Record<string, CardFinish>> = {
  foil: 'foil',
  f: 'foil',
  true: 'foil',
  yes: 'foil',
  y: 'foil',
  1: 'foil',
  etched: 'etched',
  e: 'etched',
  nonfoil: 'nonfoil',
  'non-foil': 'nonfoil',
  nonfoilish: 'nonfoil',
  normal: 'nonfoil',
  regular: 'nonfoil',
  false: 'nonfoil',
  no: 'nonfoil',
  n: 'nonfoil',
  0: 'nonfoil',
};

const CONDITION_ALIASES: Readonly<Record<string, CardCondition>> = {
  nm: 'NM',
  m: 'NM',
  mint: 'NM',
  'near mint': 'NM',
  near_mint: 'NM',
  nearmint: 'NM',
  lp: 'LP',
  'lightly played': 'LP',
  lightly_played: 'LP',
  lightlyplayed: 'LP',
  excellent: 'LP',
  ex: 'LP',
  mp: 'MP',
  'moderately played': 'MP',
  moderately_played: 'MP',
  moderatelyplayed: 'MP',
  good: 'MP',
  gd: 'MP',
  hp: 'HP',
  'heavily played': 'HP',
  heavily_played: 'HP',
  heavilyplayed: 'HP',
  played: 'HP',
  dmg: 'DMG',
  damaged: 'DMG',
  damage: 'DMG',
  poor: 'DMG',
  pr: 'DMG',
};

const LANGUAGE_ALIASES: Readonly<Record<string, string>> = {
  english: 'en',
  eng: 'en',
  german: 'de',
  deutsch: 'de',
  ger: 'de',
  french: 'fr',
  francais: 'fr',
  français: 'fr',
  fre: 'fr',
  spanish: 'es',
  español: 'es',
  espanol: 'es',
  spa: 'es',
  italian: 'it',
  italiano: 'it',
  ita: 'it',
  japanese: 'ja',
  jpn: 'ja',
  portuguese: 'pt',
  português: 'pt',
  portugues: 'pt',
  por: 'pt',
  korean: 'ko',
  kor: 'ko',
  russian: 'ru',
  rus: 'ru',
  'chinese simplified': 'zhs',
  'simplified chinese': 'zhs',
  'chinese traditional': 'zht',
  'traditional chinese': 'zht',
  chinese: 'zhs',
  zhs: 'zhs',
  zht: 'zht',
  hebrew: 'he',
  latin: 'la',
  arabic: 'ar',
  greek: 'grc',
  phyrexian: 'ph',
};

/** Maps a Finish cell to the enum value the database stores. Unknown values return `null`. */
export function normalizeFinish(raw: string | null | undefined): CardFinish | null {
  if (raw === null || raw === undefined) return null;
  const key = raw.trim().toLowerCase();
  if (key === '') return null;
  return FINISH_ALIASES[key] ?? null;
}

/** Maps a Condition cell to the NM/LP/MP/HP/DMG enum. Unknown values return `null`. */
export function normalizeCondition(raw: string | null | undefined): CardCondition | null {
  if (raw === null || raw === undefined) return null;
  const key = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (key === '') return null;
  return CONDITION_ALIASES[key] ?? null;
}

/**
 * Maps a language name or code to the short code stored on a Card Copy. Scryfall uses codes
 * such as `en`, `ja`, and `zhs`, so already-short codes pass through lower-cased.
 */
export function normalizeLanguage(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const key = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (key === '') return null;

  const alias = LANGUAGE_ALIASES[key];
  if (alias !== undefined) return alias;

  if (/^[a-z]{2,3}$/.test(key)) return key;
  return null;
}

const TRUE_VALUES = new Set(['true', 'yes', 'y', '1', 'proxy', 'x', '✓']);
const FALSE_VALUES = new Set(['false', 'no', 'n', '0', '', 'genuine', 'real']);

/** Parses the loose yes/no values export files use for Proxy flags. */
export function parseProxy(raw: string | boolean | null | undefined): boolean {
  if (typeof raw === 'boolean') return raw;
  if (raw === null || raw === undefined) return false;
  const key = raw.trim().toLowerCase();
  if (TRUE_VALUES.has(key)) return true;
  if (FALSE_VALUES.has(key)) return false;
  return false;
}

/** Parses a positive whole quantity, defaulting to one. */
export function parseQuantity(raw: string | null | undefined): number {
  if (raw === null || raw === undefined) return 1;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.min(parsed, 1000);
}

/** Parses a purchase price, tolerating currency symbols, spaces, and comma thousands. */
export function parsePrice(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = raw
    .trim()
    .replace(/[^0-9.,-]/g, '')
    .replace(/,/g, '');
  if (cleaned === '' || cleaned === '-') return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

/** Normalises a currency cell to an ISO 4217-style three-letter upper-case code. */
export function normalizeCurrency(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  if (cleaned.length !== 3) return null;
  return cleaned;
}

/**
 * Splits a ManaBox binder/folder name into a Location path. ManaBox writes nested folders as
 * `Folder / Binder` in some exports; `/` and `>` are both accepted as separators.
 */
export function splitBinderPath(raw: string | null | undefined): string[] | null {
  if (raw === null || raw === undefined) return null;
  const segments = raw
    .split(/[/>]/)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
  return segments.length === 0 ? null : segments;
}

/** Maps a ManaBox binder type to a Location Type, falling back to `other`. */
export function binderLocationType(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const key = raw.trim().toLowerCase();
  if (key === 'binder' || key === 'box' || key === 'case' || key === 'deck') return key;
  return 'other';
}
