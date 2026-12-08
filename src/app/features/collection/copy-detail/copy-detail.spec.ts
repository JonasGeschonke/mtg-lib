import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import {
  type CollectionCopy,
  CollectionService,
  type MovementEntry,
} from '../../../core/collection/collection.service';
import { CopyDetailPage } from './copy-detail';

function makeCopy(overrides: Partial<CollectionCopy> = {}): CollectionCopy {
  return {
    id: 'copy-1',
    finish: 'nonfoil',
    condition: 'NM',
    language: 'en',
    isProxy: false,
    purchasePrice: null,
    purchaseCurrency: null,
    notes: null,
    createdAt: '2026-11-29T10:00:00.000Z',
    archivedAt: null,
    card: {
      id: 'card-1',
      oracleId: 'oracle-1',
      name: 'Sol Ring',
      manaCost: '{1}',
      manaValue: 1,
      typeLine: 'Artifact',
      oracleText: null,
      colors: [],
      colorIdentity: [],
      keywords: [],
    },
    printing: null,
    location: { id: 'location-1', name: 'Binder A', parentId: null },
    owner: { id: 'user-1', displayName: 'Alice' },
    custodian: { id: 'user-1', displayName: 'Alice' },
    ...overrides,
  };
}

function makeMovement(): MovementEntry {
  return {
    id: 'movement-1',
    movementType: 'created',
    fromLocationName: null,
    toLocationName: 'Binder A',
    fromCustodianName: null,
    toCustodianName: 'Alice',
    actorName: 'Alice',
    note: null,
    createdAt: '2026-11-29T10:00:00.000Z',
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolver) => {
    resolve = resolver;
  });
  return { promise, resolve };
}

function configure(copy: CollectionCopy) {
  const collection = {
    getCopy: vi.fn().mockResolvedValue(copy),
    listMovements: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    listLocations: vi.fn().mockResolvedValue([]),
    updateCopy: vi.fn().mockResolvedValue(undefined),
    archiveCopy: vi.fn().mockResolvedValue(undefined),
    restoreCopy: vi.fn().mockResolvedValue(undefined),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: CollectionService, useValue: collection },
      { provide: AuthService, useValue: { user: () => ({ id: 'user-1' }) } },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: { get: () => 'copy-1' } } },
      },
    ],
  });

  return collection;
}

async function render(copy: CollectionCopy) {
  const collection = configure(copy);
  const fixture = TestBed.createComponent(CopyDetailPage);
  fixture.detectChanges();
  await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, collection };
}

function text(fixture: { nativeElement: HTMLElement }): string {
  return (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ');
}

describe('CopyDetailPage', () => {
  it('shows a Movement history error with retry instead of claiming there are no Movements', async () => {
    const { fixture, component, collection } = await render(makeCopy());
    collection.listMovements.mockRejectedValueOnce(new Error('Movement service unavailable'));

    await component.loadMovements(1);
    fixture.detectChanges();

    expect(text(fixture)).toContain('Movement history could not be loaded');
    expect(text(fixture)).toContain('Movement service unavailable');
    expect(text(fixture)).not.toContain('No Movements recorded.');

    collection.listMovements.mockResolvedValueOnce({ items: [makeMovement()], total: 1 });
    const retry = fixture.nativeElement.querySelector(
      'app-inline-error button',
    ) as HTMLButtonElement;
    retry.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text(fixture)).not.toContain('Movement history could not be loaded');
    expect(text(fixture)).toContain('Added to Binder A');
  });

  it('refreshes in place after a save without falling back to the full-page loading state', async () => {
    const copy = makeCopy();
    const { fixture, component, collection } = await render(copy);
    const refreshed = { ...copy, notes: 'Sleeved' };
    const pending = deferred<CollectionCopy>();

    collection.getCopy.mockReturnValueOnce(pending.promise);

    component.openEdit();
    component.form.controls.locationId.setValue('location-1');

    const saving = component.save();
    await vi.waitFor(() => expect(collection.getCopy).toHaveBeenCalledTimes(2));
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(fixture.nativeElement.querySelector('app-loading-state')).toBeNull();
    expect(text(fixture)).toContain('Sol Ring');

    pending.resolve(refreshed);
    await saving;
    fixture.detectChanges();

    expect(component.copy()?.notes).toBe('Sleeved');
  });

  it('uses the shared icon-button pattern for back navigation', async () => {
    const { fixture } = await render(makeCopy());

    const back = fixture.nativeElement.querySelector('a[href="/collection"]') as HTMLElement;
    expect(back.textContent).toContain('Back to Collection');
    expect(back.querySelector('svg')).not.toBeNull();
  });
});
