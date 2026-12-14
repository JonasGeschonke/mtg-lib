// The deterministic screenshot set for the feature gallery.
//
// Every entry writes to a stable file name under `website/public/screenshots/`. The page that
// prepares a shot is either the spec's route or one of the named actions in the capture script.
// Keep this list in sync with the screenshots referenced by website/src/data/features.ts; the
// screenshots test enforces that every captured file is used by a feature and vice versa.

import { DEMO_IDS } from './demo-seed.ts';

export interface ScreenshotSpec {
  /** Stable file name committed under website/public/screenshots/. */
  readonly file: string;
  /** App route to open. */
  readonly route: string;
  /** Selector or Playwright text selector that proves the page finished its first load. */
  readonly ready: string;
  /** Extra interaction that must happen before the shot. */
  readonly action?: 'qr-labels';
  /** Capture the whole scrollable page instead of the viewport. */
  readonly fullPage?: boolean;
}

export const SCREENSHOTS: readonly ScreenshotSpec[] = [
  { file: 'sign-in.png', route: '/sign-in', ready: 'form' },
  { file: 'dashboard.png', route: '/dashboard', ready: '[data-stat]' },
  {
    file: 'collection.png',
    route: '/collection',
    ready: 'a[href^="/collection/"]',
  },
  {
    file: 'catalog-search.png',
    route: '/search',
    ready: 'article img',
  },
  {
    file: 'locations.png',
    route: '/locations',
    ready: '[role="tree"]',
  },
  {
    file: 'qr-labels.png',
    route: '/locations',
    ready: '[role="tree"]',
    action: 'qr-labels',
  },
  {
    file: 'decks.png',
    route: '/decks',
    ready: 'a[href^="/decks/"]',
  },
  {
    file: 'deck-detail.png',
    route: `/decks/${DEMO_IDS.decks.atraxa}`,
    ready: 'text=Commander validation',
  },
  {
    file: 'import.png',
    route: '/import',
    ready: 'text=Recent imports',
    fullPage: true,
  },
  {
    file: 'loans.png',
    route: '/loans',
    ready: 'a[href^="/loans/"]',
  },
  {
    file: 'accounts.png',
    route: '/admin/users',
    ready: 'table tbody tr',
  },
] as const;
