import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  DecklistCandidate,
  DecklistReview,
  DecklistReviewLine,
} from '../../../core/decks/decklist-review';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { InlineBusy } from '../../../shared/ui/inline-busy/inline-busy';
import { InlineError } from '../../../shared/ui/inline-error/inline-error';

type BadgeVariant = 'secondary' | 'outline' | 'destructive';

interface LinePresentation {
  readonly label: string;
  readonly variant: BadgeVariant;
  readonly detail: string;
  readonly className: string;
}

const BASE_LINE_CLASS = 'rounded-lg border p-3';

/** One status-to-presentation map keeps the label, badge, detail, and row tint in step. */
function linePresentation(line: DecklistReviewLine): LinePresentation {
  switch (line.status) {
    case 'covered':
      return {
        label: 'Covered',
        variant: 'secondary',
        detail:
          line.assignedCopies > 0
            ? `You own ${line.ownedCopies} · ${line.assignedCopies} in other Decks`
            : `You own ${line.ownedCopies}`,
        className: `${BASE_LINE_CLASS} border-primary/30 bg-primary/5`,
      };
    case 'short':
      return {
        label: `Short by ${line.shortBy}`,
        variant: 'outline',
        detail:
          line.assignedCopies > 0
            ? `You own ${line.ownedCopies} · ${line.assignedCopies} in other Decks`
            : `You own ${line.ownedCopies}`,
        className: `${BASE_LINE_CLASS} border-amber-500/40 bg-amber-500/5`,
      };
    case 'unowned':
      return {
        label: 'Not in Collection',
        variant: 'outline',
        detail: "You don't own this Card.",
        className: `${BASE_LINE_CLASS} border-border bg-muted/20`,
      };
    case 'ambiguous':
      return {
        label: 'Ambiguous',
        variant: 'outline',
        detail: `Matches ${line.candidates.map(candidateLabel).join(', ')}`,
        className: `${BASE_LINE_CLASS} border-amber-500/40 bg-amber-500/5`,
      };
    case 'unresolved':
      return {
        label: 'Unknown Card',
        variant: 'destructive',
        detail: 'No Card matches this name.',
        className: `${BASE_LINE_CLASS} border-destructive/40 bg-destructive/5`,
      };
    case 'unreadable':
      return {
        label: 'Unreadable',
        variant: 'destructive',
        detail: line.warning ?? 'This line could not be read.',
        className: `${BASE_LINE_CLASS} border-destructive/40 bg-destructive/5`,
      };
  }
}

@Component({
  selector: 'app-decklist-review',
  imports: [HlmBadgeImports, InlineBusy, InlineError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './decklist-review.html',
})
export class DecklistReviewComponent {
  readonly review = input<DecklistReview | null>(null);
  readonly preparing = input(false);
  readonly preparedCards = input(0);
  readonly errorMessage = input<string | null>(null);

  readonly preparingLabel = computed(
    () =>
      `Preparing the local catalog on this device… ${this.preparedCards()} ${this.preparedCards() === 1 ? 'Card' : 'Cards'} loaded`,
  );

  readonly summary = computed(() => {
    const totals = this.review()?.totals;
    if (totals === undefined) return [];

    const parts = [
      `${totals.totalQuantity} ${totals.totalQuantity === 1 ? 'card' : 'cards'}`,
      `${totals.unownedCopies} not in your Collection`,
    ];
    if (totals.shortCopies > 0) parts.push(`${totals.shortCopies} short`);
    if (totals.coveredLines > 0) parts.push(countLabel(totals.coveredLines, 'covered line'));
    if (totals.shortLines > 0) parts.push(countLabel(totals.shortLines, 'short line'));
    if (totals.unownedLines > 0) parts.push(countLabel(totals.unownedLines, 'unowned line'));
    if (totals.ambiguousLines > 0) parts.push(countLabel(totals.ambiguousLines, 'ambiguous line'));
    if (totals.unresolvedLines > 0)
      parts.push(countLabel(totals.unresolvedLines, 'unresolved line'));
    if (totals.unreadableLines > 0)
      parts.push(countLabel(totals.unreadableLines, 'unreadable line'));

    return parts;
  });

  presentation(line: DecklistReviewLine): LinePresentation {
    return linePresentation(line);
  }

  printingLabel(line: DecklistReviewLine): string | null {
    if (line.setCode === null) return null;
    const set = line.setCode.toUpperCase();
    return line.collectorNumber === null ? `(${set})` : `(${set}) ${line.collectorNumber}`;
  }
}

function candidateLabel(candidate: DecklistCandidate): string {
  const set = candidate.setCodes[0]?.toUpperCase();
  return set === undefined ? candidate.name : `${candidate.name} (${set})`;
}

function countLabel(count: number, singular: string): string {
  return `${count} ${count === 1 ? singular : `${singular}s`}`;
}
