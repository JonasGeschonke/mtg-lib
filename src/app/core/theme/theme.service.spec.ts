import { TestBed } from '@angular/core/testing';
import { THEME_STORAGE_KEY, ThemeService } from './theme.service';

interface SystemPreference {
  readonly query: MediaQueryList;
  setDark(dark: boolean): void;
}

function createSystemPreference(initialDark: boolean): SystemPreference {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const query = {
    matches: initialDark,
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (type: string, listener: (event: MediaQueryListEvent) => void) => {
      if (type === 'change') {
        listeners.add(listener);
      }
    },
    removeEventListener: (type: string, listener: (event: MediaQueryListEvent) => void) => {
      if (type === 'change') {
        listeners.delete(listener);
      }
    },
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => true,
  };

  return {
    query: query as unknown as MediaQueryList,
    setDark(dark: boolean) {
      query.matches = dark;
      for (const listener of listeners) {
        listener({ matches: dark } as MediaQueryListEvent);
      }
    },
  };
}

const originalMatchMedia = window.matchMedia;

function useSystemPreference(preference: SystemPreference): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: () => preference.query,
  });
}

function themeService(): ThemeService {
  return TestBed.inject(ThemeService);
}

describe('ThemeService', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
  });

  it('follows the system preference on a first visit', () => {
    useSystemPreference(createSystemPreference(true));

    const theme = themeService();

    expect(theme.theme()).toBe('dark');
    expect(theme.isDark()).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('uses light when the system preference is light', () => {
    useSystemPreference(createSystemPreference(false));

    const theme = themeService();

    expect(theme.theme()).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('prefers a stored choice over the system preference', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    useSystemPreference(createSystemPreference(true));

    const theme = themeService();

    expect(theme.theme()).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('ignores an unrecognised stored value', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    useSystemPreference(createSystemPreference(true));

    expect(themeService().theme()).toBe('dark');
  });

  it('toggles the theme, persists it, and applies it to the root element', () => {
    useSystemPreference(createSystemPreference(false));
    const theme = themeService();

    theme.toggle();

    expect(theme.theme()).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');

    theme.toggle();

    expect(theme.theme()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('follows system changes until the user chooses a theme', () => {
    const system = createSystemPreference(false);
    useSystemPreference(system);
    const theme = themeService();

    system.setDark(true);

    expect(theme.theme()).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    system.setDark(false);

    expect(theme.theme()).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('stops following system changes after an explicit choice', () => {
    const system = createSystemPreference(true);
    useSystemPreference(system);
    const theme = themeService();

    theme.toggle();
    expect(theme.theme()).toBe('light');

    system.setDark(true);

    expect(theme.theme()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('keeps an explicit choice when storage is unavailable', () => {
    const system = createSystemPreference(true);
    useSystemPreference(system);
    const theme = themeService();
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage is blocked');
    });

    theme.toggle();
    system.setDark(true);

    expect(theme.theme()).toBe('light');
    setItem.mockRestore();
  });
});
