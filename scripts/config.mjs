#!/usr/bin/env node
/**
 * Writes the runtime `public/config.json`.
 *
 *   node scripts/config.mjs ensure  - copy the example when config.json is absent
 *   node scripts/config.mjs local   - write config.json from environment variables
 *
 * The generated file is gitignored. `ensure` keeps `npm start` and `npm run build`
 * working on a fresh clone; `local` is the normal path for local development.
 */
import { access, copyFile, writeFile } from 'node:fs/promises';

const CONFIG_URL = new URL('../public/config.json', import.meta.url);
const EXAMPLE_URL = new URL('../public/config.example.json', import.meta.url);
const mode = process.argv[2] ?? 'ensure';

if (mode === 'ensure') {
  try {
    await access(CONFIG_URL);
  } catch {
    await copyFile(EXAMPLE_URL, CONFIG_URL);
    console.warn(
      'Created public/config.json from config.example.json. Fill it in before signing in.',
    );
  }
} else if (mode === 'local') {
  const config = {
    supabaseUrl: required('SUPABASE_URL'),
    supabaseAnonKey: required('SUPABASE_ANON_KEY'),
    publicBaseUrl: process.env.PUBLIC_BASE_URL?.trim() || 'http://localhost:4200',
  };

  await writeFile(CONFIG_URL, `${JSON.stringify(config, null, 2)}\n`);
  console.log('Wrote public/config.json for local development.');
} else {
  console.error(`Unknown mode "${mode}". Use "ensure" or "local".`);
  process.exitCode = 1;
}

function required(name) {
  const value = process.env[name]?.trim();

  if (!value) {
    console.error(`Missing ${name}. Set it in .env or the environment (see .env.example).`);
    process.exit(1);
  }

  return value;
}
