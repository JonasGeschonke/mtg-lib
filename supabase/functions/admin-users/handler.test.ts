import { describe, expect, test } from 'bun:test';

import type { FetchLike } from '../_shared/http.ts';
import { createAdminUsersHandler } from './handler.ts';

const SUPABASE_URL = 'http://localhost:54321';
const TOKEN = 'admin-token';
const ADMIN_ID = '00000000-0000-4000-8000-00000000000c';
const MEMBER_ID = '00000000-0000-4000-8000-00000000000a';

interface FakeApi {
  callerRole: 'administrator' | 'member';
  authUsers: Record<string, unknown>[];
  profiles: Record<string, unknown>[];
  authUpdates: { id: string; body: Record<string, unknown> }[];
}

function fakeApi(overrides: Partial<FakeApi> = {}): { api: FakeApi; fetchFn: FetchLike } {
  const api: FakeApi = {
    callerRole: 'administrator',
    authUsers: [
      {
        id: ADMIN_ID,
        email: 'admin@example.com',
        created_at: '2026-11-01T00:00:00.000Z',
        last_sign_in_at: '2026-11-28T00:00:00.000Z',
        banned_until: null,
      },
      {
        id: MEMBER_ID,
        email: 'member@example.com',
        created_at: '2026-11-02T00:00:00.000Z',
        last_sign_in_at: null,
        banned_until: null,
      },
    ],
    profiles: [
      { id: ADMIN_ID, display_name: 'Ada', role: 'administrator', created_at: '2026-11-01' },
      { id: MEMBER_ID, display_name: 'Bob', role: 'member', created_at: '2026-11-02' },
    ],
    authUpdates: [],
    ...overrides,
  };

  const fetchFn: FetchLike = async (input, init) => {
    const url = new URL(input);
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;

    if (url.pathname === '/auth/v1/user') {
      if (headers.Authorization !== `Bearer ${TOKEN}`) {
        return Response.json({ msg: 'invalid token' }, { status: 401 });
      }
      return Response.json({ id: ADMIN_ID });
    }

    if (url.pathname === '/rest/v1/profiles') {
      const id = url.searchParams.get('id')?.replace('eq.', '');
      const role = url.searchParams.get('role')?.replace('eq.', '');
      let rows = api.profiles;
      if (id !== undefined) rows = rows.filter((profile) => profile.id === id);
      if (role !== undefined) rows = rows.filter((profile) => profile.role === role);
      if (id === ADMIN_ID) {
        rows = rows.map((profile) => ({ ...profile, role: api.callerRole }));
      }
      return Response.json(rows);
    }

    if (url.pathname === '/auth/v1/admin/users' && method === 'GET') {
      return Response.json({ users: api.authUsers, last_page: 1 });
    }

    if (url.pathname === '/auth/v1/admin/users' && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      const user = {
        id: '11111111-1111-4111-8111-111111111111',
        email: body.email,
        created_at: '2026-11-28T00:00:00.000Z',
        last_sign_in_at: null,
        banned_until: null,
      };
      api.authUsers.push(user);
      api.profiles.push({
        id: user.id,
        display_name: null,
        role: 'member',
        created_at: user.created_at,
      });
      return Response.json(user);
    }

    if (url.pathname.startsWith('/auth/v1/admin/users/') && method === 'PUT') {
      const id = decodeURIComponent(url.pathname.split('/').pop() ?? '');
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      api.authUpdates.push({ id, body });
      const user = api.authUsers.find((candidate) => candidate.id === id) ?? { id };
      return Response.json(user);
    }

    return new Response(`unhandled ${method} ${input}`, { status: 500 });
  };

  return { api, fetchFn };
}

function handlerFor(api: FakeApi, fetchFn: FetchLike) {
  return createAdminUsersHandler({
    supabaseUrl: SUPABASE_URL,
    serviceRoleKey: 'service-role-key',
    fetchFn,
    now: () => Date.parse('2026-11-28T12:00:00.000Z'),
  });
}

function request(body: unknown, options: { token?: string | null; method?: string } = {}): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token !== null) headers.Authorization = `Bearer ${options.token ?? TOKEN}`;
  return new Request(`${SUPABASE_URL}/functions/v1/admin-users`, {
    method: options.method ?? 'POST',
    headers,
    body: options.method === 'GET' ? undefined : JSON.stringify(body),
  });
}

describe('admin-users handler', () => {
  test('answers CORS preflight requests', async () => {
    const { api, fetchFn } = fakeApi();
    const response = await handlerFor(api, fetchFn)(request(null, { method: 'OPTIONS' }));
    expect(response.status).toBe(204);
  });

  test('rejects requests without a token', async () => {
    const { api, fetchFn } = fakeApi();
    const response = await handlerFor(api, fetchFn)(request({ action: 'list' }, { token: null }));
    expect(response.status).toBe(401);
  });

  test('rejects a signed-in member', async () => {
    const { api, fetchFn } = fakeApi({ callerRole: 'member' });
    const response = await handlerFor(api, fetchFn)(request({ action: 'list' }));
    expect(response.status).toBe(403);
  });

  test('lists Users with role, status, and profile details', async () => {
    const { api, fetchFn } = fakeApi();
    api.authUsers[1].banned_until = '2126-01-01T00:00:00.000Z';

    const response = await handlerFor(api, fetchFn)(request({ action: 'list' }));
    const body = (await response.json()) as { users: Record<string, unknown>[] };

    expect(response.status).toBe(200);
    expect(body.users.map((user) => user.email)).toEqual([
      'admin@example.com',
      'member@example.com',
    ]);
    expect(body.users[1].disabled).toBe(true);
    expect(body.users[0]).toMatchObject({ displayName: 'Ada', role: 'administrator' });
  });

  test('creates a confirmed User without sending email', async () => {
    const { api, fetchFn } = fakeApi();
    const response = await handlerFor(
      api,
      fetchFn,
    )(
      request({
        action: 'create',
        email: 'new@example.com',
        password: 'a-long-password',
        displayName: 'New Player',
      }),
    );
    const body = (await response.json()) as { user: Record<string, unknown> };

    expect(response.status).toBe(201);
    expect(body.user).toMatchObject({ email: 'new@example.com', role: 'member', disabled: false });
    expect(api.authUsers).toHaveLength(3);
  });

  test('validates the email and password when creating a User', async () => {
    const { api, fetchFn } = fakeApi();
    const handler = handlerFor(api, fetchFn);

    expect(
      (await handler(request({ action: 'create', email: 'nope', password: 'long-enough' }))).status,
    ).toBe(400);
    expect(
      (await handler(request({ action: 'create', email: 'a@b.co', password: 'short' }))).status,
    ).toBe(400);
  });

  test('resets a password directly', async () => {
    const { api, fetchFn } = fakeApi();
    const response = await handlerFor(
      api,
      fetchFn,
    )(request({ action: 'reset-password', userId: MEMBER_ID, password: 'new-long-password' }));

    expect(response.status).toBe(200);
    expect(api.authUpdates).toEqual([{ id: MEMBER_ID, body: { password: 'new-long-password' } }]);
  });

  test('disables and re-enables a User', async () => {
    const { api, fetchFn } = fakeApi();
    const handler = handlerFor(api, fetchFn);

    expect(
      (await handler(request({ action: 'set-disabled', userId: MEMBER_ID, disabled: true })))
        .status,
    ).toBe(200);
    expect(
      (await handler(request({ action: 'set-disabled', userId: MEMBER_ID, disabled: false })))
        .status,
    ).toBe(200);
    expect(api.authUpdates).toEqual([
      { id: MEMBER_ID, body: { ban_duration: '876000h' } },
      { id: MEMBER_ID, body: { ban_duration: 'none' } },
    ]);
  });

  test('refuses to disable the caller', async () => {
    const { api, fetchFn } = fakeApi();
    const response = await handlerFor(
      api,
      fetchFn,
    )(request({ action: 'set-disabled', userId: ADMIN_ID, disabled: true }));

    expect(response.status).toBe(400);
    expect(api.authUpdates).toEqual([]);
  });

  test('allows disabling another Administrator because the caller remains', async () => {
    const { api, fetchFn } = fakeApi();
    const secondAdminId = '22222222-2222-4222-8222-222222222222';
    api.profiles.push({ id: secondAdminId, role: 'administrator' });
    api.authUsers.push({
      id: secondAdminId,
      email: 'second@example.com',
      banned_until: null,
    });

    const response = await handlerFor(
      api,
      fetchFn,
    )(request({ action: 'set-disabled', userId: secondAdminId, disabled: true }));

    expect(response.status).toBe(200);
    expect(api.authUpdates).toEqual([{ id: secondAdminId, body: { ban_duration: '876000h' } }]);
  });
});
