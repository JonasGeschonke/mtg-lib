import { computed, Directive, input } from '@angular/core';

export type FilterChipVariant = 'chip' | 'segment';

/**
 * A pressed-state filter control. Renders a real `<button>` with `aria-pressed`, at least a 24px
 * target, and the shared selected/unselected styling used by every filter surface.
 */
@Directive({
  selector: 'button[appFilterChip]',
  host: {
    type: 'button',
    '[attr.aria-pressed]': 'pressed()',
    '[class]': '_classes()',
  },
})
export class FilterChip {
  readonly pressed = input(false);
  readonly variant = input<FilterChipVariant>('chip');

  protected readonly _classes = computed(() => {
    const base =
      'inline-flex min-h-6 items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50';

    if (this.variant() === 'segment') {
      return `${base} rounded-md px-3 py-1.5 text-sm font-medium ${
        this.pressed() ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
      }`;
    }

    return `${base} rounded-full border px-3 py-1 text-xs ${
      this.pressed()
        ? 'border-primary bg-primary text-primary-foreground'
        : 'border-border text-foreground hover:bg-muted'
    }`;
  });
}

/** Labels a related set of filter controls for assistive technology. */
@Directive({
  selector: '[appFilterGroup]',
  host: {
    role: 'group',
    '[attr.aria-label]': 'appFilterGroup()',
  },
})
export class FilterGroup {
  readonly appFilterGroup = input.required<string>();
}
