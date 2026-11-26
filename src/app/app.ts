import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HlmToaster } from '@spartan-ng/helm/sonner';
import { AppConfigService } from './core/runtime-config/app-config.service';
import { ConfigError } from './features/config-error/config-error';
import { LoadingState } from './shared/ui/loading-state/loading-state';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, HlmToaster, ConfigError, LoadingState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (config.state()) {
      @case ('ready') {
        <router-outlet />
      }
      @case ('error') {
        <app-config-error
          [message]="config.error() ?? 'Runtime configuration could not be loaded.'"
        />
      }
      @default {
        <div class="flex min-h-dvh items-center justify-center">
          <app-loading-state label="Loading configuration…" />
        </div>
      }
    }

    <hlm-toaster />
  `,
})
export class App {
  protected readonly config = inject(AppConfigService);
}
