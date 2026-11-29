import { describe, expect, it, vi } from 'vitest';
import { CatalogCacheService } from './catalog-cache.service';

describe('CatalogCacheService', () => {
  it('treats missing IndexedDB as a cache miss instead of failing search', async () => {
    const cache = new CatalogCacheService();
    const catalog = { cards: [], faces: [], printings: [] };

    await expect(cache.read('version')).resolves.toBeNull();
    await expect(cache.write('version', catalog)).resolves.toBeUndefined();
  });

  it('asks for persistent storage before writing', async () => {
    vi.resetModules();
    const persisted = vi.fn().mockResolvedValue(false);
    const persist = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('navigator', { storage: { persisted, persist } });

    const { ensurePersistentStorage } = await import('./catalog-cache.service');

    await expect(ensurePersistentStorage()).resolves.toBe(true);
    expect(persisted).toHaveBeenCalled();
    expect(persist).toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it('reuses an already-persistent origin without asking again', async () => {
    vi.resetModules();
    const persisted = vi.fn().mockResolvedValue(true);
    const persist = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('navigator', { storage: { persisted, persist } });

    const { ensurePersistentStorage } = await import('./catalog-cache.service');

    await expect(ensurePersistentStorage()).resolves.toBe(true);
    expect(persist).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});
