-- Indexes that back the v1 search and navigation queries.

-- Catalog filters: keywords and color identity are arrays, so GIN is the right access method.
create index cards_keywords_gin on public.cards using gin (keywords);
create index cards_color_identity_gin on public.cards using gin (color_identity);
create index cards_search_vector_gin on public.cards using gin (search_vector);
create index cards_mana_value_idx on public.cards (mana_value);
create index cards_name_lower_idx on public.cards (lower(name));

create index card_faces_color_identity_gin on public.card_faces using gin (color_identity);

create index printings_card_id_idx on public.printings (card_id);
create index printings_set_code_idx on public.printings (set_code);
create index printings_rarity_idx on public.printings (rarity);
create index printings_set_collector_idx on public.printings (set_code, collector_number);
create index printings_language_idx on public.printings (language);

-- Location tree and deck slot navigation.
create index locations_parent_id_idx on public.locations (parent_id);
create index locations_type_idx on public.locations (location_type);

create index card_copies_owner_id_idx on public.card_copies (owner_id);
create index card_copies_custodian_id_idx on public.card_copies (custodian_id);
create index card_copies_location_id_idx on public.card_copies (location_id);
create index card_copies_card_id_idx on public.card_copies (card_id);
create index card_copies_printing_id_idx on public.card_copies (printing_id);
create index card_copies_active_owner_idx
  on public.card_copies (owner_id)
  where archived_at is null;

create index movements_copy_created_idx on public.movements (copy_id, created_at desc);
create index movements_actor_idx on public.movements (actor_id);

create index loans_owner_idx on public.loans (owner_id);
create index loans_custodian_idx on public.loans (custodian_id);
create index loans_open_idx on public.loans (state) where state = 'active';

create index decks_creator_idx on public.decks (creator_id);
create index decks_type_idx on public.decks (format);
create index decks_archived_idx on public.decks (archived_at);

create index deck_slots_deck_idx on public.deck_slots (deck_id);
create index deck_slots_card_idx on public.deck_slots (card_id);
create index deck_commanders_card_idx on public.deck_commanders (card_id);

create index import_batches_creator_idx on public.import_batches (creator_id);
create index import_rows_batch_idx on public.import_rows (batch_id);
create index import_rows_status_idx on public.import_rows (status);

create index profiles_role_idx on public.profiles (role);
