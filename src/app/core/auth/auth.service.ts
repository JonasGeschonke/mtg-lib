import { Injectable, computed, inject, signal } from '@angular/core';
import type { Session, User } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';

export class AuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthenticationError';
  }
}

export type UserRole = 'administrator' | 'member';

interface Profile {
  readonly role: UserRole;
  readonly display_name: string | null;
}

/**
 * Session state for the signed-in User.
 *
 * Components read signals; route guards await `ready()` before deciding whether
 * a session exists, which avoids redirecting during the initial session restore.
 * `ready()` also waits for the profile so the Administrator guard can trust the
 * role on the first navigation.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly _supabase = inject(SupabaseService);
  private readonly _client = this._supabase.client;

  private readonly _session = signal<Session | null>(null);
  private readonly _initialized = signal(false);
  private readonly _role = signal<UserRole | null>(null);
  private readonly _displayName = signal<string | null>(null);
  private readonly _ready: Promise<void>;

  readonly session = this._session.asReadonly();
  readonly initialized = this._initialized.asReadonly();
  readonly user = computed<User | null>(() => this._session()?.user ?? null);
  readonly isSignedIn = computed(() => this._session() !== null);
  readonly role = this._role.asReadonly();
  readonly displayName = this._displayName.asReadonly();
  readonly isAdministrator = computed(() => this._role() === 'administrator');

  constructor() {
    this._ready = this.restoreSession();

    this._client.auth.onAuthStateChange((_event, session) => {
      this._session.set(session);
      this._initialized.set(true);
      void this.loadProfile(session?.user.id ?? null);
    });
  }

  /** Resolves after the initial session restore and profile load have finished. */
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
    await this.loadProfile(data.session?.user.id ?? null);
  }

  async signOut(): Promise<void> {
    const { error } = await this._client.auth.signOut();

    if (error) {
      throw new AuthenticationError(error.message);
    }

    // Clear immediately so navigation to the sign-in route is not bounced back
    // to the Dashboard by the guest guard before the auth-state callback runs.
    this._session.set(null);
    this._role.set(null);
    this._displayName.set(null);
  }

  private async restoreSession(): Promise<void> {
    try {
      const { data, error } = await this._client.auth.getSession();

      if (error) {
        throw new AuthenticationError(error.message);
      }

      this._session.set(data.session);
      await this.loadProfile(data.session?.user.id ?? null);
    } catch {
      // A failed restore behaves like a signed-out session. The sign-in page
      // reports connection problems when the User tries to sign in.
      this._session.set(null);
      this._role.set(null);
      this._displayName.set(null);
    } finally {
      this._initialized.set(true);
    }
  }

  /**
   * Reads the public profile for the signed-in User. A missing profile is not a
   * sign-in failure; it just leaves the User without Administrator rights.
   */
  private async loadProfile(userId: string | null): Promise<void> {
    if (userId === null) {
      this._role.set(null);
      this._displayName.set(null);
      return;
    }

    const { data, error } = await this._client
      .from('profiles')
      .select('role, display_name')
      .eq('id', userId)
      .single<Profile>();

    // A sign-out or account switch may have happened while the profile was loading.
    if (this._session()?.user.id !== userId) return;

    if (error !== null) {
      this._role.set(null);
      this._displayName.set(null);
      return;
    }

    this._role.set(data.role);
    this._displayName.set(data.display_name);
  }
}
