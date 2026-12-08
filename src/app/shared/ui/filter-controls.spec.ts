import {
  ChangeDetectionStrategy,
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FilterChip, FilterGroup } from './filter-chip/filter-chip';
import { FilterPanel } from './filter-panel/filter-panel';
import { AppSelect } from './select/app-select';

@Component({
  imports: [FilterChip, FilterGroup, FilterPanel, AppSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div appFilterGroup="Finish" id="finish-group">
      <button appFilterChip [pressed]="pressed()" (click)="toggle()">Foil</button>
      <button appFilterChip variant="segment" [pressed]="true">Card</button>
    </div>

    <select appSelect id="shared-select" class="w-full">
      <option>All</option>
    </select>

    <app-filter-panel heading="Filters" [activeCount]="2">
      <p id="panel-content">Controls</p>
    </app-filter-panel>
  `,
})
class FilterControlsHost {
  readonly pressed = signal(false);

  toggle(): void {
    this.pressed.update((pressed) => !pressed);
  }
}

describe('shared filter controls', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  });

  it('labels filter groups and exposes the shared 24px pressed chips', () => {
    const fixture = TestBed.createComponent(FilterControlsHost);
    fixture.detectChanges();

    const group = fixture.nativeElement.querySelector('#finish-group');
    const chip = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const segment = fixture.nativeElement.querySelectorAll('button')[1] as HTMLButtonElement;

    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Finish');
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    expect(chip.getAttribute('type')).toBe('button');
    expect(chip.className).toContain('min-h-6');
    expect(segment.getAttribute('aria-pressed')).toBe('true');
    expect(segment.className).toContain('min-h-6');

    chip.click();
    fixture.detectChanges();

    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(chip.className).toContain('bg-primary');
  });

  it('applies one shared select treatment without dropping layout classes', () => {
    const fixture = TestBed.createComponent(FilterControlsHost);
    fixture.detectChanges();

    const select = fixture.nativeElement.querySelector('#shared-select') as HTMLSelectElement;

    expect(select.className).toContain('w-full');
    expect(select.className).toContain('h-9');
    expect(select.className).toContain('border-input');
  });

  it('collapses the filter panel below the large breakpoint and shows the active count', () => {
    const fixture = TestBed.createComponent(FilterControlsHost);
    fixture.detectChanges();

    const toggle = fixture.nativeElement.querySelector(
      'app-filter-panel button',
    ) as HTMLButtonElement;
    const content = fixture.nativeElement.querySelector('#panel-content')
      ?.parentElement as HTMLElement;

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent).toContain('2 active');
    expect(content.className).toContain('hidden');
    expect(content.className).toContain('lg:block');

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(content.className).not.toContain('hidden');
    expect(content.className).toContain('lg:block');
  });
});
