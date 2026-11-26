import { ChangeDetectionStrategy, Component } from '@angular/core';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';

@Component({
  selector: 'app-decks',
  imports: [EmptyState, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Decks" description="Build and track Decks from your Collection." />

    <div class="mt-6">
      <app-empty-state
        icon="lucideLayers"
        title="No Decks yet"
        description="The deck builder arrives in a later milestone. Decks will also appear as leaf Locations."
      />
    </div>
  `,
})
export class Decks {}
