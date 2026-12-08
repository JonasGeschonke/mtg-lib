import { Directive } from '@angular/core';

/**
 * Shared styling for native `<select>` controls. Feature screens add only layout classes such as
 * `w-full` or `mt-2`; the border, height, typography, and focus treatment live here.
 */
@Directive({
  selector: 'select[appSelect]',
  host: {
    class:
      'h-9 rounded-md border border-input bg-transparent px-2.5 text-sm shadow-xs transition-[color,box-shadow] disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive dark:bg-input/30',
  },
})
export class AppSelect {}
