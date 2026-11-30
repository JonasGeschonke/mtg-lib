import { TestBed } from '@angular/core/testing';
import { SupabaseService } from '../supabase/supabase.service';
import { DeckService, colorIdentityLabel, formatCardCount, warningCodeLabel } from './deck.service';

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
});
