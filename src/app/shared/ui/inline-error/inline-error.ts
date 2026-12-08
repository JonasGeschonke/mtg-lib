import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
  output,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleAlert } from '@ng-icons/lucide';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButtonImports } from '@spartan-ng/helm/button';

/**
 * Shared inline failure message. Announced through the alert's `role="alert"` and scrolled
 * into view when it appears inside a scrollable dialog body.
 */
@Component({
  selector: 'app-inline-error',
  imports: [HlmAlertImports, HlmButtonImports, NgIcon],
  providers: [provideIcons({ lucideCircleAlert })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ':host { display: block; }',
  template: `
    <div hlmAlert variant="destructive">
      <ng-icon name="lucideCircleAlert" aria-hidden="true" />
      @if (headingLevel() === 'h1') {
        <h1 hlmAlertTitle class="text-lg font-semibold">{{ title() }}</h1>
      } @else if (headingLevel() === 'h2') {
        <h2 hlmAlertTitle class="text-base font-semibold">{{ title() }}</h2>
      } @else {
        <h3 hlmAlertTitle>{{ title() }}</h3>
      }
      <p hlmAlertDescription>{{ message() }}</p>
      @if (showRetry()) {
        <div hlmAlertAction>
          <button hlmBtn variant="outline" size="sm" type="button" (click)="retry.emit()">
            {{ retryLabel() }}
          </button>
        </div>
      }
    </div>
  `,
})
export class InlineError {
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly showRetry = input<boolean>(false);
  readonly retryLabel = input<string>('Try again');
  /** Page-level errors use an `h2`; standalone pages use `h1`; inline errors sit under a section heading. */
  readonly headingLevel = input<'h1' | 'h2' | 'h3'>('h3');
  readonly retry = output<void>();

  constructor() {
    afterRenderEffect(() => {
      // Re-run when the message changes so a repeat failed submit is visible again.
      this.message();
      // `scrollIntoView` is missing in jsdom, so guard it for unit tests.
      this._host.nativeElement.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    });
  }
}
