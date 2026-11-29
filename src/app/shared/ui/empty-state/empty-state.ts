import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArchive,
  lucideBoxes,
  lucideCircleAlert,
  lucideLayers,
  lucideLibrary,
  lucideMapPin,
  lucideSearch,
} from '@ng-icons/lucide';
import { HlmEmptyImports } from '@spartan-ng/helm/empty';

/** Shared empty state for pages that have no records yet. */
@Component({
  selector: 'app-empty-state',
  imports: [HlmEmptyImports, NgIcon],
  providers: [
    provideIcons({
      lucideArchive,
      lucideBoxes,
      lucideCircleAlert,
      lucideLayers,
      lucideLibrary,
      lucideMapPin,
      lucideSearch,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <hlm-empty class="border bg-card/40">
      <hlm-empty-header>
        <hlm-empty-media variant="icon">
          <ng-icon [name]="icon()" />
        </hlm-empty-media>
        <div hlmEmptyTitle>{{ title() }}</div>
        <div hlmEmptyDescription>{{ description() }}</div>
      </hlm-empty-header>
      <hlm-empty-content>
        <ng-content />
      </hlm-empty-content>
    </hlm-empty>
  `,
})
export class EmptyState {
  readonly icon = input<string>('lucideCircleAlert');
  readonly title = input.required<string>();
  readonly description = input.required<string>();
}
