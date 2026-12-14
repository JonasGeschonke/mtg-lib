#!/usr/bin/env bun
// Captures the feature-gallery screenshots from a disposable local instance.
//
//   bun run screenshots
//   bun run screenshots --skip-build --skip-seed   # reuse a running build and existing demo data
//
// The command seeds deterministic demo data, builds the Angular app, serves the static build with
// a demo `config.json`, signs in as the demo Administrator, and writes stable PNGs into
// `website/public/screenshots/`. It fails loudly when Supabase, the seed, the build, or Playwright
// is unavailable. The committed PNGs let ordinary website builds run without any of this.

import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, type Locator, type Page } from 'playwright';
import {
  DEMO_ADMIN_EMAIL,
  DEMO_ADMIN_PASSWORD,
  assertSupabaseReachable,
  resolveSupabaseCredentials,
  seedDemoData,
} from './lib/demo-seed.ts';
import { SCREENSHOTS, type ScreenshotSpec } from './lib/screenshot-specs.ts';

const ROOT = resolve(import.meta.dir, '..');
const BUILD_DIR = resolve(ROOT, 'dist/mtg-lib/browser');
const OUT_DIR = resolve(ROOT, 'website/public/screenshots');
const DEFAULT_PORT = 4173;
const VIEWPORT = { width: 1440, height: 900 } as const;
const THEME_KEY = 'mtg-lib.theme';

const USAGE = `Usage: bun run screenshots [options]

  --skip-seed          use the demo data already in the local database
  --skip-build         serve the existing dist/mtg-lib/browser build
  --app-url <url>      capture against an already-running app (skips build and server)
  --port <n>           port for the local preview server (default ${DEFAULT_PORT})
  --out <dir>          screenshot output directory (default website/public/screenshots)
  --help               show this message

Environment:
  SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
    Optional for a local stack; read from \`bunx supabase@3 status -o env\` when unset.
  SITE_URL, SITE_BASE  Only used by the website build; unrelated to screenshots.`;

interface Options {
  readonly skipSeed: boolean;
  readonly skipBuild: boolean;
  readonly appUrl: string | null;
  readonly port: number;
  readonly outDir: string;
}

function parseOptions(args: readonly string[]): Options {
  let skipSeed = false;
  let skipBuild = false;
  let appUrl: string | null = null;
  let port = DEFAULT_PORT;
  let outDir = OUT_DIR;

  for (let index = 0; index < args.length; index += 1) {
    switch (args[index]) {
      case '--skip-seed':
        skipSeed = true;
        break;
      case '--skip-build':
        skipBuild = true;
        break;
      case '--app-url': {
        const value = args[++index];
        if (value === undefined) throw new Error('--app-url needs a URL');
        appUrl = value.replace(/\/+$/, '');
        break;
      }
      case '--port': {
        const value = Number(args[++index]);
        if (!Number.isInteger(value) || value < 1 || value > 65535) {
          throw new Error('--port expects an integer between 1 and 65535');
        }
        port = value;
        break;
      }
      case '--out': {
        const value = args[++index];
        if (value === undefined) throw new Error('--out needs a directory');
        outDir = resolve(process.cwd(), value);
        break;
      }
      case '--help':
      case '-h':
        console.log(USAGE);
        process.exit(0);
        break;
      default:
        throw new Error(`unknown argument "${args[index]}"\n\n${USAGE}`);
    }
  }

  if (appUrl !== null && (skipBuild || port !== DEFAULT_PORT)) {
    throw new Error('--app-url cannot be combined with --skip-build or --port');
  }

  return { skipSeed, skipBuild, appUrl, port, outDir };
}

async function run(command: readonly string[], label: string): Promise<void> {
  console.log(`[screenshots] ${label}`);
  const proc = Bun.spawn([...command], {
    cwd: ROOT,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    throw new Error(`${label} failed (exit ${exitCode})`);
  }
}

/** Serves the built app with a demo runtime config and SPA fallback. */
function startPreviewServer(port: number, supabaseUrl: string, anonKey: string) {
  const index = Bun.file(resolve(BUILD_DIR, 'index.html'));
  const config = {
    supabaseUrl,
    supabaseAnonKey: anonKey,
    publicBaseUrl: `http://127.0.0.1:${port}`,
  };

  return Bun.serve({
    port,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === '/config.json') {
        return Response.json(config, { headers: { 'Cache-Control': 'no-store' } });
      }

      let pathname: string;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        return new Response('Bad request', { status: 400 });
      }
      if (pathname.endsWith('/')) pathname += 'index.html';

      const filePath = resolve(BUILD_DIR, `.${pathname}`);
      if (!filePath.startsWith(BUILD_DIR)) {
        return new Response('Not found', { status: 404 });
      }
      const file = Bun.file(filePath);
      if (await file.exists()) {
        return new Response(file, { headers: { 'Cache-Control': 'no-store' } });
      }
      return new Response(index, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    },
  });
}

async function waitForApp(appUrl: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${appUrl}/`);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await Bun.sleep(200);
  }
  throw new Error(
    `the app did not respond at ${appUrl}. Build it with \`bun run build\` and retry, ` +
      'or pass --app-url to an already-running instance.',
  );
}

async function settle(page: Page, ready: Locator): Promise<void> {
  await ready.first().waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForLoadState('domcontentloaded');
  const failedImages = await page.evaluate(async () => {
    await document.fonts.ready;
    const visibleImages = [...document.images].filter((image) => {
      const rect = image.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight * 2;
    });
    await Promise.all(
      visibleImages.map(
        (image) =>
          new Promise<void>((resolve) => {
            if (image.complete) return resolve();
            image.addEventListener('load', () => resolve(), { once: true });
            image.addEventListener('error', () => resolve(), { once: true });
          }),
      ),
    );
    return visibleImages
      .filter((image) => image.complete && image.naturalWidth === 0)
      .map((image) => image.currentSrc || image.src);
  });
  if (failedImages.length > 0) {
    throw new Error(`these images did not load: ${failedImages.join(', ')}`);
  }
  await Bun.sleep(250);
}

async function applyDeterministicChrome(page: Page): Promise<void> {
  await page.addInitScript((themeKey) => {
    localStorage.setItem(themeKey, 'light');
    const injectStyles = () => {
      const style = document.createElement('style');
      style.textContent = `
        *, *::before, *::after {
          animation-duration: 0s !important;
          animation-delay: 0s !important;
          transition: none !important;
          caret-color: transparent !important;
        }
        html { scrollbar-width: none !important; }
        html::-webkit-scrollbar, body::-webkit-scrollbar { display: none !important; }
      `;
      document.head.append(style);
    };
    if (document.head === null) {
      document.addEventListener('DOMContentLoaded', injectStyles, { once: true });
    } else {
      injectStyles();
    }
  }, THEME_KEY);
}

/**
 * Replaces the Administrator's real `last_sign_in_at` with a fixed value.
 *
 * Signing in during the capture always stamps the current time, which would make every run
 * produce different PNG bytes and show today's date in a brochure screenshot. Other users stay
 * at "Never", so the demo directory reads as a settled, fictional instance.
 */
async function normalizeAdminResponses(page: Page): Promise<void> {
  await page.route('**/functions/v1/admin-users', async (route) => {
    const body = route.request().postDataJSON() as { action?: string } | null;
    if (body?.action !== 'list') {
      await route.continue();
      return;
    }

    const response = await route.fetch();
    const payload = (await response.json()) as {
      users?: { role?: string; lastSignInAt?: string | null }[];
    };
    const users = payload.users?.map((user) =>
      user.role === 'administrator' ? { ...user, lastSignInAt: '2026-12-01T19:42:00Z' } : user,
    );
    await route.fulfill({ response, json: { ...payload, users } });
  });
}

async function signIn(page: Page, appUrl: string): Promise<void> {
  await page.goto(`${appUrl}/sign-in`, { waitUntil: 'domcontentloaded' });
  await page.locator('#email').fill(DEMO_ADMIN_EMAIL);
  await page.locator('#password').fill(DEMO_ADMIN_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => url.pathname.endsWith('/dashboard'), { timeout: 30_000 }),
    page.locator('button[type="submit"]').click(),
  ]);
  await page.locator('[data-stat]').first().waitFor({ state: 'visible', timeout: 30_000 });
}

async function prepare(page: Page, appUrl: string, spec: ScreenshotSpec): Promise<void> {
  await page.goto(`${appUrl}${spec.route}`, { waitUntil: 'domcontentloaded' });

  if (spec.action === 'qr-labels') {
    await page.getByRole('button', { name: 'Labels', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await settle(page, dialog);
    await page.getByRole('heading', { name: 'QR Labels' }).waitFor({ state: 'visible' });
    return;
  }

  await settle(page, page.locator(spec.ready));
}

async function capture(
  page: Page,
  appUrl: string,
  spec: ScreenshotSpec,
  outDir: string,
): Promise<void> {
  await prepare(page, appUrl, spec);
  const target = resolve(outDir, spec.file);
  await page.screenshot({
    path: target,
    fullPage: spec.fullPage ?? false,
    animations: 'disabled',
  });
  console.log(`[screenshots] wrote ${spec.file}`);
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  await mkdir(options.outDir, { recursive: true });

  let appUrl = options.appUrl;
  let server: ReturnType<typeof Bun.serve> | null = null;
  let credentials: Awaited<ReturnType<typeof resolveSupabaseCredentials>> | null = null;

  if (!options.skipSeed || appUrl === null) {
    credentials = await resolveSupabaseCredentials();
    await assertSupabaseReachable(credentials.supabaseUrl, credentials.serviceRoleKey);
    if (!options.skipSeed) {
      console.log(`[screenshots] seeding demo data at ${credentials.supabaseUrl}`);
      const result = await seedDemoData({
        ...credentials,
        log: (message) => console.log(`[screenshots] ${message}`),
      });
      console.log(
        `[screenshots] seeded ${result.cardCopies} Card Copies and ${result.catalogCards} catalog Cards`,
      );
    }
  }

  if (appUrl === null) {
    if (!options.skipBuild) {
      await run(['bun', 'run', 'build'], 'building the Angular app');
    } else if (!(await Bun.file(resolve(BUILD_DIR, 'index.html')).exists())) {
      throw new Error(
        `--skip-build was passed but ${BUILD_DIR}/index.html is missing. Run \`bun run build\` first.`,
      );
    }
    if (credentials === null) {
      throw new Error('Supabase credentials are required to serve a demo config.json');
    }
    server = startPreviewServer(options.port, credentials.supabaseUrl, credentials.anonKey);
    appUrl = `http://127.0.0.1:${options.port}`;
    await waitForApp(appUrl);
  }

  const browser = await chromium.launch({ headless: true }).catch((error: unknown) => {
    throw new Error(
      `Playwright could not start Chromium (${(error as Error).message}). ` +
        'Install it with `bunx playwright install chromium` and retry.',
    );
  });

  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'reduce',
      locale: 'en-US',
      timezoneId: 'UTC',
    });
    const page = await context.newPage();
    await applyDeterministicChrome(page);
    await normalizeAdminResponses(page);

    const signInSpec = SCREENSHOTS.find(
      (spec) => spec.action === undefined && spec.route === '/sign-in',
    );
    if (signInSpec !== undefined) {
      await capture(page, appUrl, signInSpec, options.outDir);
    }

    await signIn(page, appUrl).catch((error: unknown) => {
      throw new Error(
        `the demo sign-in failed (${(error as Error).message}). ` +
          'Ensure the demo seed ran against this instance.',
      );
    });

    for (const spec of SCREENSHOTS) {
      if (spec.route === '/sign-in') continue;
      await capture(page, appUrl, spec, options.outDir);
    }

    await context.close();
  } finally {
    await browser.close();
    server?.stop(true);
  }

  console.log(`[screenshots] PASS: ${SCREENSHOTS.length} screenshots in ${options.outDir}`);
}

main().catch((error) => {
  console.error(`[screenshots] FAIL: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
