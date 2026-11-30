/**
 * QR Label identity and physical sizes (ADR 0006).
 *
 * A label encodes only an opaque Location id in an absolute URL. The printed name and short id are
 * for humans; they are never part of the URL.
 */

export type LabelSizeId = 'compact' | 'standard' | 'large';

export interface LabelSize {
  readonly id: LabelSizeId;
  readonly label: string;
  readonly widthMm: number;
  readonly heightMm: number;
}

export const LABEL_SIZES: readonly LabelSize[] = [
  { id: 'compact', label: 'Compact · 50 × 30 mm', widthMm: 50, heightMm: 30 },
  { id: 'standard', label: 'Standard · 70 × 40 mm', widthMm: 70, heightMm: 40 },
  { id: 'large', label: 'Large · 100 × 50 mm', widthMm: 100, heightMm: 50 },
];

export const DEFAULT_LABEL_SIZE_ID: LabelSizeId = 'standard';

export interface LabelTarget {
  readonly id: string;
  readonly name: string;
}

/** Everything printed on one label. The URL is the only encoded payload. */
export interface LocationLabel extends LabelTarget {
  readonly url: string;
  readonly shortId: string;
}

export function labelSize(sizeId: LabelSizeId): LabelSize {
  return LABEL_SIZES.find((size) => size.id === sizeId) ?? LABEL_SIZES[1];
}

/**
 * Builds the absolute scan URL for a Location. The current runtime `publicBaseUrl` is used every
 * time, so regenerating a label after a base-URL change produces a new URL while old printouts keep
 * the URL they were generated with.
 */
export function buildLabelUrl(publicBaseUrl: string, locationId: string): string {
  const base = publicBaseUrl.trim().replace(/\/+$/, '');
  if (base.length === 0) {
    throw new Error('A public base URL is needed to build a QR Label.');
  }

  return `${base}/l/${encodeURIComponent(locationId)}`;
}

/** A human-readable fragment of the opaque id, enough to match a printed label to its row. */
export function shortLocationId(locationId: string): string {
  const compact = locationId.replace(/-/g, '').toUpperCase();
  return compact.slice(0, 8);
}

export function buildLocationLabel(target: LabelTarget, publicBaseUrl: string): LocationLabel {
  return {
    id: target.id,
    name: target.name,
    url: buildLabelUrl(publicBaseUrl, target.id),
    shortId: shortLocationId(target.id),
  };
}
