export interface NavItem {
  readonly label: string;
  readonly path: string;
  readonly icon: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: 'lucideLayoutDashboard' },
  { label: 'Collection', path: '/collection', icon: 'lucideLibrary' },
  { label: 'Decks', path: '/decks', icon: 'lucideLayers' },
  { label: 'Locations', path: '/locations', icon: 'lucideMapPin' },
];
