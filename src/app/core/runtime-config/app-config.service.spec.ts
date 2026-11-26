import { TestBed } from '@angular/core/testing';
import { AppConfigService } from './app-config.service';

function response(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: () => Promise.resolve(body) } as unknown as Response;
}

describe('AppConfigService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads and validates config.json', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response({
          supabaseUrl: 'https://supabase.example.com',
          supabaseAnonKey: 'anon-key',
          publicBaseUrl: 'https://mtg.example.com',
        }),
      ),
    );

    const service = TestBed.inject(AppConfigService);
    await service.load();

    expect(service.state()).toBe('ready');
    expect(service.config()?.supabaseUrl).toBe('https://supabase.example.com');
  });

  it('reports a missing config.json', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(null, false, 404)));

    const service = TestBed.inject(AppConfigService);
    await service.load();

    expect(service.state()).toBe('error');
    expect(service.error()).toContain('HTTP 404');
  });

  it('reports invalid values without creating a config', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ supabaseUrl: '' })));

    const service = TestBed.inject(AppConfigService);
    await service.load();

    expect(service.state()).toBe('error');
    expect(service.config()).toBeNull();
    expect(service.error()).toContain('supabaseUrl');
  });
});
