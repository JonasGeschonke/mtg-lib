// Creates the first Administrator for an instance.
//
// Public signup is disabled (ADR 0008), so a fresh instance starts with no way in. This command
// uses the service-role key to create one Auth User and promote their profile. It refuses to run
// once an Administrator exists so it cannot be used to escalate an existing account.

import {
  AuthAdminClient,
  AuthAdminError,
  type AuthAdminUser,
} from '../../supabase/functions/_shared/auth-admin.ts';
import type { FetchLike } from '../../supabase/functions/_shared/http.ts';
import { PostgrestClient } from '../../supabase/functions/_shared/postgrest.ts';

export interface BootstrapAdminOptions {
  readonly supabaseUrl: string;
  readonly serviceRoleKey: string;
  readonly email: string;
  /** Required for a new account. Omit to promote an existing account without changing its password. */
  readonly password?: string;
  readonly displayName?: string;
  /** Reset the supplied account even when an Administrator already exists (lockout recovery). */
  readonly force?: boolean;
  readonly fetchFn?: FetchLike;
}

export interface BootstrapAdminResult {
  readonly id: string;
  readonly email: string;
  readonly created: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_BOOTSTRAP_PASSWORD_LENGTH = 8;

export class BootstrapError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BootstrapError';
  }
}

export async function bootstrapAdministrator(
  options: BootstrapAdminOptions,
): Promise<BootstrapAdminResult> {
  const email = options.email.trim().toLowerCase();
  if (!EMAIL.test(email)) {
    throw new BootstrapError('BOOTSTRAP_ADMIN_EMAIL must be a valid email address');
  }
  if (options.password !== undefined && options.password.length < MIN_BOOTSTRAP_PASSWORD_LENGTH) {
    throw new BootstrapError(
      `BOOTSTRAP_ADMIN_PASSWORD must be at least ${MIN_BOOTSTRAP_PASSWORD_LENGTH} characters`,
    );
  }

  const baseUrl = options.supabaseUrl.replace(/\/+$/, '');
  const postgrest = new PostgrestClient({
    url: baseUrl,
    key: options.serviceRoleKey,
    fetchFn: options.fetchFn,
  });
  const auth = new AuthAdminClient({
    supabaseUrl: baseUrl,
    serviceRoleKey: options.serviceRoleKey,
    fetchFn: options.fetchFn,
  });

  const existingAdministrators = await postgrest.select<{ id: string }>(
    'profiles',
    '?select=id&role=eq.administrator&limit=1',
  );
  if (!options.force && existingAdministrators.length > 0) {
    throw new BootstrapError(
      'An Administrator already exists. Sign in as that Administrator to create more accounts, ' +
        'or rerun with --force to reset this account (lockout recovery).',
    );
  }

  let user: AuthAdminUser;
  let created = true;

  if (options.password === undefined) {
    // Without a password the only safe action is promoting an account that already exists.
    const existing = await auth.findUserByEmail(email);
    if (existing === null) {
      throw new BootstrapError(
        'a password is required to create a new Administrator (BOOTSTRAP_ADMIN_PASSWORD or --password)',
      );
    }
    user = existing;
    created = false;
  } else {
    try {
      user = await auth.createUser({
        email,
        password: options.password,
        displayName: options.displayName,
      });
    } catch (error) {
      // Re-running the command, or reusing an existing account, should recover instead of
      // leaving the instance without an Administrator. The operator already supplied the
      // service-role key, so resetting that account's password is intended.
      if (!(error instanceof AuthAdminError) || !isAlreadyRegistered(error)) throw error;

      const existing = await auth.findUserByEmail(email);
      if (existing === null) throw error;

      user = await auth.updateUser(existing.id, { password: options.password });
      created = false;
    }
  }

  const profiles = await postgrest.select<{ id: string }>(
    'profiles',
    `?select=id&id=eq.${encodeURIComponent(user.id)}&limit=1`,
  );

  if (profiles.length === 0) {
    await postgrest.insert('profiles', {
      id: user.id,
      display_name: options.displayName ?? null,
      role: 'administrator',
    });
  } else {
    await postgrest.update('profiles', `?id=eq.${encodeURIComponent(user.id)}`, {
      role: 'administrator',
    });
  }

  const promoted = await postgrest.select<{ role: string }>(
    'profiles',
    `?select=role&id=eq.${encodeURIComponent(user.id)}&limit=1`,
  );
  if (promoted[0]?.role !== 'administrator') {
    throw new BootstrapError('the Administrator profile was written but could not be verified');
  }

  return { id: user.id, email: user.email ?? email, created };
}

function isAlreadyRegistered(error: AuthAdminError): boolean {
  if (error.status !== 409 && error.status !== 422) return false;
  return /already|registered|exists/i.test(error.message);
}
