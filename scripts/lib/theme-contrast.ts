/**
 * Parses the OKLCH design tokens out of `src/styles.css` and exposes WCAG
 * contrast helpers, so the light and dark palettes can be checked in tests
 * instead of by eye.
 */

export interface Oklch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
  /** 0–1; defaults to 1 for opaque colours. */
  readonly alpha: number;
}

export interface ThemeTokens {
  readonly light: Record<string, Oklch>;
  readonly dark: Record<string, Oklch>;
}

const WHITE: Oklch = { l: 1, c: 0, h: 0, alpha: 1 };

export function parseThemeTokens(css: string): ThemeTokens {
  return {
    light: parseBlock(css, ':root'),
    dark: parseBlock(css, ':root.dark'),
  };
}

function parseBlock(css: string, selector: string): Record<string, Oklch> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const block = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
  const tokens: Record<string, Oklch> = {};

  for (const match of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    const value = match[2].trim();
    if (value.startsWith('oklch(')) {
      tokens[match[1]] = parseOklch(value);
    }
  }

  return tokens;
}

function parseOklch(value: string): Oklch {
  const inner = value.slice(value.indexOf('(') + 1, value.lastIndexOf(')'));
  const [coords, alphaText] = inner.split('/').map((part) => part.trim());
  const [l, c, h] = coords.split(/\s+/).map(Number);
  const alpha = alphaText
    ? alphaText.endsWith('%')
      ? Number(alphaText.slice(0, -1)) / 100
      : Number(alphaText)
    : 1;

  if ([l, c, h, alpha].some((part) => Number.isNaN(part))) {
    throw new Error(`Could not parse OKLCH value: ${value}`);
  }

  return { l, c, h, alpha };
}

/** WCAG 2.x contrast ratio between two sRGB colours, both 0–1. */
export function contrastRatio(foreground: Oklch, background: Oklch, backdrop = WHITE): number {
  const bg = composite(toSrgb(background), toSrgb(backdrop), background.alpha);
  const fg = composite(toSrgb(foreground), bg, foreground.alpha);
  return ratio(fg, bg);
}

function composite(foreground: number[], background: number[], alpha: number): number[] {
  return foreground.map((channel, index) => channel * alpha + background[index] * (1 - alpha));
}

function ratio(a: number[], b: number[]): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((left, right) => right - left);
  return (lighter + 0.05) / (darker + 0.05);
}

function luminance(srgb: number[]): number {
  const [r, g, b] = srgb.map(linearize);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function linearize(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function toSrgb({ l, c, h }: Oklch): number[] {
  const radians = (h * Math.PI) / 180;
  const a = c * Math.cos(radians);
  const b = c * Math.sin(radians);

  const light = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;

  return [
    4.0767416621 * light - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * light + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * light - 0.7034186147 * medium + 1.707614701 * short,
  ].map(gamma);
}

function gamma(channel: number): number {
  return channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055;
}
