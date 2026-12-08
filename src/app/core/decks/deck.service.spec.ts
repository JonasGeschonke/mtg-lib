import { TestBed } from '@angular/core/testing';
import { SupabaseService } from '../supabase/supabase.service';
import {
  DeckService,
  colorIdentityLabel,
  formatCardCount,
  warningCodeLabel,
  isPresentSlot,
  assignedCopyLabel,
} from './deck.service';

function configure(client: unknown): DeckService {
  TestBed.configureTestingModule({
    providers: [{ provide: SupabaseService, useValue: { client } }],
  });
  return TestBed.inject(DeckService);
}

describe('Deck helpers', () => {
  it('labels warning codes with Deck terminology', () => {
    expect(warningCodeLabel('planned_overlap')).toBe('Planned elsewhere');
    expect(warningCodeLabel('commander_pairing')).toBe('Pairing');
  });

  it('pluralizes planned card counts', () => {
    expect(formatCardCount(1)).toBe('1 card');
    expect(formatCardCount(100)).toBe('100 cards');
  });

  it('renders a color identity union', () => {
    expect(colorIdentityLabel([])).toBe('Colorless');
    expect(colorIdentityLabel(['W', 'U'])).toBe('WU');
  });
});

describe('DeckService', () => {
  it('lists Decks and optionally includes archived ones', async () => {
    const decks = [{ id: 'deck-1', name: 'Test Deck' }];
    const rpc = vi.fn().mockResolvedValue({ data: decks, error: null });
    const service = configure({ rpc });

    await expect(service.listDecks(true)).resolves.toEqual(decks);
    expect(rpc).toHaveBeenCalledWith('list_decks', { include_archived: true });
  });

  it('loads one Deck through its detail function', async () => {
    const deck = { id: 'deck-1', name: 'Test Deck' };
    const rpc = vi.fn().mockResolvedValue({ data: deck, error: null });
    const service = configure({ rpc });

    await expect(service.getDeck('deck-1')).resolves.toEqual(deck);
    expect(rpc).toHaveBeenCalledWith('deck_detail', { target_id: 'deck-1' });
  });

  it('creates a Deck with a trimmed name', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'deck-1' }, error: null });
    const service = configure({ rpc });

    await expect(
      service.createDeck({ name: '  Test Deck ', format: 'commander', notes: null }),
    ).resolves.toEqual({ id: 'deck-1' });
    expect(rpc).toHaveBeenCalledWith('create_deck', {
      deck_name: 'Test Deck',
      deck_format: 'commander',
      deck_notes: null,
      deck_creation_warnings: [],
    });
  });

  it('creates a Deck from a review and adds one Slot call per resolved Card quantity', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'deck-1', name: 'Reviewed Deck' }, error: null })
      .mockResolvedValueOnce({ data: { id: 'deck-1', slots: [] }, error: null })
      .mockResolvedValueOnce({ data: { id: 'deck-1', slots: [] }, error: null });
    const service = configure({ rpc });

    await expect(
      service.createDeckFromReview({
        name: 'Reviewed Deck',
        format: 'commander',
        notes: null,
        slots: [
          { cardId: 'card-1', quantity: 4 },
          { cardId: 'card-2', quantity: 12 },
        ],
        warnings: [
          {
            sourceLine: 3,
            original: '1 Forest',
            quantity: 1,
            name: 'Forest',
            setCode: null,
            collectorNumber: null,
            status: 'ambiguous',
            message: 'Matches Forest',
            candidates: [{ cardId: 'forest-a', name: 'Forest', setCodes: ['LEB'] }],
          },
        ],
      }),
    ).resolves.toEqual({ id: 'deck-1', slots: [] });

    expect(rpc).toHaveBeenNthCalledWith(1, 'create_deck', {
      deck_name: 'Reviewed Deck',
      deck_format: 'commander',
      deck_notes: null,
      deck_creation_warnings: [expect.objectContaining({ sourceLine: 3, status: 'ambiguous' })],
    });
    expect(rpc).toHaveBeenNthCalledWith(2, 'add_deck_slots', {
      target_deck_id: 'deck-1',
      target_card_id: 'card-1',
      quantity: 4,
      slot_note: null,
    });
    expect(rpc).toHaveBeenNthCalledWith(3, 'add_deck_slots', {
      target_deck_id: 'deck-1',
      target_card_id: 'card-2',
      quantity: 12,
      slot_note: null,
    });
  });

  it('splits resolved quantities above the database call limit so none are lost', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'deck-1' }, error: null })
      .mockResolvedValueOnce({ data: { id: 'deck-1' }, error: null })
      .mockResolvedValueOnce({ data: { id: 'deck-1' }, error: null });
    const service = configure({ rpc });

    await service.createDeckFromReview({
      name: 'Big Deck',
      format: 'commander',
      notes: null,
      slots: [{ cardId: 'forest', quantity: 150 }],
      warnings: [],
    });

    expect(rpc).toHaveBeenNthCalledWith(2, 'add_deck_slots', {
      target_deck_id: 'deck-1',
      target_card_id: 'forest',
      quantity: 99,
      slot_note: null,
    });
    expect(rpc).toHaveBeenNthCalledWith(3, 'add_deck_slots', {
      target_deck_id: 'deck-1',
      target_card_id: 'forest',
      quantity: 51,
      slot_note: null,
    });
  });

  it('rejects an empty Deck name before calling the database', async () => {
    const rpc = vi.fn();
    const service = configure({ rpc });

    await expect(
      service.updateDeck('deck-1', { name: '   ', format: 'commander', notes: null }),
    ).rejects.toThrow('A Deck needs a name.');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('adds a planned Card with a quantity', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'deck-1' }, error: null });
    const service = configure({ rpc });

    await service.addSlots('deck-1', 'card-1', 2, null);
    expect(rpc).toHaveBeenCalledWith('add_deck_slots', {
      target_deck_id: 'deck-1',
      target_card_id: 'card-1',
      quantity: 2,
      slot_note: null,
    });
  });

  it('replaces commander designations in order', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'deck-1' }, error: null });
    const service = configure({ rpc });

    await service.setCommanders('deck-1', ['commander-1', 'commander-2']);
    expect(rpc).toHaveBeenCalledWith('set_deck_commanders', {
      target_deck_id: 'deck-1',
      commander_card_ids: ['commander-1', 'commander-2'],
    });
  });

  it('archives a Deck with a destination for assigned copies', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'deck-1' }, error: null });
    const service = configure({ rpc });

    await service.archiveDeck('deck-1', 'location-1');
    expect(rpc).toHaveBeenCalledWith('archive_deck', {
      target_id: 'deck-1',
      destination_id: 'location-1',
    });
  });

  it('lists Card Copy candidates for a Deck', async () => {
    const candidates = [{ id: 'copy-1', cardId: 'card-1' }];
    const rpc = vi.fn().mockResolvedValue({ data: candidates, error: null });
    const service = configure({ rpc });

    await expect(service.listCopyCandidates('deck-1')).resolves.toEqual(candidates);
    expect(rpc).toHaveBeenCalledWith('list_deck_copy_candidates', { target_deck_id: 'deck-1' });
  });

  it('assigns one copy and forwards the conflict confirmation', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'deck-1' }, error: null });
    const service = configure({ rpc });

    await service.assignSlot('slot-1', 'copy-1', true);
    expect(rpc).toHaveBeenCalledWith('assign_deck_slot', {
      target_slot_id: 'slot-1',
      target_copy_id: 'copy-1',
      confirm_conflict: true,
    });
  });

  it('assigns several copies in one call', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'deck-1' }, error: null });
    const service = configure({ rpc });

    await service.assignSlots('deck-1', [{ slotId: 'slot-1', copyId: 'copy-1' }]);
    expect(rpc).toHaveBeenCalledWith('assign_deck_slots', {
      target_deck_id: 'deck-1',
      assignments: [{ slotId: 'slot-1', copyId: 'copy-1' }],
      confirm_conflict: false,
    });
  });

  it('unassigns a Slot with an optional destination', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'deck-1' }, error: null });
    const service = configure({ rpc });

    await service.unassignSlot('slot-1', null);
    expect(rpc).toHaveBeenCalledWith('unassign_deck_slot', {
      target_slot_id: 'slot-1',
      destination_id: null,
    });
  });
});

describe('Deck copy helpers', () => {
  const slot = {
    id: 'slot-1',
    state: 'assigned' as const,
    copyId: 'copy-1',
  } as Parameters<typeof isPresentSlot>[0];

  it('treats only assigned Slots as physically present', () => {
    expect(isPresentSlot(slot)).toBe(true);
    expect(isPresentSlot({ ...slot, state: 'planned', copyId: null })).toBe(false);
  });

  it('labels an assigned copy with its printing and finish', () => {
    expect(
      assignedCopyLabel({
        id: 'copy-1',
        finish: 'foil',
        condition: 'LP',
        language: 'en',
        isProxy: false,
        printing: { id: 'printing-1', setCode: 'cmr', setName: null, collectorNumber: '12' },
      }),
    ).toBe('CMR · 12 · foil · LP');
  });
});
