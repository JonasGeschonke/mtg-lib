import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleAlert } from '@ng-icons/lucide';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButtonImports } from '@spartan-ng/helm/button';

/** Shared error state with an optional retry action. */
@Component({
  selector: 'app-error-state',
  imports: [HlmAlertImports, HlmButtonImports, NgIcon],
  providers: [provideIcons({ lucideCircleAlert })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div hlmAlert variant="destructive">
      <ng-icon name="lucideCircleAlert" />
      <h2 hlmAlertTitle class="text-base font-semibold">{{ title() }}</h2>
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
export class ErrorState {
  readonly title = input<string>('Something went wrong');
  readonly message = input.required<string>();
  readonly showRetry = input<boolean>(false);
  readonly retryLabel = input<string>('Try again');
  readonly retry = output<void>();
}
