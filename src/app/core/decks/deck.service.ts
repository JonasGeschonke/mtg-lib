import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../supabase/supabase.service';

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

export interface DeckSlot extends DeckCardSummary {
  readonly id: string;
  readonly state: DeckSlotState;
  readonly copyId: string | null;
  readonly note: string | null;
  readonly createdAt: string;
  readonly commanderPosition: number | null;
}

export interface DeckCommander extends DeckCardSummary {
  readonly position: number;
}

export interface DeckCounts {
  readonly slots: number;
  readonly commanders: number;
  readonly cards: number;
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
  }): Promise<DeckDetail> {
    const name = input.name.trim();
    if (name.length === 0) {
      throw new Error('A Deck needs a name.');
    }

    const { data, error } = await this._client.rpc('create_deck', {
      deck_name: name,
      deck_format: input.format,
      deck_notes: input.notes,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    return data as DeckDetail;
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
}
