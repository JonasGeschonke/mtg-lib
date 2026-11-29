import { Injectable } from '@angular/core';
import type { IndexedCardInput, IndexedFaceWithCard, IndexedPrinting } from './catalog-index';

/** The catalog half of the browser index, worth persisting between sessions. */
export interface CachedCatalog {
  readonly cards: readonly IndexedCardInput[];
  readonly faces: readonly IndexedFaceWithCard[];
  readonly printings: readonly IndexedPrinting[];
}

const DB_NAME = 'mtg-lib-catalog';
const DB_VERSION = 1;
const STORE_NAME = 'catalog';
const META_KEY = 'meta';
const CHUNK_SIZE = 2000;

/**
 * Bump when `IndexedCardInput`/`IndexedFace`/`IndexedPrinting` change shape, so an old cache is
 * ignored instead of failing to deserialize into the new index.
 */
const CACHE_SCHEMA = 1;

interface CacheMeta {
  readonly version: string;
  readonly schema: number;
  readonly savedAt: number;
  readonly cardChunks: number;
  readonly faceChunks: number;
  readonly printingChunks: number;
}

/**
 * Persists the compact catalog in IndexedDB.
 *
 * Everything is best effort: private-mode browsers and blocked storage simply fall back to the
 * in-memory index. The meta record is written last, so an interrupted write is treated as a miss
 * rather than a half-populated catalog.
 */
@Injectable({ providedIn: 'root' })
export class CatalogCacheService {
  async read(version: string): Promise<CachedCatalog | null> {
    try {
      await ensurePersistentStorage();

      const db = await openDatabase();
      try {
        const meta = await readMeta(db);
        if (
          meta === null ||
          meta.schema !== CACHE_SCHEMA ||
          meta.version !== version ||
          meta.cardChunks <= 0
        ) {
          return null;
        }

        const [cards, faces, printings] = await Promise.all([
          readChunks(db, 'cards', meta.cardChunks),
          readChunks(db, 'faces', meta.faceChunks),
          readChunks(db, 'printings', meta.printingChunks),
        ]);

        if (cards === null || faces === null || printings === null) return null;

        return {
          cards: cards as IndexedCardInput[],
          faces: faces as IndexedFaceWithCard[],
          printings: printings as IndexedPrinting[],
        };
      } finally {
        db.close();
      }
    } catch {
      return null;
    }
  }

  async write(version: string, catalog: CachedCatalog): Promise<void> {
    try {
      await ensurePersistentStorage();

      const db = await openDatabase();
      try {
        const meta: CacheMeta = {
          version,
          schema: CACHE_SCHEMA,
          savedAt: Date.now(),
          cardChunks: chunkCount(catalog.cards.length),
          faceChunks: chunkCount(catalog.faces.length),
          printingChunks: chunkCount(catalog.printings.length),
        };

        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);

        store.clear();
        writeChunks(store, 'cards', catalog.cards);
        writeChunks(store, 'faces', catalog.faces);
        writeChunks(store, 'printings', catalog.printings);
        store.put(meta, META_KEY);

        await transactionDone(transaction);
      } finally {
        db.close();
      }
    } catch {
      // Storage is an optimisation; a failed write must never stop search from working.
    }
  }
}

let persistenceRequest: Promise<boolean> | null = null;

/**
 * Asks the browser for persistent storage so the catalog is not evicted as ordinary
 * best-effort data. The result is cached for the session.
 */
export function ensurePersistentStorage(): Promise<boolean> {
  persistenceRequest ??= requestPersistentStorage();
  return persistenceRequest;
}

async function requestPersistentStorage(): Promise<boolean> {
  try {
    const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
    if (storage === undefined) return false;
    if (typeof storage.persisted === 'function' && (await storage.persisted())) return true;
    if (typeof storage.persist !== 'function') return false;
    return await storage.persist();
  } catch {
    return false;
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB could not be opened.'));
    request.onblocked = () => reject(new Error('IndexedDB is blocked by another tab.'));
  });
}

function readMeta(db: IDBDatabase): Promise<CacheMeta | null> {
  const transaction = db.transaction(STORE_NAME, 'readonly');
  return requestResult<CacheMeta | undefined>(
    transaction.objectStore(STORE_NAME).get(META_KEY),
  ).then((meta) => meta ?? null);
}

async function readChunks(
  db: IDBDatabase,
  prefix: string,
  count: number,
): Promise<readonly unknown[] | null> {
  const transaction = db.transaction(STORE_NAME, 'readonly');
  const store = transaction.objectStore(STORE_NAME);
  const requests = Array.from({ length: count }, (_, index) =>
    requestResult<unknown>(store.get(`${prefix}:${index}`)),
  );
  const chunks = await Promise.all(requests);

  const items: unknown[] = [];
  for (const chunk of chunks) {
    if (!Array.isArray(chunk)) return null;
    items.push(...chunk);
  }
  return items;
}

function writeChunks(store: IDBObjectStore, prefix: string, items: readonly unknown[]): void {
  for (let index = 0; index < items.length; index += CHUNK_SIZE) {
    store.put(items.slice(index, index + CHUNK_SIZE), `${prefix}:${index / CHUNK_SIZE}`);
  }
}

function chunkCount(length: number): number {
  return Math.ceil(length / CHUNK_SIZE);
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction was aborted.'));
  });
}
