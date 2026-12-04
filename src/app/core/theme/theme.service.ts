import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

/** Where the explicit theme choice is remembered between visits. Keep in sync with the pre-boot script in `src/index.html`. */
export const THEME_STORAGE_KEY = 'mtg-lib.theme';

/**
 * Owns the light/dark theme. The first visit follows the system preference;
 * once the user picks a theme it is stored and wins on later visits.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly _document = inject(DOCUMENT);
  private readonly _theme = signal<Theme>('light');
  private readonly _mediaQuery: MediaQueryList | null;
  private _hasExplicitChoice = false;

  readonly theme = this._theme.asReadonly();
  readonly isDark = computed(() => this._theme() === 'dark');

  constructor() {
    this._mediaQuery =
      this._document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)') ?? null;

    const stored = this._storedTheme();
    this._hasExplicitChoice = stored !== null;
    this._commit(stored ?? this._systemTheme());
    this._mediaQuery?.addEventListener('change', this._onSystemThemeChange);
  }

  toggle(): void {
    this.set(this._theme() === 'dark' ? 'light' : 'dark');
  }

  set(theme: Theme): void {
    this._hasExplicitChoice = true;
    this._writeStoredTheme(theme);
    this._commit(theme);
  }

  private _systemTheme(): Theme {
    return this._mediaQuery?.matches ? 'dark' : 'light';
  }

  private _storedTheme(): Theme | null {
    try {
      const stored = this._document.defaultView?.localStorage.getItem(THEME_STORAGE_KEY);
      return stored === 'light' || stored === 'dark' ? stored : null;
    } catch {
      return null;
    }
  }

  private _writeStoredTheme(theme: Theme): void {
    try {
      this._document.defaultView?.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be unavailable (private mode, blocked cookies). The theme
      // still applies for this session; it just will not persist.
    }
  }

  private _apply(theme: Theme): void {
    const root = this._document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
  }

  private _commit(theme: Theme): void {
    this._theme.set(theme);
    this._apply(theme);
  }

  private readonly _onSystemThemeChange = (event: MediaQueryListEvent): void => {
    // An explicit choice wins over system changes, even if storage could not
    // persist it.
    if (this._hasExplicitChoice) {
      return;
    }

    const theme: Theme = event.matches ? 'dark' : 'light';
    this._commit(theme);
  };
}
