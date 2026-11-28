import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../supabase/supabase.service';

export type AdminUserRole = 'administrator' | 'member';

export interface AdminUser {
  readonly id: string;
  readonly email: string | null;
  readonly displayName: string | null;
  readonly role: AdminUserRole;
  readonly disabled: boolean;
  readonly createdAt: string | null;
  readonly lastSignInAt: string | null;
}

export interface CreateAdminUser {
  readonly email: string;
  readonly password: string;
  readonly displayName?: string;
}

type AdminAction =
  | { action: 'list' }
  | { action: 'create'; email: string; password: string; displayName?: string }
  | { action: 'reset-password'; userId: string; password: string }
  | { action: 'set-disabled'; userId: string; disabled: boolean };

/**
 * Talks to the `admin-users` Edge Function.
 *
 * Authorization happens on the server with the caller's access token; the browser never sees a
 * service-role key and never reads credentials directly.
 */
@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly _client = inject(SupabaseService).client;

  async listUsers(): Promise<AdminUser[]> {
    const response = await this._invoke<{ users: AdminUser[] }>({ action: 'list' });
    return response.users;
  }

  async createUser(input: CreateAdminUser): Promise<AdminUser> {
    const response = await this._invoke<{ user: AdminUser }>({
      action: 'create',
      email: input.email,
      password: input.password,
      displayName: input.displayName,
    });
    return response.user;
  }

  async resetPassword(userId: string, password: string): Promise<void> {
    await this._invoke<{ ok: true }>({ action: 'reset-password', userId, password });
  }

  async setDisabled(userId: string, disabled: boolean): Promise<void> {
    await this._invoke<{ ok: true }>({ action: 'set-disabled', userId, disabled });
  }

  private async _invoke<T>(body: AdminAction): Promise<T> {
    const { data, error } = await this._client.functions.invoke<T>('admin-users', { body });

    if (error !== null) {
      throw new Error(await describeFunctionError(error));
    }

    if (data === null) {
      throw new Error('The account service returned no data.');
    }

    return data;
  }
}

/** Unwraps the function's `{ error }` body from supabase-js's FunctionsHttpError. */
async function describeFunctionError(error: unknown): Promise<string> {
  if (typeof error === 'object' && error !== null && 'context' in error) {
    const context = (error as { context?: unknown }).context;

    if (context instanceof Response) {
      try {
        const body = (await context.clone().json()) as { error?: unknown };
        if (typeof body.error === 'string' && body.error.length > 0) {
          return body.error;
        }
      } catch {
        // Fall through to the generic message below.
      }
    }
  }

  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  return 'The account service could not complete the request.';
}
