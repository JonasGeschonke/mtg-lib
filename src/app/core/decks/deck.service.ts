import { Injectable, inject } from '@angular/core';
import type { CardCondition, CardFinish } from '../catalog/catalog-search.service';
import { SupabaseService } from '../supabase/supabase.service';
import type { DeckCreationSlot, DeckCreationWarning } from './decklist-create';

export type DeckFormat = 'commander';
export type DeckSlotState = 'planned' | 'assigned';

export const DECK_FORMATS: readonly { value: DeckFormat; label: string }[] = [
  { value: 'commander', label: 'Commander' },
];

export type DeckWarningCode =
  | 'deck_size'
  | 'commander_missing'
  | 'commander_pairing'
  | 'color_identity'
  | 'singleton'
  | 'banned'
  | 'planned_overlap';

export interface DeckRef {
  readonly id: string;
  readonly name: string;
}

/** A validation warning; severity is always warning because validation never blocks a save. */
export interface DeckWarning {
  readonly code: DeckWarningCode;
  readonly message: string;
  readonly cardId?: string;
  readonly cardIds?: string[];
  readonly deckIds?: DeckRef[];
  readonly count?: number;
}

export interface DeckCardSummary {
  readonly cardId: string;
  readonly cardName: string;
  readonly manaCost: string | null;
  readonly manaValue: number | null;
  readonly typeLine: string | null;
  readonly oracleText: string | null;
  readonly colorIdentity: string[];
  readonly alsoPlannedIn: DeckRef[];
}

export interface AssignedPrinting {
  readonly id: string;
  readonly setCode: string;
  readonly setName: string | null;
  readonly collectorNumber: string;
}

/** The physical Card Copy behind an assigned Deck Slot. */
export interface AssignedCopy {
  readonly id: string;
  readonly finish: CardFinish | null;
  readonly condition: CardCondition | null;
  readonly language: string | null;
  readonly isProxy: boolean;
  readonly printing: AssignedPrinting | null;
}

export interface DeckSlot extends DeckCardSummary {
  readonly id: string;
  readonly state: DeckSlotState;
  readonly copyId: string | null;
  readonly assignedCopy: AssignedCopy | null;
  readonly note: string | null;
  readonly createdAt: string;
  readonly commanderPosition: number | null;
}

/** A Card Copy the signed-in User could assign, and the Deck that currently holds it. */
export interface DeckCopyCandidate {
  readonly id: string;
  readonly cardId: string;
  readonly cardName: string;
  readonly finish: CardFinish | null;
  readonly condition: CardCondition | null;
  readonly language: string | null;
  readonly isProxy: boolean;
  readonly createdAt: string;
  readonly printing: AssignedPrinting | null;
  readonly location: {
    readonly id: string;
    readonly name: string;
    readonly parentId: string | null;
  };
  readonly ownerName: string | null;
  readonly custodianName: string | null;
  readonly assignedDeck: (DeckRef & { readonly slotId: string }) | null;
}

export interface DeckSlotAssignment {
  readonly slotId: string;
  readonly copyId: string;
}

export interface DeckCommander extends DeckCardSummary {
  readonly position: number;
}

export interface DeckCounts {
  readonly slots: number;
  readonly commanders: number;
  readonly cards: number;
  readonly assignedSlots: number;
  readonly plannedSlots: number;
  readonly warningCount: number;
}

export interface DeckDetail {
  readonly id: string;
  readonly name: string;
  readonly format: DeckFormat;
  readonly formatName: string;
  readonly notes: string | null;
  readonly parentId: string | null;
  readonly archivedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly creatorName: string | null;
  readonly slots: DeckSlot[];
  readonly commanders: DeckCommander[];
  readonly warnings: DeckWarning[];
  /** Pasted lines that could not become Slots when the Deck was created, kept for later fixes. */
  readonly creationWarnings: DeckCreationWarning[];
  readonly counts: DeckCounts;
}

export interface DeckSummary {
  readonly id: string;
  readonly name: string;
  readonly format: DeckFormat;
  readonly formatName: string;
  readonly notes: string | null;
  readonly archivedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly creatorName: string | null;
  readonly slotCount: number;
  readonly commanderCount: number;
  readonly cardCount: number;
  readonly commanderNames: string[];
  readonly warnings: DeckWarning[];
  readonly warningCount: number;
}

export function warningCodeLabel(code: DeckWarningCode): string {
  switch (code) {
    case 'deck_size':
      return 'Deck size';
    case 'commander_missing':
      return 'Commander';
    case 'commander_pairing':
      return 'Pairing';
    case 'color_identity':
      return 'Color identity';
    case 'singleton':
      return 'Singleton';
    case 'banned':
      return 'Banned';
    case 'planned_overlap':
      return 'Planned elsewhere';
  }
}

export function formatCardCount(count: number): string {
  return `${count} ${count === 1 ? 'card' : 'cards'}`;
}

export function colorIdentityLabel(identity: readonly string[]): string {
  return identity.length === 0 ? 'Colorless' : identity.join('');
}

@Injectable({ providedIn: 'root' })
export class DeckService {
  private readonly _client = inject(SupabaseService).client;

  async listDecks(includeArchived = false): Promise<DeckSummary[]> {
    const { data, error } = await this._client.rpc('list_decks', {
      include_archived: includeArchived,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data ?? []) as DeckSummary[];
  }

  async getDeck(id: string): Promise<DeckDetail | null> {
    const { data, error } = await this._client.rpc('deck_detail', { target_id: id });

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data as DeckDetail | null) ?? null;
  }

  async createDeck(input: {
    readonly name: string;
    readonly format: DeckFormat;
    readonly notes: string | null;
    readonly creationWarnings?: readonly DeckCreationWarning[];
  }): Promise<DeckDetail> {
    const name = input.name.trim();
    if (name.length === 0) {
      throw new Error('A Deck needs a name.');
    }

    const { data, error } = await this._client.rpc('create_deck', {
      deck_name: name,
      deck_format: input.format,
      deck_notes: input.notes,
      deck_creation_warnings: [...(input.creationWarnings ?? [])],
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
  }

  /**
   * Creates a Deck from a reviewed pasted decklist, then adds one planned Slot per resolved
   * Card. Lines that did not resolve travel with the Deck so its page can show them later.
   */
  async createDeckFromReview(input: {
    readonly name: string;
    readonly format: DeckFormat;
    readonly notes: string | null;
    readonly slots: readonly DeckCreationSlot[];
    readonly warnings: readonly DeckCreationWarning[];
  }): Promise<DeckDetail> {
    let deck = await this.createDeck({
      name: input.name,
      format: input.format,
      notes: input.notes,
      creationWarnings: input.warnings,
    });

    for (const slot of input.slots) {
      let remaining = Math.max(1, Math.trunc(slot.quantity));

      // add_deck_slots caps one call at 99; split larger totals so no parsed quantity is lost.
      try {
        while (remaining > 0) {
          const quantity = Math.min(99, remaining);
          deck = await this.addSlots(deck.id, slot.cardId, quantity);
          remaining -= quantity;
        }
      } catch (error) {
        throw new DeckCreationIncompleteError(deck, error);
      }
    }

    return deck;
  }

  async updateDeck(
    id: string,
    input: { readonly name: string; readonly format: DeckFormat; readonly notes: string | null },
  ): Promise<DeckDetail> {
    const name = input.name.trim();
    if (name.length === 0) {
      throw new Error('A Deck needs a name.');
    }

    const { data, error } = await this._client.rpc('update_deck', {
      target_id: id,
      deck_name: name,
      deck_format: input.format,
      deck_notes: input.notes,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
  }

  async archiveDeck(id: string, destinationId: string | null): Promise<DeckDetail> {
    const { data, error } = await this._client.rpc('archive_deck', {
      target_id: id,
      destination_id: destinationId,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
  }

  async restoreDeck(id: string): Promise<DeckDetail> {
    const { data, error } = await this._client.rpc('restore_deck', { target_id: id });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
  }

  async addSlots(
    deckId: string,
    cardId: string,
    quantity = 1,
    note: string | null = null,
  ): Promise<DeckDetail> {
    const { data, error } = await this._client.rpc('add_deck_slots', {
      target_deck_id: deckId,
      target_card_id: cardId,
      quantity,
      slot_note: note,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
  }

  async removeSlot(slotId: string): Promise<DeckDetail> {
    const { data, error } = await this._client.rpc('remove_deck_slot', {
      target_slot_id: slotId,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
  }

  async setCommanders(deckId: string, cardIds: readonly string[]): Promise<DeckDetail> {
    const { data, error } = await this._client.rpc('set_deck_commanders', {
      target_deck_id: deckId,
      commander_card_ids: [...cardIds],
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
  }

  /** Active copies owned by the signed-in User that could fill this Deck's planned Slots. */
  async listCopyCandidates(deckId: string): Promise<DeckCopyCandidate[]> {
    const { data, error } = await this._client.rpc('list_deck_copy_candidates', {
      target_deck_id: deckId,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data ?? []) as DeckCopyCandidate[];
  }

  /**
   * Assigns one copy to a planned Slot. A copy in another Deck is only moved when the caller
   * confirms the cross-Deck move; the database refuses the assignment otherwise.
   */
  async assignSlot(slotId: string, copyId: string, confirmConflict = false): Promise<DeckDetail> {
    const { data, error } = await this._client.rpc('assign_deck_slot', {
      target_slot_id: slotId,
      target_copy_id: copyId,
      confirm_conflict: confirmConflict,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
  }

  /** Assigns several copies in one transaction; confirmation covers every cross-Deck move. */
  async assignSlots(
    deckId: string,
    assignments: readonly DeckSlotAssignment[],
    confirmConflict = false,
  ): Promise<DeckDetail> {
    const { data, error } = await this._client.rpc('assign_deck_slots', {
      target_deck_id: deckId,
      assignments: assignments.map((assignment) => ({ ...assignment })),
      confirm_conflict: confirmConflict,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
  }

  /** Releases a Slot; without a destination the copy stays in its current Location. */
  async unassignSlot(slotId: string, destinationId: string | null): Promise<DeckDetail> {
    const { data, error } = await this._client.rpc('unassign_deck_slot', {
      target_slot_id: slotId,
      destination_id: destinationId,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
  }
}

/** A Slot is physically present once a Card Copy is assigned to it. */
export function isPresentSlot(slot: DeckSlot): boolean {
  return slot.state === 'assigned' && slot.copyId !== null;
}

/** The Deck exists, but not every planned Slot from the review could be added. */
export class DeckCreationIncompleteError extends Error {
  constructor(
    readonly deck: DeckDetail,
    cause: unknown,
  ) {
    super(
      `The Deck "${deck.name}" was created, but some planned Cards could not be added. Open the Deck to finish adding them.`,
      { cause },
    );
    this.name = 'DeckCreationIncompleteError';
  }
}

/** Physical copy summary for the Deck page, such as "CMR · 12 · foil · LP". */
export function assignedCopyLabel(copy: AssignedCopy): string {
  const parts: string[] = [];

  if (copy.printing !== null) {
    parts.push(copy.printing.setCode.toUpperCase(), copy.printing.collectorNumber);
  } else {
    parts.push('No specific Printing');
  }

  if (copy.isProxy) {
    parts.push('Proxy');
  } else {
    if (copy.finish !== null) parts.push(copy.finish);
    if (copy.condition !== null) parts.push(copy.condition);
  }

  return parts.join(' · ');
}
