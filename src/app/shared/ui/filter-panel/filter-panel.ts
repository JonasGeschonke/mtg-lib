import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideChevronUp, lucideSlidersHorizontal } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';

/**
 * The shared filter panel. On large screens the controls are always visible; below the large
 * breakpoint they collapse behind a toggle that reports how many filters are active.
 */
@Component({
  selector: 'app-filter-panel',
  imports: [NgIcon, HlmBadgeImports],
  providers: [provideIcons({ lucideChevronDown, lucideChevronUp, lucideSlidersHorizontal })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="surface-panel p-4">
      <button
        type="button"
        class="flex min-h-9 w-full items-center justify-between gap-2 text-left lg:hidden"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="panelId"
        (click)="toggle()"
      >
        <span class="flex items-center gap-2 font-semibold">
          <ng-icon name="lucideSlidersHorizontal" class="text-muted-foreground" />
          {{ heading() }}
        </span>
        <span class="flex items-center gap-2 text-sm text-muted-foreground">
          @if (activeCount() > 0) {
            <span hlmBadge variant="secondary">{{ activeCount() }} active</span>
          }
          <ng-icon [name]="open() ? 'lucideChevronUp' : 'lucideChevronDown'" />
        </span>
      </button>

      <div [id]="panelId" [class.hidden]="!open()" class="lg:block">
        <div class="flex items-center justify-between gap-2 pb-4 max-lg:hidden">
          <h2 class="font-semibold">{{ heading() }}</h2>
          @if (activeCount() > 0) {
            <span hlmBadge variant="secondary">{{ activeCount() }} active</span>
          }
        </div>
        <ng-content />
      </div>
    </div>
  `,
})
export class FilterPanel {
  private static _nextId = 0;

  readonly heading = input('Filters');
  readonly activeCount = input(0);
  readonly panelId = `filter-panel-${FilterPanel._nextId++}`;
  readonly open = signal(false);

  toggle(): void {
    this.open.update((open) => !open);
  }
}
