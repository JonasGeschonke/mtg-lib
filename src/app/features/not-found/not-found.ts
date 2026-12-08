import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink, HlmButtonImports, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-empty-state
      icon="lucideSearch"
      headingLevel="h1"
      title="Page not found"
      description="The page you were looking for does not exist or has moved."
    >
      <a hlmBtn routerLink="/dashboard">Back to Dashboard</a>
    </app-empty-state>
  `,
})
export class NotFound {}
