// Orchestrates the Scryfall catalog mirror.
//
// The bulk sync runs outside Supabase (ADR 0014): this module streams the `default_cards`
// JSONL gzip straight from data.scryfall.io, normalises one line at a time, and sends batches
// to the catalog_upsert_scryfall_rows() RPC. Progress and the resume checkpoint live in
// catalog_sync_state; every attempt gets a row in catalog_sync_runs (ADR 0003).
//
// Nothing is buffered beyond one batch, so the job runs in constant memory on a laptop, a CI
// runner, or a small self-hosted box.

import {
  normalizeScryfallCard,
  type CatalogRow,
} from '../../supabase/functions/_shared/catalog.ts';
import { errorMessage, type FetchLike } from '../../supabase/functions/_shared/http.ts';
import { readJsonlGzip } from '../../supabase/functions/_shared/jsonl.ts';
import { PostgrestClient } from '../../supabase/functions/_shared/postgrest.ts';
import { DEFAULT_USER_AGENT, ScryfallClient } from '../../supabase/functions/_shared/scryfall.ts';

export type SyncStatus = 'succeeded' | 'paused' | 'failed' | 'skipped';

export interface SyncOptions {
  /** Supabase project URL, e.g. http://127.0.0.1:54321 */
  supabaseUrl: string;
  /** Service role key; the only role that may write the catalog. */
  serviceRoleKey: string;
  /** Recorded on catalog_sync_runs so a schedule is distinguishable from a manual run. */
  initiatedBy?: 'manual' | 'scheduled';
  /** Stop after this many JSONL lines. The run is recorded as paused and stays resumable. */
  limit?: number;
  /** Rows per catalog_upsert_scryfall_rows call. */
  batchSize?: number;
  /** Use this gzip URI instead of resolving `default_cards` through /bulk-data. */
  sourceUri?: string;
  userAgent?: string;
  /** Progress sink; defaults to console.log. */
  log?: (message: string) => void;
  /** Aborting finishes the current batch and marks the run paused with its checkpoint kept. */
  signal?: AbortSignal;
  /** Transport for the bulk download and Scryfall calls; tests inject a fixture. */
  fetchFn?: FetchLike;
  /** Transport for PostgREST; tests inject a fake. */
  postgrestFetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface SyncResult {
  status: SyncStatus;
  runId: string | null;
  /** JSONL lines consumed by this run (including malformed ones). */
  processed: number;
  /** Lines that could not be normalised and were not written. */
  skipped: number;
  cardsWritten: number;
  printingsWritten: number;
  facesWritten: number;
  error?: string;
}

export const DEFAULT_BATCH_SIZE = 500;

/** A run whose heartbeat is older than this is treated as stalled and may be superseded. */
export const STALL_AFTER_MS = 10 * 60 * 1000;

const LOG_EVERY_LINES = 5000;
const MAX_LOGGED_SKIPS = 10;

interface BulkDataFile {
  type: string;
  jsonl_download_uri: string;
  updated_at: string;
}

interface BulkDataResponse {
  data: BulkDataFile[];
}

interface SyncStateRow {
  status: 'idle' | 'running' | 'succeeded' | 'failed' | 'paused';
  run_id: string | null;
  source_uri: string | null;
  source_total_lines: number | null;
  checkpoint: number;
  heartbeat_at: string | null;
  last_success_at: string | null;
  error: string | null;
}

interface UpsertCounts {
  cards: number;
  printings: number;
  faces: number;
}

interface NormalizedLine {
  row: CatalogRow | null;
  error: string | null;
}

function parseLine(line: string): NormalizedLine {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch (error) {
    return { row: null, error: `invalid JSON (${errorMessage(error)})` };
  }

  const result = normalizeScryfallCard(parsed);
  return result.ok ? { row: result.row, error: null } : { row: null, error: result.error };
}

export async function runCatalogSync(options: SyncOptions): Promise<SyncResult> {
  const now = options.now ?? Date.now;
  const log = options.log ?? ((message: string) => console.log(message));
  const initiatedBy = options.initiatedBy ?? 'manual';
  const batchSize = Math.max(1, options.batchSize ?? DEFAULT_BATCH_SIZE);
  const userAgent = options.userAgent ?? process.env.SCRYFALL_USER_AGENT ?? DEFAULT_USER_AGENT;
  const fetchFn = options.fetchFn ?? fetch;
  const postgrest = new PostgrestClient({
    url: options.supabaseUrl,
    key: options.serviceRoleKey,
    fetchFn: options.postgrestFetch,
  });
  const scryfall = new ScryfallClient({
    userAgent,
    fetchFn,
    sleep: options.sleep,
    now: options.now,
  });

  // 1. Resolve the current default_cards file. Its name changes daily, so it is never cached.
  let sourceUri = options.sourceUri;
  let sourceUpdatedAt: string | null = null;
  if (sourceUri === undefined) {
    const bulk = await scryfall.getJson<BulkDataResponse>('/bulk-data');
    const file = bulk.data.find((entry) => entry.type === 'default_cards');
    if (file === undefined) throw new Error('Scryfall bulk data did not list default_cards');
    sourceUri = file.jsonl_download_uri;
    sourceUpdatedAt = file.updated_at;
  }
  log(`[catalog-sync] source ${sourceUri}`);

  // 2. Decide whether this invocation resumes, and refuse to race a live run.
  const [state] = await postgrest.select<SyncStateRow>(
    'catalog_sync_state',
    '?select=*&id=eq.true',
  );
  if (state === undefined) throw new Error('catalog_sync_state is missing its singleton row');

  const heartbeatAge =
    state.heartbeat_at === null ? Number.POSITIVE_INFINITY : now() - Date.parse(state.heartbeat_at);
  if (state.status === 'running' && heartbeatAge < STALL_AFTER_MS) {
    log('[catalog-sync] another run is still reporting progress; skipping this invocation');
    return {
      status: 'skipped',
      runId: state.run_id,
      processed: 0,
      skipped: 0,
      cardsWritten: 0,
      printingsWritten: 0,
      facesWritten: 0,
    };
  }

  if (state.status === 'running' && state.run_id !== null) {
    await postgrest.update('catalog_sync_runs', `?id=eq.${state.run_id}`, {
      status: 'failed',
      finished_at: new Date(now()).toISOString(),
      error: 'run stopped reporting progress and was superseded',
    });
    log('[catalog-sync] marked the stalled previous run as failed');
  }

  const sameSource = state.source_uri === sourceUri;
  const skip = sameSource && state.checkpoint > 0 ? state.checkpoint : 0;

  // 3. Open the run log row and mirror it onto the singleton state.
  const startedAt = new Date(now()).toISOString();
  const run = await postgrest.insert<{ id: string }>('catalog_sync_runs', {
    initiated_by: initiatedBy,
    status: 'running',
    source_uri: sourceUri,
    source_updated_at: sourceUpdatedAt,
  });

  await postgrest.update('catalog_sync_state', '?id=eq.true', {
    status: 'running',
    run_id: run.id,
    source_uri: sourceUri,
    source_updated_at: sourceUpdatedAt,
    started_at: startedAt,
    finished_at: null,
    error: null,
    checkpoint: skip,
    heartbeat_at: startedAt,
  });

  log(
    `[catalog-sync] run ${run.id} started (${initiatedBy})` +
      (skip > 0 ? `, resuming at line ${skip}` : ''),
  );

  let processed = 0;
  let skipped = 0;
  let cardsWritten = 0;
  let printingsWritten = 0;
  let facesWritten = 0;
  let committedLines = skip;
  let lastLoggedLines = 0;
  let batch: CatalogRow[] = [];

  const finish = async (
    status: 'succeeded' | 'paused' | 'failed',
    error: string | null,
  ): Promise<void> => {
    const finishedAt = new Date(now()).toISOString();
    await postgrest.update('catalog_sync_runs', `?id=eq.${run.id}`, {
      status,
      finished_at: finishedAt,
      processed_rows: processed,
      skipped_rows: skipped,
      cards_written: cardsWritten,
      printings_written: printingsWritten,
      faces_written: facesWritten,
      error,
    });

    const statePatch: Record<string, unknown> = {
      status,
      finished_at: finishedAt,
      checkpoint: status === 'succeeded' ? 0 : committedLines,
      error,
      heartbeat_at: finishedAt,
    };
    if (status === 'succeeded') {
      statePatch.last_success_at = finishedAt;
      // The absolute line count of the file that was just verified end to end.
      statePatch.source_total_lines = skip + processed;
    }
    await postgrest.update('catalog_sync_state', '?id=eq.true', statePatch);
  };

  try {
    // 4. Stream the file. Nothing is written to disk and only one batch is in memory.
    const response = await fetchFn(sourceUri, {
      headers: { 'User-Agent': userAgent, Accept: 'application/octet-stream' },
    });
    if (!response.ok || response.body === null) {
      throw new Error(`bulk download failed with status ${response.status}`);
    }

    const flush = async (checkpoint: number): Promise<void> => {
      if (batch.length === 0) {
        committedLines = checkpoint;
        return;
      }

      const counts = await postgrest.rpc<UpsertCounts>('catalog_upsert_scryfall_rows', {
        rows: batch,
      });
      cardsWritten += counts.cards;
      printingsWritten += counts.printings;
      facesWritten += counts.faces;
      batch = [];
      // Only after the batch committed; a failed flush must not advance the checkpoint.
      committedLines = checkpoint;

      // The checkpoint only advances after the batch committed, so a crash re-sends at most
      // one batch and the upsert is idempotent.
      const heartbeat = new Date(now()).toISOString();
      await postgrest.update('catalog_sync_state', '?id=eq.true', {
        checkpoint: committedLines,
        heartbeat_at: heartbeat,
      });
      await postgrest.update('catalog_sync_runs', `?id=eq.${run.id}`, {
        processed_rows: processed,
        skipped_rows: skipped,
        cards_written: cardsWritten,
        printings_written: printingsWritten,
        faces_written: facesWritten,
      });
    };

    let lastIndex = skip;
    for await (const { index, line } of readJsonlGzip(response.body, { skip })) {
      lastIndex = index;
      processed += 1;

      const normalized = line.trim() === '' ? { row: null, error: 'blank line' } : parseLine(line);
      if (normalized.row === null) {
        skipped += 1;
        if (skipped <= MAX_LOGGED_SKIPS) {
          log(`[catalog-sync] skipping line ${index}: ${normalized.error}`);
        }
      } else {
        batch.push(normalized.row);
      }

      if (batch.length >= batchSize) await flush(index);

      if (processed - lastLoggedLines >= LOG_EVERY_LINES) {
        lastLoggedLines = processed;
        log(`[catalog-sync] ${processed} lines processed (checkpoint ${committedLines})`);
      }

      if (options.signal?.aborted === true) break;
      if (options.limit !== undefined && processed >= options.limit) break;
    }

    await flush(lastIndex);

    const interrupted = options.signal?.aborted === true;
    const stoppedEarly = options.limit !== undefined && processed >= options.limit;
    if (interrupted || stoppedEarly) {
      await finish('paused', null);
      log(`[catalog-sync] paused at line ${committedLines}; the next run resumes from there`);
      return {
        status: 'paused',
        runId: run.id,
        processed,
        skipped,
        cardsWritten,
        printingsWritten,
        facesWritten,
      };
    }

    await finish('succeeded', null);
    log(
      `[catalog-sync] succeeded: ${processed} lines, ${skipped} skipped, ` +
        `${cardsWritten} cards, ${printingsWritten} printings, ${facesWritten} faces`,
    );
    return {
      status: 'succeeded',
      runId: run.id,
      processed,
      skipped,
      cardsWritten,
      printingsWritten,
      facesWritten,
    };
  } catch (error) {
    const message = errorMessage(error);
    log(`[catalog-sync] failed: ${message}`);
    try {
      await finish('failed', message);
    } catch (reportError) {
      log(`[catalog-sync] could not record the failure: ${errorMessage(reportError)}`);
    }
    return {
      status: 'failed',
      runId: run.id,
      processed,
      skipped,
      cardsWritten,
      printingsWritten,
      facesWritten,
      error: message,
    };
  }
}
