import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideLibrary } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ErrorState } from '../../shared/ui/error-state/error-state';

/**
 * Shown when `config.json` is missing or invalid. The app cannot reach
 * Supabase until an operator fixes the runtime configuration.
 */
@Component({
  selector: 'app-config-error',
  imports: [NgIcon, HlmButtonImports, ErrorState],
  providers: [provideIcons({ lucideLibrary })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-dvh flex-col items-center justify-center bg-muted/30 px-4 py-10">
      <div class="w-full max-w-lg space-y-6">
        <div class="flex flex-col items-center gap-3 text-center">
          <span
            class="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm"
          >
            <ng-icon name="lucideLibrary" class="text-xl" aria-hidden="true" />
          </span>
          <div class="space-y-1">
            <p class="text-lg font-semibold tracking-tight">MTG Library</p>
            <p class="text-sm text-muted-foreground">Runtime configuration required</p>
          </div>
        </div>

        <app-error-state
          title="Configuration could not be loaded"
          [message]="message()"
          [showRetry]="true"
          retryLabel="Reload"
          headingLevel="h1"
          (retry)="reload()"
        />

        <div class="space-y-2 text-sm text-muted-foreground">
          <p>
            Create or fix <code class="rounded bg-muted px-1 py-0.5">config.json</code> next to
            <code class="rounded bg-muted px-1 py-0.5">index.html</code> and reload.
          </p>
          <p>
            It needs <code class="rounded bg-muted px-1 py-0.5">supabaseUrl</code>,
            <code class="rounded bg-muted px-1 py-0.5">supabaseAnonKey</code>, and
            <code class="rounded bg-muted px-1 py-0.5">publicBaseUrl</code>. See
            <code class="rounded bg-muted px-1 py-0.5">docs/development.md</code>.
          </p>
        </div>
      </div>
    </div>
  `,
})
export class ConfigError {
  readonly message = input<string>(
    'config.json is missing. The app needs a Supabase URL, anon key, and public base URL before it can start.',
  );

  reload(): void {
    location.reload();
  }
}
