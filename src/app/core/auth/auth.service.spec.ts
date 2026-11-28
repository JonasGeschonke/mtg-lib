import { TestBed } from '@angular/core/testing';
import type { Session } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';
import { AuthenticationError, AuthService } from './auth.service';

const session = {
  access_token: 'access-token',
  refresh_token: 'refresh-token',
  expires_in: 3600,
  token_type: 'bearer',
  user: { id: 'user-1', email: 'player@example.com' },
} as unknown as Session;

function createClient(
  profile: { role: string; display_name: string | null } = {
    role: 'member',
    display_name: 'Player',
  },
) {
  const single = vi.fn().mockResolvedValue({ data: profile, error: null });
  const eq = vi.fn().mockReturnValue({ single });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });

  return {
    from,
    auth: {
      getSession: vi.fn(),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
    },
  };
}

function configure(client: ReturnType<typeof createClient>): AuthService {
  TestBed.configureTestingModule({
    providers: [{ provide: SupabaseService, useValue: { client } }],
  });

  return TestBed.inject(AuthService);
}

describe('AuthService', () => {
  it('restores an existing session and exposes the User', async () => {
    const client = createClient();
    client.auth.getSession.mockResolvedValue({ data: { session }, error: null });

    const auth = configure(client);
    await auth.ready();

    expect(auth.isSignedIn()).toBe(true);
    expect(auth.user()?.email).toBe('player@example.com');
  });

  it('treats a failed restore as signed out', async () => {
    const client = createClient();
    client.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: { message: 'nope' },
    });

    const auth = configure(client);
    await auth.ready();

    expect(auth.isSignedIn()).toBe(false);
  });

  it('updates the session immediately after sign-in', async () => {
    const client = createClient();
    client.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    client.auth.signInWithPassword.mockResolvedValue({ data: { session }, error: null });

    const auth = configure(client);
    await auth.ready();
    await auth.signIn('player@example.com', 'password');

    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'player@example.com',
      password: 'password',
    });
    expect(auth.isSignedIn()).toBe(true);
  });

  it('reports sign-in failures as AuthenticationError', async () => {
    const client = createClient();
    client.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    client.auth.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { message: 'Invalid login credentials' },
    });

    const auth = configure(client);
    await auth.ready();

    await expect(auth.signIn('player@example.com', 'wrong')).rejects.toBeInstanceOf(
      AuthenticationError,
    );
    expect(auth.isSignedIn()).toBe(false);
  });

  it('clears the session after sign-out', async () => {
    const client = createClient();
    client.auth.getSession.mockResolvedValue({ data: { session }, error: null });
    client.auth.signOut.mockResolvedValue({ error: null });

    const auth = configure(client);
    await auth.ready();
    await auth.signOut();

    expect(auth.isSignedIn()).toBe(false);
  });

  it('reports sign-out failures as AuthenticationError', async () => {
    const client = createClient();
    client.auth.getSession.mockResolvedValue({ data: { session }, error: null });
    client.auth.signOut.mockResolvedValue({ error: { message: 'offline' } });

    const auth = configure(client);
    await auth.ready();

    await expect(auth.signOut()).rejects.toBeInstanceOf(AuthenticationError);
  });

  it('loads the Administrator role before ready resolves', async () => {
    const client = createClient({ role: 'administrator', display_name: 'Ada' });
    client.auth.getSession.mockResolvedValue({ data: { session }, error: null });

    const auth = configure(client);
    await auth.ready();

    expect(auth.role()).toBe('administrator');
    expect(auth.isAdministrator()).toBe(true);
    expect(auth.displayName()).toBe('Ada');
  });

  it('treats a missing profile as a non-administrator', async () => {
    const client = createClient();
    client.auth.getSession.mockResolvedValue({ data: { session }, error: null });
    client
      .from()
      .select()
      .eq()
      .single.mockResolvedValue({
        data: null,
        error: { message: 'not found' },
      });

    const auth = configure(client);
    await auth.ready();

    expect(auth.isSignedIn()).toBe(true);
    expect(auth.isAdministrator()).toBe(false);
  });
});
