import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../../core/auth/auth.service';
import type { CatalogCard } from '../../../core/catalog/catalog-search.service';
import type { CollectionPrinting } from '../../../core/collection/collection.service';
import { CollectionService } from '../../../core/collection/collection.service';
import { AddCopyDialog } from './add-copy-dialog';

function makeCard(): CatalogCard {
  return {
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
    legalities: {},
    gameChanger: false,
    layout: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
  };
}

function makePrinting(overrides: Partial<CollectionPrinting> = {}): CollectionPrinting {
  return {
    id: 'printing-1',
    setCode: 'cmr',
    setName: 'Commander Legends',
    collectorNumber: '1',
    language: 'en',
    rarity: 'uncommon',
    finishes: ['nonfoil', 'foil'],
    releasedAt: '2020-11-20',
    imageUris: null,
    ...overrides,
  };
}

function configure(printings: CollectionPrinting[] = []) {
  const collection = {
    listPrintings: vi.fn().mockResolvedValue(printings),
    listLocations: vi.fn().mockResolvedValue([]),
    createCopies: vi.fn().mockResolvedValue([]),
    createLocation: vi.fn(),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: CollectionService, useValue: collection },
      { provide: AuthService, useValue: { displayName: () => 'Alice' } },
    ],
  });

  return collection;
}

async function render(printings: CollectionPrinting[] = []) {
  const collection = configure(printings);
  const fixture = TestBed.createComponent(AddCopyDialog);
  const component = fixture.componentInstance;

  fixture.detectChanges();
  await component.open(makeCard(), null);
  await vi.waitFor(() => expect(document.body.querySelector('#add-quantity')).not.toBeNull());
  fixture.detectChanges();

  return { fixture, component, collection };
}

function text(root: HTMLElement): string {
  return (root.textContent ?? '').replace(/\s+/g, ' ');
}

describe('AddCopyDialog', () => {
  it('shows an inline field error for an invalid quantity instead of doing nothing', async () => {
    const { fixture, component, collection } = await render();

    component.form.controls.quantity.setValue(0);
    await component.submit();
    fixture.detectChanges();

    const quantity = document.body.querySelector('#add-quantity') as HTMLInputElement;
    expect(quantity.getAttribute('aria-invalid')).toBe('true');
    expect(quantity.getAttribute('aria-describedby')).toBe('add-quantity-error');
    expect(text(document.body)).toContain('Add at least one copy.');
    expect(collection.createCopies).not.toHaveBeenCalled();

    component.close();
  });

  it('shows a field error when the Location is missing', async () => {
    const { fixture, component, collection } = await render();

    component.form.controls.locationId.setValue('');
    await component.submit();
    fixture.detectChanges();

    expect(text(document.body)).toContain('Choose a Location.');
    expect(collection.createCopies).not.toHaveBeenCalled();

    component.close();
  });

  it('shows a compact summary in the closed Printing select while keeping full option detail', async () => {
    const printing = makePrinting();
    const { component } = await render([printing]);
    component.form.controls.printingId.setValue(printing.id);

    const select = document.body.querySelector('#add-printing') as HTMLSelectElement;
    const option = select.querySelector('option') as HTMLOptionElement;
    const summary = select.parentElement?.querySelector(
      'span[aria-hidden="true"]',
    ) as HTMLElement | null;

    expect(option.textContent).toContain('Commander Legends');
    expect(option.textContent).toContain('uncommon');
    expect(summary?.textContent?.trim()).toBe('CMR · #1 · en');

    component.close();
  });
});
