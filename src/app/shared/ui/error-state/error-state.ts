import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { InlineError } from '../inline-error/inline-error';

/** Page-level error state with an optional retry action. */
@Component({
  selector: 'app-error-state',
  imports: [InlineError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-inline-error
      [title]="title()"
      [message]="message()"
      [showRetry]="showRetry()"
      [retryLabel]="retryLabel()"
      [headingLevel]="headingLevel()"
      (retry)="retry.emit()"
    />
  `,
})
export class ErrorState {
  readonly title = input<string>('Something went wrong');
  readonly message = input.required<string>();
  readonly showRetry = input<boolean>(false);
  readonly retryLabel = input<string>('Try again');
  readonly headingLevel = input<'h1' | 'h2'>('h2');
  readonly retry = output<void>();
}
