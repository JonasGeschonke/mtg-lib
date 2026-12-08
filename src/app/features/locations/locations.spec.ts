import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { LocationNode } from '../../core/locations/location.service';
import { LocationService } from '../../core/locations/location.service';
import { Locations } from './locations';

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

/** A chain of Locations, each nested in the previous one. */
function makeChain(depth: number): LocationNode[] {
  return Array.from({ length: depth + 1 }, (_, index) =>
    makeNode({
      id: `location-${index}`,
      name: `Level ${index}`,
      parentId: index === 0 ? null : `location-${index - 1}`,
      childCount: index === depth ? 0 : 1,
    }),
  );
}

function configure(nodes: LocationNode[]) {
  const locations = {
    listLocations: vi.fn().mockResolvedValue(nodes),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: LocationService, useValue: locations },
    ],
  });

  return locations;
}

async function render(nodes: LocationNode[]) {
  configure(nodes);
  const fixture = TestBed.createComponent(Locations);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function queryAll<T extends Element>(root: ParentNode, selector: string): T[] {
  return [...root.querySelectorAll<T>(selector)];
}

describe('Locations', () => {
  it('exposes the tree hierarchy with tree items and their level', async () => {
    const fixture = await render(makeChain(2));

    expect(fixture.nativeElement.querySelector('[role="tree"]')?.getAttribute('aria-label')).toBe(
      'Location tree',
    );

    const levels = queryAll(fixture.nativeElement, '[role="treeitem"]').map((item) =>
      item.getAttribute('aria-level'),
    );
    expect(levels).toEqual(['1', '2', '3']);
  });

  it('indents with a logical property and marks depths past the cap', async () => {
    const fixture = await render(makeChain(6));

    const items = queryAll<HTMLElement>(fixture.nativeElement, '[role="treeitem"]');
    expect(items[0].className).toContain('location-tree-row');
    expect(items[0].getAttribute('style')).toContain('--location-depth: 0');
    expect(items[6].getAttribute('style')).toContain('--location-depth: 6');

    // Two levels past the narrow-screen cap of four.
    expect(items[6].textContent).toContain('↳↳');
    expect(items[4].textContent).not.toContain('↳');
  });

  it('lets long Location names wrap instead of clipping them', async () => {
    const longName = 'A'.repeat(160);
    const fixture = await render([makeNode({ name: longName })]);

    const name = fixture.nativeElement.querySelector('[role="treeitem"] .font-medium') as Element;
    expect(name.className).toContain('break-words');
    expect(name.className).toContain('[overflow-wrap:anywhere]');
    expect(name.textContent).toContain(longName);
  });

  it('disables the Labels action when there are no Locations', async () => {
    const fixture = await render([]);

    const button = queryAll<HTMLButtonElement>(fixture.nativeElement, 'button').find((element) =>
      element.textContent?.includes('Labels'),
    );
    expect(button?.disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('No Locations yet');
  });

  it('offers the Labels action once a Location exists', async () => {
    const fixture = await render([makeNode()]);

    const button = queryAll<HTMLButtonElement>(fixture.nativeElement, 'button').find((element) =>
      element.textContent?.includes('Labels'),
    );
    expect(button?.disabled).toBe(false);
  });

  it('labels parent options with their full path so duplicates stay distinguishable', async () => {
    const fixture = await render([
      makeNode({ id: 'case-a', name: 'Case A' }),
      makeNode({ id: 'binder-b', name: 'Binder B', parentId: 'case-a' }),
      makeNode({ id: 'trades', name: 'Trades', parentId: 'binder-b' }),
    ]);

    fixture.componentInstance.openCreate();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const select = document.body.querySelector('#location-parent') as HTMLSelectElement;
    const options = [...select.querySelectorAll('option')].map((option) =>
      option.textContent?.trim(),
    );
    expect(options).toEqual([
      'Top level',
      'Case A',
      'Case A / Binder B',
      'Case A / Binder B / Trades',
    ]);

    fixture.componentInstance.closeCreate();
  });

  it('hides decorative action icons from assistive technology', async () => {
    const fixture = await render([makeNode()]);
    const icons = queryAll(fixture.nativeElement, 'ng-icon');

    expect(icons.length).toBeGreaterThan(0);
    expect(icons.every((icon) => icon.getAttribute('aria-hidden') === 'true')).toBe(true);
  });
});
