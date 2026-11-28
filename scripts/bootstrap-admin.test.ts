import { describe, expect, test } from 'bun:test';

import type { FetchLike } from '../supabase/functions/_shared/http.ts';
import { bootstrapAdministrator, BootstrapError } from './lib/bootstrap-admin.ts';

const SUPABASE_URL = 'http://localhost:54321';
const PASSWORD = 'correct-horse-battery';

interface FakeApi {
  administrators: { id: string }[];
  authUsers: Record<string, unknown>[];
  profiles: Record<string, unknown>[];
  createStatus?: number;
  updateCalls: { id: string; body: Record<string, unknown> }[];
  insertedProfiles: Record<string, unknown>[];
}

function fakeApi(overrides: Partial<FakeApi> = {}): { api: FakeApi; fetchFn: FetchLike } {
  const api: FakeApi = {
    administrators: [],
    authUsers: [],
    profiles: [],
    updateCalls: [],
    insertedProfiles: [],
    ...overrides,
  };

  const fetchFn: FetchLike = async (input, init) => {
    const url = new URL(input);
    const method = init?.method ?? 'GET';

    if (url.pathname === '/rest/v1/profiles') {
      if (method === 'PATCH') {
        const id = url.searchParams.get('id')?.replace('eq.', '') ?? '';
        const patch = JSON.parse(String(init?.body)) as Record<string, unknown>;
        api.updateCalls.push({ id, body: patch });
        const profile = api.profiles.find((candidate) => candidate.id === id);
        if (profile) Object.assign(profile, patch);
        return new Response(null, { status: 204 });
      }

      if (method === 'POST') {
        const row = JSON.parse(String(init?.body)) as Record<string, unknown>;
        api.insertedProfiles.push(row);
        api.profiles.push(row);
        return Response.json([row], { status: 201 });
      }

      const role = url.searchParams.get('role');
      const id = url.searchParams.get('id')?.replace('eq.', '');
      let rows = api.profiles;
      if (role === 'eq.administrator') rows = rows.filter((row) => row.role === 'administrator');
      if (id !== undefined) rows = rows.filter((row) => row.id === id);
      return Response.json(rows);
    }

    if (url.pathname === '/auth/v1/admin/users' && method === 'POST') {
      if (api.createStatus !== undefined) {
        return Response.json(
          { msg: 'A user with this email address has already been registered' },
          { status: api.createStatus },
        );
      }
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      const user = {
        id: '11111111-1111-4111-8111-111111111111',
        email: body.email,
        created_at: '2026-11-28T00:00:00.000Z',
      };
      api.authUsers.push(user);
      api.profiles.push({ id: user.id, display_name: null, role: 'member' });
      return Response.json(user, { status: 200 });
    }

    if (url.pathname === '/auth/v1/admin/users' && method === 'GET') {
      return Response.json({ users: api.authUsers, last_page: 1 });
    }

    if (url.pathname.startsWith('/auth/v1/admin/users/') && method === 'PUT') {
      const id = decodeURIComponent(url.pathname.split('/').pop() ?? '');
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      api.updateCalls.push({ id, body });
      const user = api.authUsers.find((candidate) => candidate.id === id) ?? { id };
      return Response.json(user);
    }

    return new Response(`unhandled ${method} ${input}`, { status: 500 });
  };

  return { api, fetchFn };
}

function run(api: FakeApi, fetchFn: FetchLike) {
  return bootstrapAdministrator({
    supabaseUrl: SUPABASE_URL,
    serviceRoleKey: 'service-role-key',
    email: 'Admin@Example.com',
    password: PASSWORD,
    fetchFn,
  });
}

describe('bootstrapAdministrator', () => {
  test('creates an Auth User and promotes the profile to Administrator', async () => {
    const { api, fetchFn } = fakeApi();

    const result = await run(api, fetchFn);

    expect(result.email).toBe('admin@example.com');
    expect(result.created).toBe(true);
    expect(api.updateCalls).toContainEqual({
      id: '11111111-1111-4111-8111-111111111111',
      body: { role: 'administrator' },
    });
    expect(api.profiles[0]?.role).toBe('administrator');
  });

  test('refuses to run when an Administrator already exists', async () => {
    const { api, fetchFn } = fakeApi({ administrators: [{ id: 'existing-admin' }] });
    api.profiles.push({ id: 'existing-admin', role: 'administrator' });

    await expect(run(api, fetchFn)).rejects.toBeInstanceOf(BootstrapError);
    expect(api.authUsers).toHaveLength(0);
  });

  test('can recover a locked-out instance with force', async () => {
    const { api, fetchFn } = fakeApi({ administrators: [{ id: 'existing-admin' }] });
    api.profiles.push({ id: 'existing-admin', role: 'administrator' });

    await bootstrapAdministrator({
      supabaseUrl: SUPABASE_URL,
      serviceRoleKey: 'service-role-key',
      email: 'admin@example.com',
      password: PASSWORD,
      force: true,
      fetchFn,
    });

    expect(api.authUsers).toHaveLength(1);
  });

  test('recovers an existing account whose profile was not promoted yet', async () => {
    const { api, fetchFn } = fakeApi({ createStatus: 422 });
    api.authUsers.push({ id: 'user-1', email: 'admin@example.com' });
    api.profiles.push({ id: 'user-1', display_name: null, role: 'member' });

    const result = await run(api, fetchFn);

    expect(result.created).toBe(false);
    expect(api.updateCalls).toContainEqual({ id: 'user-1', body: { password: PASSWORD } });
    expect(api.profiles[0]?.role).toBe('administrator');
  });

  test('promotes an existing account without changing its password when none is supplied', async () => {
    const { api, fetchFn } = fakeApi();
    api.authUsers.push({ id: 'user-1', email: 'admin@example.com' });
    api.profiles.push({ id: 'user-1', display_name: null, role: 'member' });

    const result = await bootstrapAdministrator({
      supabaseUrl: SUPABASE_URL,
      serviceRoleKey: 'service-role-key',
      email: 'admin@example.com',
      fetchFn,
    });

    expect(result.created).toBe(false);
    expect(api.updateCalls).toContainEqual({
      id: 'user-1',
      body: { role: 'administrator' },
    });
    expect(api.updateCalls.some((call) => 'password' in call.body)).toBe(false);
    expect(api.profiles[0]?.role).toBe('administrator');
  });

  test('requires a password when the account does not exist yet', async () => {
    const { api, fetchFn } = fakeApi();

    await expect(
      bootstrapAdministrator({
        supabaseUrl: SUPABASE_URL,
        serviceRoleKey: 'service-role-key',
        email: 'admin@example.com',
        fetchFn,
      }),
    ).rejects.toBeInstanceOf(BootstrapError);
    expect(api.authUsers).toHaveLength(0);
  });

  test('rejects a password shorter than the minimum', async () => {
    const { fetchFn } = fakeApi();

    await expect(
      bootstrapAdministrator({
        supabaseUrl: SUPABASE_URL,
        serviceRoleKey: 'service-role-key',
        email: 'admin@example.com',
        password: 'short',
        fetchFn,
      }),
    ).rejects.toBeInstanceOf(BootstrapError);
  });
});
