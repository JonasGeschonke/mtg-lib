import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';

/** Shared page indicator with Previous/Next controls for any paged list. */
@Component({
  selector: 'app-pagination',
  imports: [HlmButtonImports, NgIcon],
  providers: [provideIcons({ lucideChevronLeft, lucideChevronRight })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-wrap items-center justify-between' },
  template: `
    <p class="text-sm text-muted-foreground">Page {{ page() }} of {{ totalPages() }}</p>
    <div class="flex gap-2">
      <button
        hlmBtn
        variant="outline"
        size="sm"
        type="button"
        [disabled]="disabled() || page() <= 1"
        (click)="previous.emit()"
      >
        @if (showIcons()) {
          <ng-icon name="lucideChevronLeft" />
        }
        {{ previousLabel() }}
      </button>
      <button
        hlmBtn
        variant="outline"
        size="sm"
        type="button"
        [disabled]="disabled() || page() >= totalPages()"
        (click)="next.emit()"
      >
        {{ nextLabel() }}
        @if (showIcons()) {
          <ng-icon name="lucideChevronRight" />
        }
      </button>
    </div>
  `,
})
export class Pagination {
  readonly page = input.required<number>();
  readonly totalPages = input.required<number>();
  readonly previousLabel = input('Previous');
  readonly nextLabel = input('Next');
  readonly showIcons = input(true);
  /** Blocks paging independently of the current page, such as while a request is in flight. */
  readonly disabled = input(false);

  readonly previous = output<void>();
  readonly next = output<void>();
}
