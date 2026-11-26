/**
 * Non-secret settings the browser needs at runtime.
 *
 * These values are read from `config.json` when the app starts so that the same
 * production build can be pointed at different Supabase projects without rebuilding.
 * See ADR 0013 (`docs/adr/0013-interchangeable-supabase-targets.md`).
 */
export interface AppConfig {
  /** Base URL of the Supabase project, e.g. `https://supabase.example.com`. */
  readonly supabaseUrl: string;
  /** Public anon key for the Supabase project. Never a service-role key. */
  readonly supabaseAnonKey: string;
  /** Base URL the app is served from, used to build absolute QR Label URLs. */
  readonly publicBaseUrl: string;
}

export class AppConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppConfigError';
  }
}

/**
 * Validates raw JSON from `config.json` and normalizes trailing slashes.
 *
 * Missing or placeholder values are reported as configuration errors instead of
 * being passed to the Supabase client, where they would fail less clearly.
 */
export function parseAppConfig(raw: unknown): AppConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new AppConfigError('Runtime configuration must be a JSON object.');
  }

  const record = raw as Record<string, unknown>;

  return {
    supabaseUrl: parseHttpUrl(record, 'supabaseUrl'),
    supabaseAnonKey: readString(record, 'supabaseAnonKey'),
    publicBaseUrl: parseHttpUrl(record, 'publicBaseUrl'),
  };
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];

  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppConfigError(`"${key}" must be a non-empty string in config.json.`);
  }

  return value.trim();
}

function parseHttpUrl(record: Record<string, unknown>, key: string): string {
  const value = readString(record, key);
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new AppConfigError(`"${key}" must be an absolute URL in config.json.`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppConfigError(`"${key}" must use http or https.`);
  }

  return url.toString().replace(/\/+$/, '');
}
