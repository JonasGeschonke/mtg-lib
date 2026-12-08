import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';

/** Shared loading state with an accessible status label. */
@Component({
  selector: 'app-loading-state',
  imports: [HlmSpinnerImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex min-h-40 flex-col items-center justify-center gap-3 text-muted-foreground"
      role="status"
      aria-live="polite"
    >
      <hlm-spinner aria-hidden="true" />
      <p class="text-sm">{{ label() }}</p>
    </div>
  `,
})
export class LoadingState {
  readonly label = input<string>('Loading…');
}
