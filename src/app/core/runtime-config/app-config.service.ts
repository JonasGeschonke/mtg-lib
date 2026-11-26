import { Injectable, computed, signal } from '@angular/core';
import { AppConfig, AppConfigError, parseAppConfig } from './app-config';

export type AppConfigState = 'loading' | 'ready' | 'error';

/**
 * Loads `config.json` once at startup and exposes the result to the app.
 *
 * Loading is performed by an app initializer so the rest of the app can assume
 * the configuration is either ready or failed by the time routes activate.
 */
@Injectable({ providedIn: 'root' })
export class AppConfigService {
  private readonly _state = signal<AppConfigState>('loading');
  private readonly _config = signal<AppConfig | null>(null);
  private readonly _error = signal<string | null>(null);

  readonly state = this._state.asReadonly();
  readonly config = this._config.asReadonly();
  readonly error = this._error.asReadonly();
  readonly isReady = computed(() => this._state() === 'ready' && this._config() !== null);

  async load(): Promise<void> {
    this._state.set('loading');
    this._error.set(null);

    try {
      const response = await fetch(new URL('config.json', document.baseURI), {
        cache: 'no-store',
      });

      if (!response.ok) {
        throw new AppConfigError(`config.json could not be loaded (HTTP ${response.status}).`);
      }

      this._config.set(parseAppConfig(await response.json()));
      this._state.set('ready');
    } catch (error) {
      this._config.set(null);
      this._error.set(
        error instanceof Error ? error.message : 'Runtime configuration could not be loaded.',
      );
      this._state.set('error');
    }
  }
}
