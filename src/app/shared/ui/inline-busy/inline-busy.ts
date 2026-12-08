import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';

/** Inline busy indicator for refreshing a result list without replacing it. */
@Component({
  selector: 'app-inline-busy',
  imports: [HlmSpinnerImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="inline-flex items-center gap-1.5 text-sm text-muted-foreground"
      role="status"
      aria-live="polite"
    >
      <hlm-spinner aria-hidden="true" />
      {{ label() }}
    </span>
  `,
})
export class InlineBusy {
  readonly label = input('Updating…');
}
