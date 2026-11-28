// Maps Scryfall card objects onto the rows catalog_upsert_scryfall_rows() expects.
//
// Validation happens here, not in SQL: one malformed line in a 120k-row file must be counted
// and skipped instead of aborting the whole batch. Every field the catalog constrains is
// checked before the row is handed to the database.

export interface CatalogFace {
  face_index: number;
  name: string;
  mana_cost: string | null;
  type_line: string | null;
  oracle_text: string | null;
  colors: string[];
  color_identity: string[];
  power: string | null;
  toughness: string | null;
  power_numeric: number | null;
  toughness_numeric: number | null;
  loyalty: string | null;
  defense: string | null;
  image_uris: Record<string, unknown> | null;
}

export interface CatalogRow {
  scryfall_id: string;
  oracle_id: string;
  name: string;
  mana_cost: string | null;
  mana_value: number | null;
  type_line: string | null;
  oracle_text: string | null;
  colors: string[];
  color_identity: string[];
  keywords: string[];
  legalities: Record<string, unknown>;
  game_changer: boolean;
  layout: string | null;
  power: string | null;
  toughness: string | null;
  power_numeric: number | null;
  toughness_numeric: number | null;
  loyalty: string | null;
  defense: string | null;
  set_code: string;
  set_name: string | null;
  collector_number: string;
  language: string;
  rarity: string;
  finishes: string[];
  released_at: string | null;
  digital: boolean;
  image_uris: Record<string, unknown> | null;
  card_faces: CatalogFace[];
}

export type NormalizeResult = { ok: true; row: CatalogRow } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LANGUAGE = /^[a-z]{2,8}$/;
const NUMERIC = /^[+-]?\d+(?:\.\d+)?$/;
const COLORS = new Set(['W', 'U', 'B', 'R', 'G']);
const FINISHES = new Set(['nonfoil', 'foil', 'etched']);

function fail(error: string): NormalizeResult {
  return { ok: false, error };
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

function colors(value: unknown): string[] {
  return strings(value).filter((entry) => COLORS.has(entry));
}

function objectOrNull(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function manaValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Reversible cards (`layout: "reversible_card"`) omit the top-level oracle_id; their faces
 * carry it, and both faces agree. Falling back to it keeps those printings in the mirror
 * instead of dropping them.
 */
function oracleId(source: Record<string, unknown>): string | null {
  const direct = str(source.oracle_id);
  if (direct !== null && UUID.test(direct)) return direct;

  const faces = Array.isArray(source.card_faces) ? source.card_faces : [];
  const ids: string[] = [];
  for (const entry of faces) {
    const face = objectOrNull(entry);
    if (face === null) continue;
    const id = str(face.oracle_id);
    if (id !== null) ids.push(id);
  }

  if (ids.length === 0) return null;
  const [first] = ids;
  return ids.every((id) => id === first) && UUID.test(first) ? first : null;
}

/** Power and toughness are text ("*", "1+1") with a nullable numeric twin for range filters. */
function powerToughness(value: unknown): { text: string | null; numeric: number | null } {
  const text = str(value);
  if (text === null) return { text: null, numeric: null };
  return { text, numeric: NUMERIC.test(text) ? Number(text) : null };
}

interface FaceResult {
  ok: true;
  faces: CatalogFace[];
}

interface FaceFailure {
  ok: false;
  error: string;
}

function normalizeFaces(value: unknown, cardColorIdentity: string[]): FaceResult | FaceFailure {
  if (value === undefined || value === null) return { ok: true, faces: [] };
  if (!Array.isArray(value)) return { ok: false, error: 'card_faces is not an array' };

  const faces: CatalogFace[] = [];
  for (const [index, entry] of value.entries()) {
    const face = objectOrNull(entry);
    if (face === null) return { ok: false, error: `face ${index} is not an object` };

    const name = str(face.name);
    if (name === null) return { ok: false, error: `face ${index} has no name` };

    const power = powerToughness(face.power);
    const toughness = powerToughness(face.toughness);
    // Card faces carry their own colors but share the card's color identity.
    const ownIdentity = colors(face.color_identity);

    faces.push({
      face_index: index,
      name,
      mana_cost: str(face.mana_cost),
      type_line: str(face.type_line),
      oracle_text: str(face.oracle_text),
      colors: colors(face.colors),
      color_identity: ownIdentity.length > 0 ? ownIdentity : cardColorIdentity,
      power: power.text,
      toughness: toughness.text,
      power_numeric: power.numeric,
      toughness_numeric: toughness.numeric,
      loyalty: str(face.loyalty),
      defense: str(face.defense),
      image_uris: objectOrNull(face.image_uris),
    });
  }

  return { ok: true, faces };
}

export function normalizeScryfallCard(card: unknown): NormalizeResult {
  const source = objectOrNull(card);
  if (source === null) return fail('card is not an object');

  const scryfallId = str(source.id);
  if (scryfallId === null || !UUID.test(scryfallId)) return fail('missing or invalid id');

  const oracleIdValue = oracleId(source);
  if (oracleIdValue === null) return fail('missing or invalid oracle_id');

  const name = str(source.name);
  if (name === null) return fail('missing name');

  const setCode = str(source.set)?.toLowerCase() ?? null;
  if (setCode === null) return fail('missing set');

  const collectorNumber = str(source.collector_number);
  if (collectorNumber === null) return fail('missing collector_number');

  const rarity = str(source.rarity);
  if (rarity === null) return fail('missing rarity');

  const language = str(source.lang) ?? 'en';
  if (!LANGUAGE.test(language)) return fail(`unsupported language code "${language}"`);

  const colorIdentity = colors(source.color_identity);
  const power = powerToughness(source.power);
  const toughness = powerToughness(source.toughness);
  const releasedAt = str(source.released_at);

  const faces = normalizeFaces(source.card_faces, colorIdentity);
  if (!faces.ok) return fail(faces.error);

  return {
    ok: true,
    row: {
      scryfall_id: scryfallId,
      oracle_id: oracleIdValue,
      name,
      mana_cost: str(source.mana_cost),
      mana_value: manaValue(source.cmc),
      type_line: str(source.type_line),
      oracle_text: str(source.oracle_text),
      colors: colors(source.colors),
      color_identity: colorIdentity,
      keywords: strings(source.keywords),
      legalities: objectOrNull(source.legalities) ?? {},
      game_changer: source.game_changer === true,
      layout: str(source.layout),
      power: power.text,
      toughness: toughness.text,
      power_numeric: power.numeric,
      toughness_numeric: toughness.numeric,
      loyalty: str(source.loyalty),
      defense: str(source.defense),
      set_code: setCode,
      set_name: str(source.set_name),
      collector_number: collectorNumber,
      language,
      rarity,
      // Some cards have no finish listing at all; the catalog requires at least one.
      finishes:
        strings(source.finishes).filter((finish) => FINISHES.has(finish)).length > 0
          ? strings(source.finishes).filter((finish) => FINISHES.has(finish))
          : ['nonfoil'],
      released_at: releasedAt !== null && DATE.test(releasedAt) ? releasedAt : null,
      digital: source.digital === true,
      image_uris: objectOrNull(source.image_uris),
      card_faces: faces.faces,
    },
  };
}
