import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';

/**
 * Canonical scan landing for printed QR Labels.
 *
 * The label URL stays stable as `/l/{id}`; a signed-in scan moves on to the Location page. The auth
 * guard handles signed-out scans first and returns to this URL after sign-in.
 */
@Component({
  selector: 'app-scan-landing',
  imports: [RouterLink, HlmButtonImports, ErrorState, LoadingState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-dvh items-center justify-center px-4">
      @if (errorMessage(); as message) {
        <div class="w-full max-w-lg space-y-4">
          <app-error-state
            title="Location could not be opened"
            [message]="message"
            [showRetry]="true"
            (retry)="open()"
          />
          <div class="text-center">
            <a hlmBtn variant="outline" routerLink="/dashboard">Back to Dashboard</a>
          </div>
        </div>
      } @else {
        <app-loading-state label="Opening Location…" />
      }
    </div>
  `,
})
export class ScanLanding {
  private readonly _route = inject(ActivatedRoute);
  private readonly _router = inject(Router);

  readonly errorMessage = signal<string | null>(null);

  constructor() {
    void this.open();
  }

  async open(): Promise<void> {
    this.errorMessage.set(null);

    const id = this._route.snapshot.paramMap.get('id');

    try {
      const opened = await this._router.navigate(id ? ['/locations', id] : ['/locations'], {
        replaceUrl: true,
      });

      if (!opened) {
        this.errorMessage.set(
          'The scan resolved, but the Location page could not be opened. Check the label or return to the Dashboard.',
        );
      }
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error && error.message.length > 0
          ? error.message
          : 'The scan could not be opened. Check the label or return to the Dashboard.',
      );
    }
  }
}
