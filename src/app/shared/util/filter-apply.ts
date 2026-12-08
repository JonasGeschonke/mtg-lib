import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime } from 'rxjs';

export const FILTER_APPLY_DELAY = 300;

/**
 * Debounced filter application shared by the list screens. Call inside an injection context; the
 * returned function queues an apply. Text inputs auto-apply through this instead of waiting for a
 * submit button, matching selects and chips.
 */
export function debouncedFilter(callback: () => void, delayMs = FILTER_APPLY_DELAY): () => void {
  const trigger = new Subject<void>();

  trigger.pipe(debounceTime(delayMs), takeUntilDestroyed()).subscribe(callback);

  return () => trigger.next();
}
