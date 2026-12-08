import { Injectable, inject } from '@angular/core';
import { CatalogSearchService } from '../catalog/catalog-search.service';
import { DecklistReview, reviewDecklist } from './decklist-review';

/**
 * Reviews a pasted decklist against the browser catalog index. Deck concerns stay out of the
 * search service; this reviewer borrows the shared index and exposes its preparing signals.
 */
@Injectable({ providedIn: 'root' })
export class DecklistReviewService {
  private readonly _catalog = inject(CatalogSearchService);

  readonly preparing = this._catalog.preparing;
  readonly preparedCards = this._catalog.preparedCards;

  async review(text: string, deckLocationIds: ReadonlySet<string>): Promise<DecklistReview> {
    const index = await this._catalog.catalogIndex();
    return reviewDecklist(text, index, deckLocationIds);
  }
}
