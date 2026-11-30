export interface NavItem {
  readonly label: string;
  readonly path: string;
  readonly icon: string;
  /** Only show this link to Administrators. The route has its own guard too. */
  readonly administratorOnly?: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: 'lucideLayoutDashboard' },
  { label: 'Search', path: '/search', icon: 'lucideSearch' },
  { label: 'Collection', path: '/collection', icon: 'lucideLibrary' },
  { label: 'Import', path: '/import', icon: 'lucideUpload' },
  { label: 'Decks', path: '/decks', icon: 'lucideLayers' },
  { label: 'Locations', path: '/locations', icon: 'lucideMapPin' },
  { label: 'Loans', path: '/loans', icon: 'lucideHandshake' },
  { label: 'Users', path: '/admin/users', icon: 'lucideUsers', administratorOnly: true },
];
