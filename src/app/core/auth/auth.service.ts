import { Injectable, computed, inject, signal } from '@angular/core';
import type { Session, User } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';

export class AuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthenticationError';
  }
}

/**
 * Session state for the signed-in User.
 *
 * Components read signals; route guards await `ready()` before deciding whether
 * a session exists, which avoids redirecting during the initial session restore.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly _supabase = inject(SupabaseService);
  private readonly _client = this._supabase.client;

  private readonly _session = signal<Session | null>(null);
  private readonly _initialized = signal(false);
  private readonly _ready: Promise<void>;

  readonly session = this._session.asReadonly();
  readonly initialized = this._initialized.asReadonly();
  readonly user = computed<User | null>(() => this._session()?.user ?? null);
  readonly isSignedIn = computed(() => this._session() !== null);

  constructor() {
    this._ready = this.restoreSession();

    this._client.auth.onAuthStateChange((_event, session) => {
      this._session.set(session);
      this._initialized.set(true);
    });
  }

  /** Resolves after the initial session restore has finished. */
  ready(): Promise<void> {
    return this._ready;
  }

  async signIn(email: string, password: string): Promise<void> {
    const { data, error } = await this._client.auth.signInWithPassword({ email, password });

    if (error) {
      throw new AuthenticationError(error.message);
    }

    // Reflecting the session immediately keeps the next guarded navigation from
    // racing the auth-state callback.
    this._session.set(data.session);
    this._initialized.set(true);
  }

  async signOut(): Promise<void> {
    const { error } = await this._client.auth.signOut();

    if (error) {
      throw new AuthenticationError(error.message);
    }

    // Clear immediately so navigation to the sign-in route is not bounced back
    // to the Dashboard by the guest guard before the auth-state callback runs.
    this._session.set(null);
  }

  private async restoreSession(): Promise<void> {
    try {
      const { data, error } = await this._client.auth.getSession();

      if (error) {
        throw new AuthenticationError(error.message);
      }

      this._session.set(data.session);
    } catch {
      // A failed restore behaves like a signed-out session. The sign-in page
      // reports connection problems when the User tries to sign in.
      this._session.set(null);
    } finally {
      this._initialized.set(true);
    }
  }
}
