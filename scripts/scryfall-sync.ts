#!/usr/bin/env bun
// Mirrors Scryfall's default_cards bulk file into Postgres.
//
//   bun run sync:catalog                      # manual run, resolves the current bulk file
//   bun run sync:catalog --scheduled          # same, recorded as a scheduled run
//   bun run sync:catalog --limit 500          # smoke run: stop after 500 lines, stay resumable
//   bun run sync:catalog --file <gzip-uri>    # skip /bulk-data resolution (fixtures, replays)
//
// Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example). The job is
// idempotent: an interrupted run resumes from its checkpoint on the next invocation.
// See docs/development.md for scheduling and docs/adr/0014-* for why it is not an Edge Function.

import { errorMessage } from '../supabase/functions/_shared/http.ts';
import { runCatalogSync, type SyncStatus } from './lib/catalog-sync.ts';

const USAGE = `Usage: bun run sync:catalog [options]

  --scheduled          record the run as scheduled instead of manual
  --limit <lines>      stop after this many JSONL lines (run is paused and resumable)
  --batch-size <rows>  rows per upsert call (default 500)
  --file <uri>         use this gzip URI instead of resolving default_cards
  --help               show this message`;

function fail(message: string): never {
  console.error(`[catalog-sync] ${message}`);
  process.exit(1);
}

function requireNumber(value: string | undefined, flag: string): number {
  const parsed = Number(value);
  if (value === undefined || !Number.isInteger(parsed) || parsed < 1) {
    fail(`${flag} expects a positive integer`);
  }
  return parsed;
}

let initiatedBy: 'manual' | 'scheduled' = 'manual';
let limit: number | undefined;
let batchSize: number | undefined;
let sourceUri: string | undefined;

const args = process.argv.slice(2);
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  switch (arg) {
    case '--scheduled':
      initiatedBy = 'scheduled';
      break;
    case '--manual':
      initiatedBy = 'manual';
      break;
    case '--limit':
      limit = requireNumber(args[++index], '--limit');
      break;
    case '--batch-size':
      batchSize = requireNumber(args[++index], '--batch-size');
      break;
    case '--file':
      sourceUri = args[++index];
      if (sourceUri === undefined) fail('--file expects a gzip URI');
      break;
    case '--help':
    case '-h':
      console.log(USAGE);
      process.exit(0);
      break;
    default:
      fail(`unknown argument "${arg}"\n\n${USAGE}`);
  }
}

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  fail('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (see .env.example)');
}

// Ctrl-C finishes the current batch, keeps the checkpoint, and marks the run paused.
const controller = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.error('[catalog-sync] interrupt received; finishing the current batch');
    controller.abort();
  });
}

let result;
try {
  result = await runCatalogSync({
    supabaseUrl,
    serviceRoleKey,
    initiatedBy,
    limit,
    batchSize,
    sourceUri,
    signal: controller.signal,
  });
} catch (error) {
  // Failures before the run row exists (bulk-data lookup, state read, run insert) have no
  // catalog_sync_runs row to record, so surface them directly instead of a stack trace.
  fail(errorMessage(error));
}

const summary: Record<SyncStatus, string> = {
  succeeded: 'sync complete',
  paused: 'sync paused (resumable)',
  failed: 'sync failed',
  skipped: 'sync skipped (another run is in progress)',
};
console.log(
  `[catalog-sync] ${summary[result.status]}: ${result.processed} lines, ` +
    `${result.skipped} skipped, ${result.cardsWritten} cards, ` +
    `${result.printingsWritten} printings, ${result.facesWritten} faces`,
);
if (result.error !== undefined) console.error(`[catalog-sync] error: ${result.error}`);
if (result.status === 'failed') process.exitCode = 1;
