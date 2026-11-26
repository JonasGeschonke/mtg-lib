import { Injectable, inject } from '@angular/core';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { AppConfigService } from '../runtime-config/app-config.service';

/**
 * Owns the single Supabase client for the browser session.
 *
 * The client is created lazily from runtime configuration so that a failed
 * configuration load can be shown to the operator before anything touches auth.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private readonly _configService = inject(AppConfigService);
  private _client: SupabaseClient | null = null;

  get client(): SupabaseClient {
    if (this._client) {
      return this._client;
    }

    const config = this._configService.config();

    if (!config) {
      throw new Error('Supabase cannot be created before runtime configuration is ready.');
    }

    this._client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });

    return this._client;
  }
}
