import { ChangeDetectionStrategy, Component } from '@angular/core';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';

@Component({
  selector: 'app-locations',
  imports: [EmptyState, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      title="Locations"
      description="The places that hold your Card Copies, as a tree."
    />

    <div class="mt-6">
      <app-empty-state
        icon="lucideMapPin"
        title="No Locations yet"
        description="Cases, binders, boxes, and shelves will appear here. Decks become leaf Locations once assembled."
      />
    </div>
  `,
})
export class Locations {}
