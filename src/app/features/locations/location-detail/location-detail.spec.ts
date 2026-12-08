import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import type {
  LocationContent,
  LocationDetail,
  LocationNode,
} from '../../../core/locations/location.service';
import { LocationService } from '../../../core/locations/location.service';
import { LocationDetailPage } from './location-detail';

function makeNode(overrides: Partial<LocationNode> = {}): LocationNode {
  return {
    id: 'location-1',
    name: 'Binder A',
    parentId: null,
    locationType: 'binder',
    isDeck: false,
    directCopies: 0,
    activeDirectCopies: 0,
    subtreeCopies: 0,
    activeSubtreeCopies: 0,
    childCount: 0,
    descendantLocationCount: 0,
    ...overrides,
  };
}

function makeCopy(overrides: Partial<LocationContent> = {}): LocationContent {
  return {
    id: 'copy-1',
    cardName: 'Sol Ring',
    setCode: 'cmr',
    collectorNumber: '1',
    finish: 'nonfoil',
    condition: 'NM',
    isProxy: false,
    archivedAt: null,
    ownerName: 'Alice',
    custodianName: 'Alice',
    ...overrides,
  };
}

function makeDetail(overrides: Partial<LocationDetail> = {}): LocationDetail {
  return {
    location: {
      id: 'location-1',
      name: 'Binder A',
      parentId: null,
      locationType: 'binder',
      isDeck: false,
      createdAt: '2026-11-29T10:00:00.000Z',
      updatedAt: '2026-11-29T10:00:00.000Z',
    },
    breadcrumbs: [{ id: 'location-1', name: 'Binder A' }],
    counts: {
      directCopies: 2,
      activeDirectCopies: 2,
      subtreeCopies: 2,
      activeSubtreeCopies: 2,
      childLocations: 0,
      descendantLocations: 0,
    },
    children: [],
    descendants: [],
    contents: [makeCopy(), makeCopy({ id: 'copy-2', cardName: 'Arcane Signet' })],
    ...overrides,
  };
}

function configure(detail: LocationDetail | null, nodes: LocationNode[] = []) {
  const locations = {
    getLocation: vi.fn().mockResolvedValue(detail),
    listLocations: vi.fn().mockResolvedValue(nodes),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: LocationService, useValue: locations },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: { get: () => 'location-1' } } },
      },
    ],
  });

  return locations;
}

async function render(detail: LocationDetail | null, nodes: LocationNode[] = []) {
  configure(detail, nodes);
  const fixture = TestBed.createComponent(LocationDetailPage);
  fixture.detectChanges();
  await fixture.componentInstance.load();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function queryAll<T extends Element>(root: ParentNode, selector: string): T[] {
  return [...root.querySelectorAll<T>(selector)];
}

function text(root: ParentNode): string {
  return (root.textContent ?? '').replace(/\s+/g, ' ');
}

describe('LocationDetailPage', () => {
  it('treats a missing Location as an empty state with a way back', async () => {
    const fixture = await render(null);

    expect(text(fixture.nativeElement)).toContain('Location not found');
    expect(fixture.nativeElement.querySelector('app-error-state')).toBeNull();
    expect(text(fixture.nativeElement)).not.toContain('Try again');

    const back = fixture.nativeElement.querySelector('app-empty-state a[href="/locations"]');
    expect(back?.textContent).toContain('Back to All Locations');
  });

  it('renders the breadcrumb as a list with the current page marked', async () => {
    const fixture = await render(
      makeDetail({
        breadcrumbs: [
          { id: 'case-a', name: 'Case A' },
          { id: 'binder-b', name: 'Binder B' },
          { id: 'location-1', name: 'Binder A' },
        ],
      }),
    );

    const list = fixture.nativeElement.querySelector('nav[aria-label="Breadcrumb"] ol');
    expect(list).not.toBeNull();
    expect(list?.querySelectorAll(':scope > li')).toHaveLength(3);

    const current = queryAll(list as Element, '[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain('Binder A');
  });

  it('shows the select-all checkbox as indeterminate when only some rows are selected', async () => {
    const fixture = await render(makeDetail());
    const component = fixture.componentInstance;

    component.toggleCopy('copy-1');
    fixture.detectChanges();

    const selectAll = fixture.nativeElement.querySelector(
      'thead input[type="checkbox"]',
    ) as HTMLInputElement;
    expect(selectAll.indeterminate).toBe(true);
    expect(selectAll.checked).toBe(false);

    component.toggleAll();
    fixture.detectChanges();
    expect(selectAll.indeterminate).toBe(false);
    expect(selectAll.checked).toBe(true);
  });

  it('scopes its table headers to their columns', async () => {
    const fixture = await render(makeDetail());

    const headers = queryAll(fixture.nativeElement, 'thead th');
    expect(headers.length).toBe(5);
    expect(headers.every((header) => header.getAttribute('scope') === 'col')).toBe(true);
  });

  it('shows a field error for an empty edit name with aria-invalid', async () => {
    const fixture = await render(makeDetail());
    const component = fixture.componentInstance;

    component.openEdit();
    fixture.detectChanges();
    await fixture.whenStable();

    component.editForm.controls.name.setValue('');
    await component.saveEdit();
    fixture.detectChanges();

    const input = document.body.querySelector('#edit-location-name') as HTMLInputElement;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('edit-location-name-error');
    expect(text(document.body)).toContain('A Location needs a name.');
  });

  it('shows a field error for a missing move destination with aria-invalid', async () => {
    const fixture = await render(makeDetail());
    const component = fixture.componentInstance;

    component.openMove();
    fixture.detectChanges();
    await fixture.whenStable();

    await component.moveContents();
    fixture.detectChanges();

    const select = document.body.querySelector('#move-destination') as HTMLSelectElement;
    expect(select.getAttribute('aria-invalid')).toBe('true');
    expect(select.getAttribute('aria-describedby')).toBe('move-destination-error');
    expect(text(document.body)).toContain('Choose a Location.');
  });

  it('shows a field error for a missing bulk-move destination with aria-invalid', async () => {
    const fixture = await render(makeDetail());
    const component = fixture.componentInstance;

    component.toggleCopy('copy-1');
    component.openBulkMove();
    fixture.detectChanges();
    await fixture.whenStable();

    await component.bulkMove();
    fixture.detectChanges();

    const select = document.body.querySelector('#bulk-destination') as HTMLSelectElement;
    expect(select.getAttribute('aria-invalid')).toBe('true');
    expect(select.getAttribute('aria-describedby')).toBe('bulk-destination-error');
    expect(text(document.body)).toContain('Choose a Location.');
  });

  it('exposes the descendant hierarchy with tree items and their level', async () => {
    const fixture = await render(
      makeDetail({
        descendants: [
          { ...makeNode({ id: 'child', name: 'Child', parentId: 'location-1' }), depth: 0 },
          {
            ...makeNode({ id: 'grandchild', name: 'Grandchild', parentId: 'child' }),
            depth: 1,
          },
        ],
      }),
    );

    const tree = fixture.nativeElement.querySelector(
      '[role="tree"][aria-label="Descendant Locations"]',
    );
    expect(tree).not.toBeNull();
    expect(
      queryAll(tree as Element, '[role="treeitem"]').map((item) => item.getAttribute('aria-level')),
    ).toEqual(['1', '2']);
  });

  it('uses the shared section heading class and lets the page title wrap', async () => {
    const longName = 'A'.repeat(160);
    const fixture = await render(
      makeDetail({
        location: {
          ...makeDetail().location,
          name: longName,
        },
      }),
    );

    const headings = queryAll(fixture.nativeElement, 'h2');
    expect(headings.map((heading) => heading.textContent?.trim())).toContain('Contents');
    expect(headings.every((heading) => heading.className.includes('section-heading'))).toBe(true);

    const title = fixture.nativeElement.querySelector('h1') as HTMLElement;
    expect(title.className).toContain('break-words');
    expect(title.className).toContain('[overflow-wrap:anywhere]');
  });
});
