// Administrator account management without email.
//
// The caller must be signed in and have the Administrator role. Every action runs with the
// service role after that check, so the key never reaches the browser. There is deliberately no
// invite or recovery email: an Administrator sets the password directly (ADR 0008).

import { AuthAdminClient, AuthAdminError, type AuthAdminUser } from '../_shared/auth-admin.ts';
import { errorMessage, jsonResponse, type FetchLike } from '../_shared/http.ts';
import { PostgrestClient, PostgrestError } from '../_shared/postgrest.ts';

export interface AdminUsersHandlerOptions {
  /** Supabase project URL, e.g. http://127.0.0.1:54321 */
  supabaseUrl: string;
  /** Service role key; account administration bypasses RLS with it. */
  serviceRoleKey: string;
  fetchFn?: FetchLike;
  now?: () => number;
}

interface ProfileRow {
  id: string;
  display_name: string | null;
  role: 'administrator' | 'member';
  created_at: string;
}

interface AdminUser {
  id: string;
  email: string | null;
  displayName: string | null;
  role: 'administrator' | 'member';
  disabled: boolean;
  createdAt: string | null;
  lastSignInAt: string | null;
}

interface RequestBody {
  action?: unknown;
  email?: unknown;
  password?: unknown;
  displayName?: unknown;
  userId?: unknown;
  disabled?: unknown;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MIN_PASSWORD_LENGTH = 8;
// GoTrue accepts a Go duration; 100 years effectively disables the account until re-enabled.
const DISABLED_BAN_DURATION = '876000h';
const ENABLED_BAN_DURATION = 'none';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type ParseResult = { ok: true; value: RequestBody } | { ok: false; error: string };

async function readBody(request: Request): Promise<ParseResult> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, error: 'request body must be JSON' };
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'request body must be a JSON object' };
  }

  return { ok: true, value: body as RequestBody };
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function passwordError(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  return null;
}

function isDisabled(user: AuthAdminUser, now: number): boolean {
  if (user.banned_until === null || user.banned_until === undefined) return false;
  const bannedUntil = Date.parse(user.banned_until);
  return Number.isFinite(bannedUntil) && bannedUntil > now;
}

function toAdminUser(user: AuthAdminUser, profile: ProfileRow | undefined, now: number): AdminUser {
  const displayName = profile?.display_name ?? null;
  return {
    id: user.id,
    email: user.email,
    displayName,
    role: profile?.role ?? 'member',
    disabled: isDisabled(user, now),
    createdAt: user.created_at ?? profile?.created_at ?? null,
    lastSignInAt: user.last_sign_in_at ?? null,
  };
}

export function createAdminUsersHandler(
  options: AdminUsersHandlerOptions,
): (request: Request) => Promise<Response> {
  const fetchFn = options.fetchFn ?? fetch;
  const now = options.now ?? (() => Date.now());
  const baseUrl = options.supabaseUrl.replace(/\/+$/, '');
  const postgrest = new PostgrestClient({
    url: baseUrl,
    key: options.serviceRoleKey,
    fetchFn,
  });
  const auth = new AuthAdminClient({
    supabaseUrl: baseUrl,
    serviceRoleKey: options.serviceRoleKey,
    fetchFn,
  });

  const reply = (body: unknown, status = 200): Response => jsonResponse(body, status, CORS_HEADERS);

  type Authorization = { ok: true; id: string } | { ok: false; status: 401 | 403 };

  /** Returns the caller's id only when they are a signed-in Administrator. */
  const authorize = async (request: Request): Promise<Authorization> => {
    const header = request.headers.get('Authorization') ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (match === null) return { ok: false, status: 401 };

    const caller = await auth.getUser(match[1]);
    if (caller === null) return { ok: false, status: 401 };

    const profiles = await postgrest.select<Pick<ProfileRow, 'id' | 'role'>>(
      'profiles',
      `?select=id,role&id=eq.${encodeURIComponent(caller.id)}&limit=1`,
    );
    return profiles[0]?.role === 'administrator'
      ? { ok: true, id: caller.id }
      : { ok: false, status: 403 };
  };

  const list = async (): Promise<AdminUser[]> => {
    const [users, profiles] = await Promise.all([
      auth.listUsers(),
      postgrest.select<ProfileRow>('profiles', '?select=id,display_name,role,created_at'),
    ]);
    const byId = new Map(profiles.map((profile) => [profile.id, profile]));
    const moment = now();

    return users
      .map((user) => toAdminUser(user, byId.get(user.id), moment))
      .sort((left, right) => (left.email ?? '').localeCompare(right.email ?? ''));
  };

  /** Refuses to disable the account that is performing the request or the last Administrator. */
  const ensureCanDisable = async (callerId: string, userId: string): Promise<string | null> => {
    if (callerId === userId) {
      return 'you cannot disable your own account';
    }

    const profiles = await postgrest.select<Pick<ProfileRow, 'id' | 'role'>>(
      'profiles',
      `?select=id,role&id=eq.${encodeURIComponent(userId)}&limit=1`,
    );
    if (profiles[0]?.role !== 'administrator') return null;

    const [users, allProfiles] = await Promise.all([
      auth.listUsers(),
      postgrest.select<Pick<ProfileRow, 'id' | 'role'>>(
        'profiles',
        '?select=id,role&role=eq.administrator',
      ),
    ]);
    const moment = now();
    const enabledAdministrators = allProfiles.filter((profile) => {
      if (profile.id === userId) return false;
      const user = users.find((candidate) => candidate.id === profile.id);
      return user !== undefined && !isDisabled(user, moment);
    });

    return enabledAdministrators.length === 0 ? 'cannot disable the last Administrator' : null;
  };

  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== 'POST') {
      return reply({ error: 'only POST is supported' }, 405);
    }

    const parsed = await readBody(request);
    if (!parsed.ok) return reply({ error: parsed.error }, 400);
    const body = parsed.value;
    const action = readString(body.action);

    try {
      const caller = await authorize(request);
      if (!caller.ok) {
        return reply(
          {
            error:
              caller.status === 401
                ? 'a valid access token is required'
                : 'Administrator access is required',
          },
          caller.status,
        );
      }

      if (action === 'list') {
        return reply({ users: await list() });
      }

      if (action === 'create') {
        const email = readString(body.email).toLowerCase();
        const password = typeof body.password === 'string' ? body.password : '';
        const displayName = readString(body.displayName) || undefined;

        if (!EMAIL.test(email)) return reply({ error: 'a valid email address is required' }, 400);
        const invalidPassword = passwordError(password);
        if (invalidPassword !== null) return reply({ error: invalidPassword }, 400);

        const created = await auth.createUser({ email, password, displayName });
        const profiles = await postgrest.select<ProfileRow>(
          'profiles',
          `?select=id,display_name,role,created_at&id=eq.${encodeURIComponent(created.id)}&limit=1`,
        );

        return reply({ user: toAdminUser(created, profiles[0], now()) }, 201);
      }

      if (action === 'reset-password') {
        const userId = readString(body.userId);
        const password = typeof body.password === 'string' ? body.password : '';

        if (!UUID.test(userId)) return reply({ error: 'a valid userId is required' }, 400);
        const invalidPassword = passwordError(password);
        if (invalidPassword !== null) return reply({ error: invalidPassword }, 400);

        await auth.updateUser(userId, { password });
        return reply({ ok: true });
      }

      if (action === 'set-disabled') {
        const userId = readString(body.userId);
        if (!UUID.test(userId)) return reply({ error: 'a valid userId is required' }, 400);
        if (typeof body.disabled !== 'boolean') {
          return reply({ error: 'disabled must be a boolean' }, 400);
        }

        if (body.disabled) {
          const refusal = await ensureCanDisable(caller.id, userId);
          if (refusal !== null) return reply({ error: refusal }, 400);
        }

        await auth.updateUser(userId, {
          banDuration: body.disabled ? DISABLED_BAN_DURATION : ENABLED_BAN_DURATION,
        });
        return reply({ ok: true });
      }

      return reply({ error: 'unknown action' }, 400);
    } catch (error) {
      if (error instanceof AuthAdminError) {
        return reply({ error: errorMessage(error) }, error.status === 422 ? 400 : 502);
      }
      if (error instanceof PostgrestError) {
        return reply({ error: errorMessage(error) }, 500);
      }
      return reply({ error: errorMessage(error) }, 500);
    }
  };
}
