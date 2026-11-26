import { ChangeDetectionStrategy, Component } from '@angular/core';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';

@Component({
  selector: 'app-collection',
  imports: [EmptyState, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Collection" description="Card Copies you own, wherever they are." />

    <div class="mt-6">
      <app-empty-state
        icon="lucideBoxes"
        title="Your Collection is empty"
        description="Card entry, imports, and filtering will build out this page in later milestones."
      />
    </div>
  `,
})
export class Collection {}
