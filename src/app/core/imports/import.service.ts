import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../supabase/supabase.service';
import type {
  ImportApplyOptions,
  ImportBatch,
  ImportReview,
  ImportReviewRow,
  ImportRowDraft,
  ImportRowQuery,
  ImportSource,
  ImportStageResult,
  ImportSummary,
} from './import-types';

/** Rows per RPC so a large file never becomes one oversized request. */
const STAGE_CHUNK_SIZE = 200;

export interface StageImportInput {
  readonly source: ImportSource;
  readonly fileName: string | null;
  readonly fileFingerprint: string;
  readonly rows: readonly ImportRowDraft[];
}

/**
 * Browser side of the import pipeline. Parsing and normalisation happen locally; this service
 * stages rows, asks the database to resolve them against the catalog, and applies the batch.
 */
@Injectable({ providedIn: 'root' })
export class ImportService {
  private readonly _client = inject(SupabaseService).client;

  async stageBatch(input: StageImportInput): Promise<ImportStageResult> {
    let result: ImportStageResult | null = null;
    const chunks = chunkRows(input.rows);

    // A stage call with no rows still creates the batch so an empty file is visible in history.
    if (chunks.length === 0) chunks.push([]);

    for (const chunk of chunks) {
      const { data, error } = await this._client.rpc('stage_import_batch', {
        p_source: input.source,
        p_file_name: input.fileName,
        p_file_fingerprint: input.fileFingerprint,
        p_rows: chunk.map((row) => ({
          rowNumber: row.rowNumber,
          raw: row.raw,
          query: row.query,
        })),
      });

      if (error !== null) throw new Error(error.message);
      if (data === null) throw new Error('The Import Batch could not be staged.');

      result = data as ImportStageResult;
      if (result.alreadyApplied) break;
    }

    if (result === null) {
      throw new Error('The Import Batch could not be staged.');
    }

    return result;
  }

  async resolveBatch(batchId: string): Promise<ImportReview> {
    const { data, error } = await this._client.rpc('resolve_import_batch', {
      p_batch_id: batchId,
    });

    if (error !== null) throw new Error(error.message);
    if (data === null) throw new Error('The Import Batch could not be resolved.');

    return data as ImportReview;
  }

  async remapRow(
    batchId: string,
    rowNumber: number,
    query: ImportRowQuery,
  ): Promise<ImportReviewRow> {
    const { data, error } = await this._client.rpc('remap_import_row', {
      p_batch_id: batchId,
      p_row_number: rowNumber,
      p_query: query,
    });

    if (error !== null) throw new Error(error.message);
    if (data === null) throw new Error('The import row could not be remapped.');

    return data as ImportReviewRow;
  }

  async applyBatch(batchId: string, options: ImportApplyOptions): Promise<ImportSummary> {
    const { data, error } = await this._client.rpc('apply_import_batch', {
      p_batch_id: batchId,
      p_options: {
        fallbackLocationId: options.fallbackLocationId,
        parentLocationId: options.parentLocationId,
        recreateBinders: options.recreateBinders,
        skipExistingMatches: options.skipExistingMatches,
      },
    });

    if (error !== null) throw new Error(error.message);
    if (data === null) throw new Error('The Import Batch could not be applied.');

    return data as ImportSummary;
  }

  async listBatches(): Promise<ImportBatch[]> {
    const { data, error } = await this._client.rpc('list_import_batches');

    if (error !== null) throw new Error(error.message);

    return (data ?? []) as ImportBatch[];
  }
}

function chunkRows(rows: readonly ImportRowDraft[]): ImportRowDraft[][] {
  const chunks: ImportRowDraft[][] = [];
  for (let start = 0; start < rows.length; start += STAGE_CHUNK_SIZE) {
    chunks.push(rows.slice(start, start + STAGE_CHUNK_SIZE));
  }
  return chunks;
}
