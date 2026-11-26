import { AppConfigError, parseAppConfig } from './app-config';

describe('parseAppConfig', () => {
  const valid = {
    supabaseUrl: 'https://supabase.example.com/',
    supabaseAnonKey: 'public-anon-key',
    publicBaseUrl: 'https://mtg.example.com/',
  };

  it('accepts a valid configuration and strips trailing slashes', () => {
    expect(parseAppConfig(valid)).toEqual({
      supabaseUrl: 'https://supabase.example.com',
      supabaseAnonKey: 'public-anon-key',
      publicBaseUrl: 'https://mtg.example.com',
    });
  });

  it('accepts http for local development', () => {
    const config = parseAppConfig({
      ...valid,
      supabaseUrl: 'http://127.0.0.1:54321',
      publicBaseUrl: 'http://localhost:4200',
    });

    expect(config.supabaseUrl).toBe('http://127.0.0.1:54321');
    expect(config.publicBaseUrl).toBe('http://localhost:4200');
  });

  it('rejects a non-object payload', () => {
    expect(() => parseAppConfig(null)).toThrow(AppConfigError);
    expect(() => parseAppConfig([])).toThrow(AppConfigError);
  });

  it('rejects missing and empty values', () => {
    expect(() => parseAppConfig({ ...valid, supabaseAnonKey: '  ' })).toThrow(
      '"supabaseAnonKey" must be a non-empty string',
    );
    expect(() => parseAppConfig({ ...valid, publicBaseUrl: undefined })).toThrow(
      '"publicBaseUrl" must be a non-empty string',
    );
  });

  it('rejects URLs that are not absolute http(s)', () => {
    expect(() => parseAppConfig({ ...valid, supabaseUrl: 'supabase.example.com' })).toThrow(
      '"supabaseUrl" must be an absolute URL',
    );
    expect(() => parseAppConfig({ ...valid, publicBaseUrl: 'ftp://mtg.example.com' })).toThrow(
      '"publicBaseUrl" must use http or https',
    );
  });
});
