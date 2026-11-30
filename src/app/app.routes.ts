import { Routes } from '@angular/router';
import { administratorGuard, authGuard, guestGuard } from './core/auth/auth.guard';
import { AppShell } from './shared/layout/app-shell/app-shell';

export const routes: Routes = [
  {
    path: 'sign-in',
    title: 'Sign in · MTG Library',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/sign-in/sign-in').then((m) => m.SignIn),
  },
  {
    path: 'config-error',
    title: 'Configuration error · MTG Library',
    loadComponent: () => import('./features/config-error/config-error').then((m) => m.ConfigError),
  },
  {
    path: '',
    canActivate: [authGuard],
    component: AppShell,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Dashboard · MTG Library',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'search',
        title: 'Search · MTG Library',
        loadComponent: () => import('./features/search/search').then((m) => m.Search),
      },
      {
        path: 'import',
        title: 'Import · MTG Library',
        loadComponent: () => import('./features/import/import').then((m) => m.ImportPage),
      },
      {
        path: 'collection/:id',
        title: 'Card Copy · MTG Library',
        loadComponent: () =>
          import('./features/collection/copy-detail/copy-detail').then((m) => m.CopyDetailPage),
      },
      {
        path: 'collection',
        title: 'Collection · MTG Library',
        loadComponent: () => import('./features/collection/collection').then((m) => m.Collection),
      },
      {
        path: 'loans/:id',
        title: 'Loan · MTG Library',
        loadComponent: () =>
          import('./features/loans/loan-detail/loan-detail').then((m) => m.LoanDetailPage),
      },
      {
        path: 'loans',
        title: 'Loans · MTG Library',
        loadComponent: () => import('./features/loans/loans').then((m) => m.Loans),
      },
      {
        path: 'decks/:id',
        title: 'Deck · MTG Library',
        loadComponent: () =>
          import('./features/decks/deck-detail/deck-detail').then((m) => m.DeckDetailPage),
      },
      {
        path: 'decks',
        title: 'Decks · MTG Library',
        loadComponent: () => import('./features/decks/decks').then((m) => m.Decks),
      },
      {
        path: 'locations/:id',
        title: 'Location · MTG Library',
        loadComponent: () =>
          import('./features/locations/location-detail/location-detail').then(
            (m) => m.LocationDetailPage,
          ),
      },
      {
        path: 'locations',
        title: 'Locations · MTG Library',
        loadComponent: () => import('./features/locations/locations').then((m) => m.Locations),
      },
      {
        path: 'l/:id',
        title: 'Opening Location · MTG Library',
        loadComponent: () => import('./features/scan/scan-landing').then((m) => m.ScanLanding),
      },
      {
        path: 'admin/users',
        title: 'Users · MTG Library',
        canActivate: [administratorGuard],
        loadComponent: () => import('./features/admin/users/admin-users').then((m) => m.AdminUsers),
      },
      {
        path: '**',
        title: 'Page not found · MTG Library',
        loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
      },
    ],
  },
];
