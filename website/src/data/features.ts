// The single source of truth for the website's feature tour and overview.
//
// Screenshot file names must match scripts/lib/screenshot-specs.ts (except the deployment
// diagram, which is committed by hand). The screenshots test checks that every file exists and
// that the README feature set stays covered.

export interface FeatureScreenshot {
  /** File under website/public/screenshots/. */
  readonly file: string;
  /** Descriptive alt text; never a file name. */
  readonly alt: string;
  /** Diagram assets are not produced by the Playwright capture command. */
  readonly kind?: 'screenshot' | 'diagram';
}

export interface FeatureDocLink {
  readonly label: string;
  /** Absolute URL for external docs, or a site-relative path without the base prefix. */
  readonly href: string;
}

export interface Feature {
  /** Anchor id used by /features/. */
  readonly id: string;
  readonly title: string;
  /** One-sentence value statement for the home page. */
  readonly summary: string;
  /** A short paragraph for the overview page. */
  readonly description: string;
  readonly screenshots: readonly FeatureScreenshot[];
  readonly highlights: readonly string[];
  readonly docs: readonly FeatureDocLink[];
}

const GITHUB = 'https://github.com/JonasGeschonke/mtg-lib';

export const FEATURES: readonly Feature[] = [
  {
    id: 'overview',
    title: 'Dashboard',
    summary:
      'See the size of your Collection, Decks, Locations, and outstanding Loans at a glance.',
    description:
      'The Dashboard is the first page after sign-in. It summarises what you own and what is ' +
      'currently out on loan, so a quick check tells you whether the library is where it should be.',
    screenshots: [
      {
        file: 'dashboard.png',
        alt: 'The Dashboard with cards for Card Copies, Decks, Locations, and active Loans.',
      },
    ],
    highlights: [
      'Live totals for Card Copies, Decks, Locations, and Loans',
      'Outstanding Loans counted separately from returned ones',
      'A refresh action when another User changes the library',
    ],
    docs: [
      { label: 'Features overview', href: 'features/' },
      { label: 'Getting started', href: 'getting-started/' },
    ],
  },
  {
    id: 'collection',
    title: 'Collection',
    summary: 'Track every physical Card Copy, not just a count of card names.',
    description:
      'Each Card Copy records its finish, condition, language, Location, Owner, and Custodian. ' +
      'You can group the Collection by Card, Printing, or Location and open the full Movement ' +
      'history for any copy.',
    screenshots: [
      {
        file: 'collection.png',
        alt: 'The Collection page showing Card Copies grouped by card, with filters for Location, finish, condition, and language.',
      },
    ],
    highlights: [
      'Finish, condition, language, proxy, and purchase details',
      'Owner and Custodian tracked separately from where the copy sits',
      'Append-only Movement history for every move, loan, and return',
    ],
    docs: [
      { label: 'Collection overview', href: 'features/#collection' },
      {
        label: 'Collection internals',
        href: `${GITHUB}/blob/master/docs/development.md#collection-management`,
      },
    ],
  },
  {
    id: 'catalog',
    title: 'Catalog search',
    summary: 'Search a local Scryfall mirror by name, rules text, colour, set, and more.',
    description:
      'The app mirrors Scryfall’s catalog into Supabase, so search is fast and works without ' +
      'calling Scryfall on every keystroke. Card images hotlink from Scryfall’s CDN.',
    screenshots: [
      {
        file: 'catalog-search.png',
        alt: 'Catalog search results for the local demo catalog, with rarity, set, colour, and mana-value filters and owned-copy badges.',
      },
    ],
    highlights: [
      'Name, oracle text, type line, colour identity, mana value, power, and toughness',
      'Set, rarity, keyword, finish, and condition facets',
      'See how many copies you own and jump straight to them',
    ],
    docs: [
      { label: 'Catalog overview', href: 'features/#catalog' },
      {
        label: 'Catalog search internals',
        href: `${GITHUB}/blob/master/docs/development.md#catalog-sync`,
      },
    ],
  },
  {
    id: 'locations',
    title: 'Location tree and QR labels',
    summary: 'Model the real shelves and binders, then print a QR label for each one.',
    description:
      'Locations nest as deep as your storage does, and Decks are leaf Locations. Each node ' +
      'rolls up the Card Copies inside it. A printable A4 or Letter batch links back to the ' +
      'Location after sign-in.',
    screenshots: [
      {
        file: 'locations.png',
        alt: 'The Location tree with nested cases, binders, boxes, and Decks, showing rolled-up Card Copy counts.',
      },
      {
        file: 'qr-labels.png',
        alt: 'The QR Label dialog with a sheet of printable labels for the demo Locations.',
      },
    ],
    highlights: [
      'Nested cases, binders, boxes, shelves, and leaf Decks',
      'Subtree counts and guided moves and deletion',
      'Compact and standard labels as a single file or a batch sheet',
    ],
    docs: [
      { label: 'Locations overview', href: 'features/#locations' },
      {
        label: 'QR label internals',
        href: `${GITHUB}/blob/master/docs/development.md#qr-labels-and-scan-resolution`,
      },
    ],
  },
  {
    id: 'decks',
    title: 'Decks and Commander validation',
    summary: 'Plan a Commander deck, see warnings early, and review it against what you own.',
    description:
      'Decks start as planned slots and become assigned Card Copies when you assemble them. ' +
      'Commander checks cover deck size, singleton, colour identity, pairing, the banned list, ' +
      'and cards already planned in other Decks. Warnings never block saving.',
    screenshots: [
      {
        file: 'deck-detail.png',
        alt: 'A Commander deck page showing planned and assigned slots next to the Commander validation panel.',
      },
      {
        file: 'decks.png',
        alt: 'The Decks list with the demo Commander decks, card counts, and warning counts.',
      },
    ],
    highlights: [
      'Planned and assigned slots side by side',
      'Commander legality warnings that explain how to fix each issue',
      'Decklist review against your Collection and other Decks',
    ],
    docs: [
      { label: 'Decks overview', href: 'features/#decks' },
      {
        label: 'Commander validation internals',
        href: `${GITHUB}/blob/master/docs/development.md#deck-planning-and-commander-validation`,
      },
    ],
  },
  {
    id: 'import',
    title: 'Import',
    summary: 'Bring in a ManaBox export, a mapped CSV, or a plaintext list without duplicates.',
    description:
      'Every import is a reviewed Import Batch keyed by a file fingerprint, so retrying the ' +
      'same file resumes instead of creating duplicate Card Copies. Rows can be remapped or ' +
      'left unresolved and fixed later.',
    screenshots: [
      {
        file: 'import.png',
        alt: 'The Import Collection wizard with file and plaintext options, fallback Location choices, and recent imports.',
      },
    ],
    highlights: [
      'Automatic ManaBox detection and header-mapped CSV',
      'Plaintext lists with quantities, set suffixes, foils, and conditions',
      'Idempotent re-imports and a review step before writing',
    ],
    docs: [
      { label: 'Import overview', href: 'features/#import' },
      {
        label: 'Import pipeline internals',
        href: `${GITHUB}/blob/master/docs/development.md#collection-import`,
      },
    ],
  },
  {
    id: 'loans',
    title: 'Loans',
    summary: 'Lend Card Copies to other Users and keep the audit trail.',
    description:
      'Custody moves to the other User while ownership stays put. Returning a Loan restores ' +
      'custody in the same transaction, and every step lands in the Movement history.',
    screenshots: [
      {
        file: 'loans.png',
        alt: 'The Loans page showing an active Loan from Morgan Keeper to Sam Rivera with two outstanding Card Copies.',
      },
    ],
    highlights: [
      'Active and returned Loans with per-copy state',
      'Borrowed and lent filters for each User',
      'Loan and return Movements linked to the Loan record',
    ],
    docs: [
      { label: 'Loans overview', href: 'features/#loans' },
      {
        label: 'Loan internals',
        href: `${GITHUB}/blob/master/docs/development.md#loans-and-returns-between-users`,
      },
    ],
  },
  {
    id: 'accounts',
    title: 'Accounts and administration',
    summary: 'Email and password sign-in with no SMTP dependency and Administrator-managed users.',
    description:
      'Public sign-up is disabled. The first Administrator is bootstrapped from the command ' +
      'line; after that, Administrators create accounts, reset passwords, and disable access ' +
      'from the Users page.',
    screenshots: [
      {
        file: 'sign-in.png',
        alt: 'The MTG Library sign-in page with email and password fields.',
      },
      {
        file: 'accounts.png',
        alt: 'The Administrator Users page listing the demo Administrator and three member accounts.',
      },
    ],
    highlights: [
      'First-Administrator bootstrap and lockout recovery',
      'Create, disable, and reset accounts without sending email',
      'Role-based access to instance administration',
    ],
    docs: [
      { label: 'Accounts overview', href: 'features/#accounts' },
      {
        label: 'Account management guide',
        href: `${GITHUB}/blob/master/docs/auth.md#manage-accounts`,
      },
    ],
  },
  {
    id: 'deployment',
    title: 'One image, two targets',
    summary: 'Run the same build against self-hosted Supabase or Supabase Cloud.',
    description:
      'Runtime configuration supplies the Supabase URL and anon key, so the container image is ' +
      'not tied to a deployment. The reference stack runs on Docker Compose behind a local DNS ' +
      'name, and the same flow is documented for Supabase Cloud.',
    screenshots: [
      {
        file: 'deployment-targets.svg',
        alt: 'Diagram of one MTG Library container image pointing at either a self-hosted Supabase stack or Supabase Cloud.',
        kind: 'diagram',
      },
    ],
    highlights: [
      'Runtime config.json instead of build-time secrets',
      'Self-hosted Supabase via Docker Compose',
      'The same image on Supabase Cloud and home servers',
    ],
    docs: [
      { label: 'Deployment overview', href: 'features/#deployment' },
      { label: 'Self-hosting guide', href: 'self-hosting/' },
      { label: 'Cloud guide', href: `${GITHUB}/blob/master/docs/cloud.md` },
    ],
  },
];

/** The README feature table must stay covered by the gallery. */
export const README_FEATURES = [
  'collection',
  'catalog',
  'locations',
  'decks',
  'import',
  'loans',
  'accounts',
  'deployment',
] as const;

export const SCREENSHOT_DIR = 'website/public/screenshots';
