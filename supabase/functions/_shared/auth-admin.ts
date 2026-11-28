// Minimal Supabase Auth admin client shared by the bootstrap command and the admin-users
// Edge Function.
//
// It talks to GoTrue's admin API with the service-role key. Callers must therefore run on a
// trusted host: the CLI bootstrap command, or an Edge Function that has already verified that
// the caller is an Administrator. The service-role key never reaches the browser.

import type { FetchLike } from './http.ts';

export class AuthAdminError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AuthAdminError';
    this.status = status;
  }
}

export interface AuthAdminUser {
  readonly id: string;
  readonly email: string | null;
  readonly created_at?: string;
  readonly last_sign_in_at?: string | null;
  readonly banned_until?: string | null;
  readonly user_metadata?: Record<string, unknown>;
}

export interface CreateAuthUserInput {
  readonly email: string;
  readonly password: string;
  readonly emailConfirm?: boolean;
  readonly displayName?: string;
}

export interface UpdateAuthUserInput {
  readonly password?: string;
  /** A GoTrue ban duration such as `876000h`, or `none` to lift a ban. */
  readonly banDuration?: string;
}

export interface AuthAdminOptions {
  /** Supabase project URL, e.g. http://127.0.0.1:54321 */
  readonly supabaseUrl: string;
  /** Service-role key; never an anon or publishable key. */
  readonly serviceRoleKey: string;
  readonly fetchFn?: FetchLike;
}

function errorDetail(body: string): string {
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    for (const key of ['msg', 'message', 'error_description', 'error']) {
      const value = parsed[key];
      if (typeof value === 'string' && value.length > 0) return value;
    }
  } catch {
    // Keep the raw body when GoTrue did not answer with JSON.
  }
  return body.slice(0, 500);
}

export class AuthAdminClient {
  private readonly base: string;
  private readonly serviceRoleKey: string;
  private readonly fetchFn: FetchLike;

  constructor(options: AuthAdminOptions) {
    this.base = `${options.supabaseUrl.replace(/\/+$/, '')}/auth/v1`;
    this.serviceRoleKey = options.serviceRoleKey;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  /** Validates a User access token with the Auth server and returns its id. */
  async getUser(accessToken: string): Promise<AuthAdminUser | null> {
    const response = await this.fetchFn(`${this.base}/user`, {
      headers: {
        apikey: this.serviceRoleKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) return null;
    return (await response.json()) as AuthAdminUser;
  }

  async createUser(input: CreateAuthUserInput): Promise<AuthAdminUser> {
    return this.request<AuthAdminUser>('/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        email: input.email,
        password: input.password,
        email_confirm: input.emailConfirm ?? true,
        user_metadata:
          input.displayName === undefined ? undefined : { display_name: input.displayName },
      }),
    });
  }

  async updateUser(id: string, input: UpdateAuthUserInput): Promise<AuthAdminUser> {
    const body: Record<string, unknown> = {};
    if (input.password !== undefined) body.password = input.password;
    if (input.banDuration !== undefined) body.ban_duration = input.banDuration;

    return this.request<AuthAdminUser>(`/admin/users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }

  async listUsers(): Promise<AuthAdminUser[]> {
    const users: AuthAdminUser[] = [];
    const perPage = 1000;

    for (let page = 1; page <= 100; page += 1) {
      const payload = await this.request<{ users?: AuthAdminUser[]; last_page?: number }>(
        `/admin/users?page=${page}&per_page=${perPage}`,
        { method: 'GET' },
      );
      const batch = payload.users ?? [];
      users.push(...batch);

      if (
        batch.length < perPage ||
        (payload.last_page !== undefined && page >= payload.last_page)
      ) {
        break;
      }
    }

    return users;
  }

  async findUserByEmail(email: string): Promise<AuthAdminUser | null> {
    const wanted = email.trim().toLowerCase();
    const users = await this.listUsers();
    return users.find((user) => user.email?.toLowerCase() === wanted) ?? null;
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const response = await this.fetchFn(`${this.base}${path}`, {
      ...init,
      headers: {
        apikey: this.serviceRoleKey,
        Authorization: `Bearer ${this.serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
    });

    const text = await response.text();
    if (!response.ok) {
      throw new AuthAdminError(
        `Auth admin request failed (${response.status}): ${errorDetail(text)}`,
        response.status,
      );
    }

    return (text === '' ? undefined : JSON.parse(text)) as T;
  }
}
