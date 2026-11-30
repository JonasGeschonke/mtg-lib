import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingState } from '../../shared/ui/loading-state/loading-state';

/**
 * Canonical scan landing for printed QR Labels.
 *
 * The label URL stays stable as `/l/{id}`; a signed-in scan moves on to the Location page. The auth
 * guard handles signed-out scans first and returns to this URL after sign-in.
 */
@Component({
  selector: 'app-scan-landing',
  imports: [LoadingState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="flex min-h-dvh items-center justify-center">
    <app-loading-state label="Opening Location…" />
  </div>`,
})
export class ScanLanding {
  private readonly _route = inject(ActivatedRoute);
  private readonly _router = inject(Router);

  constructor() {
    const id = this._route.snapshot.paramMap.get('id');
    void this._router.navigate(id ? ['/locations', id] : ['/locations'], { replaceUrl: true });
  }
}
