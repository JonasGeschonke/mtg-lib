import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { contrastRatio, parseThemeTokens, type Oklch } from './lib/theme-contrast.ts';

const css = readFileSync(join(import.meta.dir, '..', 'src', 'styles.css'), 'utf8');
const themes = parseThemeTokens(css);

function token(tokens: Record<string, Oklch>, name: string): Oklch {
  const value = tokens[name];
  if (!value) {
    throw new Error(`Missing OKLCH token --${name}`);
  }
  return value;
}

function tint(tokens: Record<string, Oklch>, name: string, alpha: number): Oklch {
  return { ...token(tokens, name), alpha };
}

function expectContrast(
  foreground: Oklch,
  background: Oklch,
  minimum: number,
  backdrop?: Oklch,
): void {
  expect(contrastRatio(foreground, background, backdrop)).toBeGreaterThanOrEqual(minimum);
}

const surfaces = ['background', 'card', 'popover', 'muted', 'sidebar'] as const;

for (const [theme, tokens] of Object.entries(themes)) {
  describe(`${theme} theme contrast`, () => {
    for (const surface of surfaces) {
      test(`focus ring is at least 3:1 against ${surface}`, () => {
        expectContrast(token(tokens, 'ring'), token(tokens, surface), 3);
      });
    }

    test('sidebar focus ring is at least 3:1 against the sidebar', () => {
      expectContrast(token(tokens, 'sidebar-ring'), token(tokens, 'sidebar'), 3);
    });

    test('shortcut chips pass 4.5:1 on the muted chip background', () => {
      expectContrast(token(tokens, 'muted-foreground'), token(tokens, 'muted'), 4.5);
    });

    test('body text passes 4.5:1 on the background and cards', () => {
      expectContrast(token(tokens, 'foreground'), token(tokens, 'background'), 4.5);
      expectContrast(token(tokens, 'foreground'), token(tokens, 'card'), 4.5);
    });

    test('muted text passes 4.5:1 on the background and cards', () => {
      expectContrast(token(tokens, 'muted-foreground'), token(tokens, 'background'), 4.5);
      expectContrast(token(tokens, 'muted-foreground'), token(tokens, 'card'), 4.5);
    });

    test('default button text passes 4.5:1', () => {
      expectContrast(token(tokens, 'primary-foreground'), token(tokens, 'primary'), 4.5);
    });

    test('secondary button text passes 4.5:1', () => {
      expectContrast(token(tokens, 'secondary-foreground'), token(tokens, 'secondary'), 4.5);
    });

    test('link and primary text passes 4.5:1 on the background', () => {
      expectContrast(token(tokens, 'primary'), token(tokens, 'background'), 4.5);
    });

    test('highlighted menu text passes 4.5:1', () => {
      expectContrast(token(tokens, 'accent-foreground'), token(tokens, 'accent'), 4.5);
    });

    test('active sidebar link text passes 4.5:1', () => {
      expectContrast(
        token(tokens, 'sidebar-accent-foreground'),
        token(tokens, 'sidebar-accent'),
        4.5,
      );
    });

    test('destructive alert text passes 4.5:1 on the card and background', () => {
      expectContrast(token(tokens, 'destructive'), token(tokens, 'card'), 4.5);
      expectContrast(token(tokens, 'destructive'), token(tokens, 'background'), 4.5);
    });

    test('destructive alert descriptions pass 4.5:1 at 90% opacity', () => {
      expectContrast(tint(tokens, 'destructive', 0.9), token(tokens, 'card'), 4.5);
    });

    test('destructive button and badge text passes 4.5:1 on its tint', () => {
      const destructiveTint = theme === 'dark' ? 0.2 : 0.1;
      expectContrast(
        token(tokens, 'destructive'),
        tint(tokens, 'destructive', destructiveTint),
        4.5,
        token(tokens, 'card'),
      );
    });

    test('sidebar text passes 4.5:1', () => {
      expectContrast(token(tokens, 'sidebar-foreground'), token(tokens, 'sidebar'), 4.5);
    });
  });
}
