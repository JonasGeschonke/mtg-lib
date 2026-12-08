begin;

create extension if not exists pgtap with schema extensions;

select plan(45);

-- Fixtures ---------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-4000-8000-0000000000e1', 'alice-decks@example.test', '{"display_name":"Alice"}');

insert into public.cards (
  id, oracle_id, name, mana_cost, mana_value, type_line, oracle_text,
  colors, color_identity, keywords, legalities
)
values
  (
    '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001',
    'Green Commander', '{2}{G}', 3, 'Legendary Creature — Elf', 'Trample.',
    '{G}', '{G}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002',
    'White Commander', '{1}{W}', 2, 'Legendary Creature — Human', '',
    '{W}', '{W}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003',
    'Partner White', '{1}{W}', 2, 'Legendary Creature — Human', 'Partner',
    '{W}', '{W}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004',
    'Partner Blue', '{1}{U}', 2, 'Legendary Creature — Wizard', 'Partner',
    '{U}', '{U}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000005',
    'Background Commander', '{2}{W}', 3, 'Legendary Creature — Cleric', 'Choose a Background.',
    '{W}', '{W}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000006',
    'Blue Background', '{1}{U}', 2, 'Legendary Enchantment — Background', 'You have hexproof.',
    '{U}', '{U}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000007',
    'Partner With A', '{1}{W}', 2, 'Legendary Creature — Soldier', 'Partner with Partner With B',
    '{W}', '{W}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000008',
    'Partner With B', '{1}{U}', 2, 'Legendary Creature — Rogue', 'Partner with Partner With A',
    '{U}', '{U}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000009', '20000000-0000-4000-8000-000000000009',
    'Sol Ring', '{1}', 1, 'Artifact', '{T}: Add {C}{C}.',
    '{}', '{}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000010', '20000000-0000-4000-8000-000000000010',
    'Banned Card', '{B}', 1, 'Sorcery', 'Draw a card.',
    '{B}', '{B}', '{}', '{"commander":"banned"}'
  ),
  (
    '10000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000011',
    'Forest', null, 0, 'Basic Land — Forest', '{T}: Add {G}.',
    '{}', '{G}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000012', '20000000-0000-4000-8000-000000000012',
    'Off Color Card', '{1}{R}', 2, 'Creature — Goblin', '',
    '{R}', '{R}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000013', '20000000-0000-4000-8000-000000000013',
    'Blue White Card', '{1}{W}{U}', 3, 'Creature — Bird', 'Flying.',
    '{W,U}', '{W,U}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000014', '20000000-0000-4000-8000-000000000014',
    'Any Number Card', '{1}', 1, 'Creature — Rat', 'A deck can have any number of cards named Any Number Card.',
    '{}', '{}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000015', '20000000-0000-4000-8000-000000000015',
    'No Partner A', '{1}{W}', 2, 'Legendary Creature — Human', '',
    '{W}', '{W}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000016', '20000000-0000-4000-8000-000000000016',
    'No Partner B', '{1}{U}', 2, 'Legendary Creature — Human', '',
    '{U}', '{U}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000017', '20000000-0000-4000-8000-000000000017',
    'Second Green Commander', '{2}{G}', 3, 'Legendary Creature — Elf', '',
    '{G}', '{G}', '{}', '{"commander":"legal"}'
  ),
  (
    '10000000-0000-4000-8000-000000000018', '20000000-0000-4000-8000-000000000018',
    'Snow-Covered Forest', null, 0, 'Basic Snow Land — Forest', '{T}: Add {G}.',
    '{}', '{G}', '{}', '{"commander":"legal"}'
  );

-- Two Printings of the same Card exist; Deck Slots still reference the Card, so two Slots of either
-- Printing are the same Card for singleton purposes.
insert into public.printings (
  id, scryfall_id, card_id, set_code, set_name, collector_number, language, rarity, finishes
)
values
  ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000009', 'cmr', 'Commander Legends', '1', 'en', 'uncommon',
   array['nonfoil']::public.card_finish[]),
  ('30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002',
   '10000000-0000-4000-8000-000000000009', 'ltc', 'Tales of Middle-earth Commander', '2', 'en',
   'uncommon', array['nonfoil']::public.card_finish[]);

insert into public.locations (id, name, location_type) values
  ('50000000-0000-4000-8000-000000000001', 'Archive destination', 'box');

insert into public.locations (id, name, location_type) values
  ('70000000-0000-4000-8000-000000000001', 'Legal Deck', 'deck'),
  ('70000000-0000-4000-8000-000000000002', 'Illegal Deck', 'deck'),
  ('70000000-0000-4000-8000-000000000003', 'Partner Deck', 'deck'),
  ('70000000-0000-4000-8000-000000000004', 'Background Deck', 'deck'),
  ('70000000-0000-4000-8000-000000000005', 'Pairing Invalid Deck', 'deck'),
  ('70000000-0000-4000-8000-000000000006', 'Overlap Deck A', 'deck'),
  ('70000000-0000-4000-8000-000000000007', 'Overlap Deck B', 'deck'),
  ('70000000-0000-4000-8000-000000000008', 'Archive Deck', 'deck'),
  ('70000000-0000-4000-8000-000000000009', 'Commanderless Deck', 'deck'),
  ('70000000-0000-4000-8000-000000000011', 'Partner With Deck', 'deck'),
  ('70000000-0000-4000-8000-000000000012', 'Any Number Deck', 'deck'),
  ('70000000-0000-4000-8000-000000000013', 'Removal Deck', 'deck');

insert into public.decks (id, creator_id)
values
  ('70000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000008', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000009', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-0000000000e1'),
  ('70000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-0000000000e1');

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, finish, condition
)
values (
  '60000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-0000000000e1',
  '00000000-0000-4000-8000-0000000000e1',
  '70000000-0000-4000-8000-000000000008',
  '10000000-0000-4000-8000-000000000009',
  'nonfoil', 'NM'
);

create function pg_temp.deck_warning_codes(target_id uuid)
returns text[]
language sql
as $$
  select coalesce(array_agg(warning ->> 'code'), '{}') from jsonb_array_elements(public.deck_validation(target_id)) warning;
$$;

create function pg_temp.act_as(user_id uuid)
returns void
language sql
as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', user_id, 'role', 'authenticated')::text,
    true
  );
$$;

select pg_temp.act_as('00000000-0000-4000-8000-0000000000e1');
set local role authenticated;

-- Deck CRUD --------------------------------------------------------------

select lives_ok(
  $$ select public.create_deck('Fresh Deck', 'commander', 'First notes') $$,
  'a User can create a Deck'
);

select is(
  (select l.location_type::text
   from public.locations l
   join public.decks d on d.id = l.id
   where l.name = 'Fresh Deck'),
  'deck',
  'a Deck is created as a leaf Location typed as a deck'
);

select is(
  (select d.notes
   from public.decks d
   join public.locations l on l.id = d.id
   where l.name = 'Fresh Deck'),
  'First notes',
  'a Deck stores its notes'
);

select throws_ok(
  $$ select public.create_deck('   ') $$,
  'P0001',
  null,
  'a Deck needs a non-empty name'
);

select is(
  public.update_deck(
    (select d.id from public.decks d join public.locations l on l.id = d.id where l.name = 'Fresh Deck'),
    'Renamed Deck',
    'commander',
    'Updated notes'
  ) ->> 'name',
  'Renamed Deck',
  'renaming a Deck updates its Location name'
);

select is(
  (select d.notes
   from public.decks d
   join public.locations l on l.id = d.id
   where l.name = 'Renamed Deck'),
  'Updated notes',
  'updating a Deck replaces its notes'
);

select throws_ok(
  $$ select public.update_deck(
       (select d.id from public.decks d join public.locations l on l.id = d.id where l.name = 'Renamed Deck'),
       '',
       'commander',
       null
     ) $$,
  'P0001',
  null,
  'renaming a Deck to an empty name is rejected'
);

select ok(
  exists (
    select 1 from jsonb_array_elements(public.list_decks()) deck
    where deck ->> 'name' = 'Renamed Deck'
  ),
  'the Deck list includes a newly created Deck'
);

select public.create_deck(
  'Reviewed Deck',
  'commander',
  null,
  null,
  '[{"sourceLine":3,"original":"1 Forest","quantity":1,"status":"ambiguous"},{"sourceLine":4,"original":"2 (CMR) 1","quantity":2,"status":"unreadable"}]'::jsonb
);

select is(
  jsonb_array_length(
    public.deck_detail(
      (select d.id from public.decks d join public.locations l on l.id = d.id where l.name = 'Reviewed Deck')
    ) -> 'creationWarnings'
  ),
  2,
  'a Deck created from a review keeps its skipped pasted lines'
);

select is(
  public.deck_detail(
    (select d.id from public.decks d join public.locations l on l.id = d.id where l.name = 'Reviewed Deck')
  ) #>> '{creationWarnings,0,original}',
  '1 Forest',
  'a skipped line keeps the original pasted text'
);

-- Commander validation ---------------------------------------------------

select public.set_deck_commanders(
  '70000000-0000-4000-8000-000000000001',
  array['10000000-0000-4000-8000-000000000001']::uuid[]
);
select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000011',
  99
);

select is(
  jsonb_array_length(public.deck_validation('70000000-0000-4000-8000-000000000001')),
  0,
  'a legal 100-card Commander deck has no warnings'
);

select is(
  (public.deck_detail('70000000-0000-4000-8000-000000000001') #>> '{counts,cards}')::integer,
  100,
  'the deck size includes commanders'
);

select public.set_deck_commanders(
  '70000000-0000-4000-8000-000000000002',
  array['10000000-0000-4000-8000-000000000002']::uuid[]
);
select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000009',
  2
);
select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000012',
  1
);
select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000010',
  1
);

select ok(
  'deck_size' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000002')),
  'an illegal deck still saves and warns about its size'
);

select ok(
  'singleton' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000002')),
  'two Slots of the same Card warn about singleton even when Printings differ'
);

select ok(
  'color_identity' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000002')),
  'a Card outside the commanders'' color identity warns'
);

select ok(
  'banned' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000002')),
  'a Commander-banned Card warns'
);

select ok(
  exists (
    select 1 from jsonb_array_elements(
      public.deck_validation('70000000-0000-4000-8000-000000000002')
    ) warning
    where warning ->> 'code' = 'singleton'
      and warning ->> 'message' ilike '%Sol Ring%'
  ),
  'the singleton warning names the offending Card'
);

-- Partner / Background ---------------------------------------------------

select public.set_deck_commanders(
  '70000000-0000-4000-8000-000000000003',
  array[
    '10000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000004'
  ]::uuid[]
);
select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000013',
  1
);

select ok(
  not ('commander_pairing' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000003'))),
  'two Partner commanders are a legal pairing'
);

select ok(
  not ('color_identity' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000003'))),
  'Partner commanders use the union of their color identities'
);

select is(
  jsonb_array_length(public.deck_detail('70000000-0000-4000-8000-000000000003') -> 'commanders'),
  2,
  'a Deck detail shows both commanders'
);

select public.set_deck_commanders(
  '70000000-0000-4000-8000-000000000004',
  array[
    '10000000-0000-4000-8000-000000000005',
    '10000000-0000-4000-8000-000000000006'
  ]::uuid[]
);
select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000013',
  1
);

select ok(
  not ('commander_pairing' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000004'))),
  'a Choose a Background commander pairs with a Background'
);

select ok(
  not ('color_identity' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000004'))),
  'a Background pairing uses the union of both color identities'
);

select public.set_deck_commanders(
  '70000000-0000-4000-8000-000000000011',
  array[
    '10000000-0000-4000-8000-000000000007',
    '10000000-0000-4000-8000-000000000008'
  ]::uuid[]
);

select ok(
  not ('commander_pairing' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000011'))),
  'a matched Partner with pair is a legal pairing'
);

select public.set_deck_commanders(
  '70000000-0000-4000-8000-000000000005',
  array[
    '10000000-0000-4000-8000-000000000015',
    '10000000-0000-4000-8000-000000000016'
  ]::uuid[]
);

select ok(
  'commander_pairing' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000005')),
  'two commanders without Partner or Background warn about pairing'
);

select public.set_deck_commanders(
  '70000000-0000-4000-8000-000000000009',
  array[]::uuid[]
);
select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000009',
  '10000000-0000-4000-8000-000000000011',
  1
);

select ok(
  'commander_missing' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000009')),
  'a Commander deck without a commander warns'
);

-- Singletons and exemptions ---------------------------------------------

select public.set_deck_commanders(
  '70000000-0000-4000-8000-000000000012',
  array['10000000-0000-4000-8000-000000000017']::uuid[]
);
select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000012',
  '10000000-0000-4000-8000-000000000014',
  5
);
select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000012',
  '10000000-0000-4000-8000-000000000018',
  94
);

select ok(
  not ('singleton' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000012'))),
  'explicit any-number Cards and basic lands are exempt from singleton'
);

-- Planned overlap --------------------------------------------------------

select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000006',
  '10000000-0000-4000-8000-000000000009',
  1
);
select public.add_deck_slots(
  '70000000-0000-4000-8000-000000000007',
  '10000000-0000-4000-8000-000000000009',
  1
);

select ok(
  'planned_overlap' = any(pg_temp.deck_warning_codes('70000000-0000-4000-8000-000000000006')),
  'a Card planned in two Decks produces an overlap warning'
);

select ok(
  exists (
    select 1 from jsonb_array_elements(
      public.deck_validation('70000000-0000-4000-8000-000000000006')
    ) warning
    where warning ->> 'code' = 'planned_overlap'
      and warning ->> 'message' ilike '%Overlap Deck B%'
  ),
  'the overlap warning names the other Deck'
);

select ok(
  exists (
    select 1 from jsonb_array_elements(
      public.deck_detail('70000000-0000-4000-8000-000000000006') -> 'slots'
    ) slot
    where slot ->> 'cardName' = 'Sol Ring'
      and exists (
        select 1 from jsonb_array_elements(slot -> 'alsoPlannedIn') deck
        where deck ->> 'name' = 'Overlap Deck B'
      )
  ),
  'the Deck detail marks a Slot that is also planned in another Deck'
);

-- Archive and restore ----------------------------------------------------

insert into public.deck_slots (deck_id, card_id, state, copy_id)
values (
  '70000000-0000-4000-8000-000000000008',
  '10000000-0000-4000-8000-000000000009',
  'assigned',
  '60000000-0000-4000-8000-000000000001'
);

select throws_ok(
  $$ select public.archive_deck('70000000-0000-4000-8000-000000000008') $$,
  'P0001',
  null,
  'archive requires a destination when Card Copies are assigned'
);

select is(
  public.archive_deck(
    '70000000-0000-4000-8000-000000000008',
    '50000000-0000-4000-8000-000000000001'
  ) ->> 'archivedAt' is not null,
  true,
  'a Deck archives once its assigned Card Copies have a destination'
);

select is(
  (select location_id from public.card_copies
   where id = '60000000-0000-4000-8000-000000000001'),
  '50000000-0000-4000-8000-000000000001'::uuid,
  'archiving a Deck moves its assigned Card Copies to the destination'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000001'
     and movement_type = 'location_change'
     and to_location_id = '50000000-0000-4000-8000-000000000001'),
  1::bigint,
  'archiving a Deck records a Movement for each moved Card Copy'
);

select is(
  (select count(*) from public.deck_slots
   where deck_id = '70000000-0000-4000-8000-000000000008'
     and copy_id is null
     and state = 'planned'),
  1::bigint,
  'archiving a Deck leaves its Slots as planned'
);

select ok(
  not exists (
    select 1 from jsonb_array_elements(public.list_decks()) deck
    where deck ->> 'id' = '70000000-0000-4000-8000-000000000008'
  ),
  'archived Decks are hidden from the default Deck list'
);

select ok(
  exists (
    select 1 from jsonb_array_elements(public.list_decks(true)) deck
    where deck ->> 'id' = '70000000-0000-4000-8000-000000000008'
  ),
  'archived Decks appear when archived Decks are included'
);

select throws_ok(
  $$ select public.add_deck_slots(
       '70000000-0000-4000-8000-000000000008',
       '10000000-0000-4000-8000-000000000011',
       1
     ) $$,
  'P0001',
  null,
  'an archived Deck rejects new planned Slots'
);

select is(
  public.restore_deck('70000000-0000-4000-8000-000000000008') ->> 'archivedAt',
  null,
  'a Deck can be restored from archive'
);

-- Slot and commander maintenance ----------------------------------------

select public.set_deck_commanders(
  '70000000-0000-4000-8000-000000000013',
  array['10000000-0000-4000-8000-000000000015']::uuid[]
);

select is(
  (select count(*) from public.deck_slots
   where deck_id = '70000000-0000-4000-8000-000000000013'
     and card_id = '10000000-0000-4000-8000-000000000015'),
  1::bigint,
  'designating a commander adds its planned Slot'
);

select public.remove_deck_slot((
  select id from public.deck_slots
  where deck_id = '70000000-0000-4000-8000-000000000013'
    and card_id = '10000000-0000-4000-8000-000000000015'
  limit 1
));

select is(
  (select count(*) from public.deck_commanders
   where deck_id = '70000000-0000-4000-8000-000000000013'),
  0::bigint,
  'removing the last Slot of a commander clears its designation'
);

select throws_ok(
  $$ select public.set_deck_commanders(
       '70000000-0000-4000-8000-000000000013',
       array[
         '10000000-0000-4000-8000-000000000015',
         '10000000-0000-4000-8000-000000000016',
         '10000000-0000-4000-8000-000000000012'
       ]::uuid[]
     ) $$,
  'P0001',
  null,
  'a Commander deck cannot have more than two commanders'
);

select throws_ok(
  $$ select public.set_deck_commanders(
       '70000000-0000-4000-8000-000000000013',
       array[
         '10000000-0000-4000-8000-000000000015',
         '10000000-0000-4000-8000-000000000015'
       ]::uuid[]
     ) $$,
  'P0001',
  null,
  'the same Card cannot be both commanders'
);

-- Privileges -------------------------------------------------------------

select ok(
  has_function_privilege('authenticated', 'public.deck_validation(uuid)', 'execute'),
  'authenticated Users may validate Decks'
);

select ok(
  has_function_privilege('authenticated', 'public.create_deck(text, public.deck_format, text, uuid, jsonb)', 'execute'),
  'authenticated Users may create Decks'
);

select ok(
  not has_function_privilege('anon', 'public.list_decks(boolean)', 'execute'),
  'anonymous callers may not list Decks'
);

select * from finish();
rollback;
