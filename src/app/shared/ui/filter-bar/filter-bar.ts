import { Directive } from '@angular/core';

/**
 * The shared responsive filter bar: stacked controls below the large breakpoint, one row at and
 * above it. Both Loans and the other list screens use this so the layout switches together.
 */
@Directive({
  selector: '[appFilterBar]',
  host: {
    class: 'flex flex-col gap-3 lg:flex-row lg:items-end',
  },
})
export class FilterBar {}
