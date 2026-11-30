begin;

create extension if not exists pgtap with schema extensions;

select plan(33);

-- Fixtures ---------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-0000000000e8', 'alice-assign@example.test', '{"display_name":"Alice"}'),
  ('00000000-0000-4000-8000-0000000000f8', 'bob-assign@example.test', '{"display_name":"Bob"}');

insert into public.cards (
  id, oracle_id, name, mana_cost, mana_value, type_line, oracle_text, colors, color_identity
)
values
  (
    '10000000-0000-4000-8000-000000000081', '20000000-0000-4000-8000-000000000081',
    'Sol Ring', '{1}', 1, 'Artifact', '{T}: Add {C}{C}.', '{}', '{}'
  ),
  (
    '10000000-0000-4000-8000-000000000082', '20000000-0000-4000-8000-000000000082',
    'Arcane Signet', '{2}', 2, 'Artifact', '{T}: Add one mana of any color.', '{}', '{}'
  );

insert into public.printings (
  id, scryfall_id, card_id, set_code, set_name, collector_number, language, rarity, finishes,
  released_at
)
values (
  '30000000-0000-4000-8000-000000000081', '40000000-0000-4000-8000-000000000081',
  '10000000-0000-4000-8000-000000000081', 'cmr', 'Commander Legends', '1', 'en', 'uncommon',
  array['nonfoil']::public.card_finish[], '2020-11-20'
);

insert into public.locations (id, name, location_type)
values
  ('50000000-0000-4000-8000-000000000081', 'Shelf', 'other'),
  ('50000000-0000-4000-8000-000000000082', 'Box', 'box'),
  ('50000000-0000-4000-8000-000000000083', 'Deck A', 'deck'),
  ('50000000-0000-4000-8000-000000000084', 'Deck B', 'deck'),
  ('50000000-0000-4000-8000-000000000085', 'Archived Deck', 'deck');

insert into public.decks (id, creator_id)
values
  ('50000000-0000-4000-8000-000000000083', '00000000-0000-4000-8000-0000000000e8'),
  ('50000000-0000-4000-8000-000000000084', '00000000-0000-4000-8000-0000000000e8'),
  ('50000000-0000-4000-8000-000000000085', '00000000-0000-4000-8000-0000000000e8');

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, printing_id, archived_at
)
values
  (
    '60000000-0000-4000-8000-000000000081',
    '00000000-0000-4000-8000-0000000000e8', '00000000-0000-4000-8000-0000000000e8',
    '50000000-0000-4000-8000-000000000081', '10000000-0000-4000-8000-000000000081',
    '30000000-0000-4000-8000-000000000081', null
  ),
  (
    '60000000-0000-4000-8000-000000000082',
    '00000000-0000-4000-8000-0000000000e8', '00000000-0000-4000-8000-0000000000e8',
    '50000000-0000-4000-8000-000000000081', '10000000-0000-4000-8000-000000000081',
    '30000000-0000-4000-8000-000000000081', null
  ),
  (
    '60000000-0000-4000-8000-000000000083',
    '00000000-0000-4000-8000-0000000000e8', '00000000-0000-4000-8000-0000000000e8',
    '50000000-0000-4000-8000-000000000083', '10000000-0000-4000-8000-000000000081',
    '30000000-0000-4000-8000-000000000081', null
  ),
  (
    '60000000-0000-4000-8000-000000000084',
    '00000000-0000-4000-8000-0000000000e8', '00000000-0000-4000-8000-0000000000e8',
    '50000000-0000-4000-8000-000000000081', '10000000-0000-4000-8000-000000000082',
    null, null
  ),
  (
    '60000000-0000-4000-8000-000000000085',
    '00000000-0000-4000-8000-0000000000f8', '00000000-0000-4000-8000-0000000000f8',
    '50000000-0000-4000-8000-000000000081', '10000000-0000-4000-8000-000000000081',
    '30000000-0000-4000-8000-000000000081', null
  ),
  (
    '60000000-0000-4000-8000-000000000086',
    '00000000-0000-4000-8000-0000000000e8', '00000000-0000-4000-8000-0000000000e8',
    '50000000-0000-4000-8000-000000000081', '10000000-0000-4000-8000-000000000081',
    '30000000-0000-4000-8000-000000000081', now()
  );

insert into public.deck_slots (id, deck_id, card_id, state, copy_id)
values
  (
    '70000000-0000-4000-8000-000000000081',
    '50000000-0000-4000-8000-000000000083',
    '10000000-0000-4000-8000-000000000081', 'assigned',
    '60000000-0000-4000-8000-000000000083'
  ),
  (
    '70000000-0000-4000-8000-000000000082',
    '50000000-0000-4000-8000-000000000084',
    '10000000-0000-4000-8000-000000000081', 'planned', null
  ),
  (
    '70000000-0000-4000-8000-000000000083',
    '50000000-0000-4000-8000-000000000084',
    '10000000-0000-4000-8000-000000000081', 'planned', null
  ),
  (
    '70000000-0000-4000-8000-000000000084',
    '50000000-0000-4000-8000-000000000084',
    '10000000-0000-4000-8000-000000000082', 'planned', null
  ),
  (
    '70000000-0000-4000-8000-000000000085',
    '50000000-0000-4000-8000-000000000085',
    '10000000-0000-4000-8000-000000000081', 'planned', null
  );

update public.decks
set archived_at = now()
where id = '50000000-0000-4000-8000-000000000085';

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

select pg_temp.act_as('00000000-0000-4000-8000-0000000000e8');
set local role authenticated;

-- Candidates -------------------------------------------------------------

select is(
  (select count(*) from jsonb_array_elements(
    public.list_deck_copy_candidates('50000000-0000-4000-8000-000000000084')
  )
  ),
  4::bigint,
  'candidates include unassigned copies and copies held by another Deck, but not other Owners'' or archived copies'
);

select is(
  (
    select candidate -> 'location' ->> 'name'
    from jsonb_array_elements(
      public.list_deck_copy_candidates('50000000-0000-4000-8000-000000000084')
    ) candidate
    where candidate ->> 'id' = '60000000-0000-4000-8000-000000000081'
  ),
  'Shelf',
  'a candidate names its current Location'
);

select is(
  (
    select candidate -> 'assignedDeck' ->> 'name'
    from jsonb_array_elements(
      public.list_deck_copy_candidates('50000000-0000-4000-8000-000000000084')
    ) candidate
    where candidate ->> 'id' = '60000000-0000-4000-8000-000000000083'
  ),
  'Deck A',
  'a candidate held by another Deck names that Deck'
);

select ok(
  not exists (
    select 1
    from jsonb_array_elements(
      public.list_deck_copy_candidates('50000000-0000-4000-8000-000000000084')
    ) candidate
    where candidate ->> 'id' in (
      '60000000-0000-4000-8000-000000000085',
      '60000000-0000-4000-8000-000000000086'
    )
  ),
  'candidates exclude another Owner''s copy and archived copies'
);

-- Cross-Deck conflict ----------------------------------------------------

select throws_ok(
  $$ select public.assign_deck_slot(
       '70000000-0000-4000-8000-000000000082',
       '60000000-0000-4000-8000-000000000083',
       false
     ) $$,
  'P0001',
  'the Card Copy is assigned to the Deck "Deck A"; confirm moving it to "Deck B"',
  'assigning a copy already in another Deck requires confirmation'
);

select is(
  (
    public.assign_deck_slot(
      '70000000-0000-4000-8000-000000000082',
      '60000000-0000-4000-8000-000000000083',
      true
    ) #>> '{counts,assignedSlots}'
  )::integer,
  1,
  'confirming assigns the copy to the new Deck'
);

select is(
  (select location_id from public.card_copies
   where id = '60000000-0000-4000-8000-000000000083'),
  '50000000-0000-4000-8000-000000000084'::uuid,
  'confirming moves the copy to the new Deck Location'
);

select is(
  (select state::text from public.deck_slots
   where id = '70000000-0000-4000-8000-000000000081'),
  'planned',
  'confirming releases the old Deck Slot'
);

select is(
  (
    select count(*)
    from public.movements
    where copy_id = '60000000-0000-4000-8000-000000000083'
      and movement_type = 'location_change'
      and from_location_id = '50000000-0000-4000-8000-000000000083'
      and to_location_id = '50000000-0000-4000-8000-000000000084'
  ),
  1::bigint,
  'moving a copy between Decks records one Movement'
);

select is(
  (
    select slot -> 'assignedCopy' ->> 'id'
    from jsonb_array_elements(
      public.deck_detail('50000000-0000-4000-8000-000000000084') -> 'slots'
    ) slot
    where slot ->> 'id' = '70000000-0000-4000-8000-000000000082'
  ),
  '60000000-0000-4000-8000-000000000083',
  'the Deck detail exposes the assigned Card Copy for the physical Deck view'
);

-- Unassign ---------------------------------------------------------------

select is(
  (
    public.unassign_deck_slot(
      '70000000-0000-4000-8000-000000000082',
      '50000000-0000-4000-8000-000000000082'
    ) #>> '{counts,plannedSlots}'
  )::integer,
  3,
  'unassigning returns the Slot to planned'
);

select is(
  (select location_id from public.card_copies
   where id = '60000000-0000-4000-8000-000000000083'),
  '50000000-0000-4000-8000-000000000082'::uuid,
  'unassigning can leave the copy in a chosen Location'
);

select is(
  (
    select count(*)
    from public.movements
    where copy_id = '60000000-0000-4000-8000-000000000083'
      and movement_type = 'location_change'
      and to_location_id = '50000000-0000-4000-8000-000000000082'
  ),
  1::bigint,
  'unassigning to a destination records a Movement'
);

select public.assign_deck_slot(
  '70000000-0000-4000-8000-000000000082',
  '60000000-0000-4000-8000-000000000081'
);
select public.unassign_deck_slot('70000000-0000-4000-8000-000000000082');

select is(
  (select location_id from public.card_copies
   where id = '60000000-0000-4000-8000-000000000081'),
  '50000000-0000-4000-8000-000000000084'::uuid,
  'unassigning without a destination leaves the copy in its current Location'
);

select is(
  (select state::text from public.deck_slots
   where id = '70000000-0000-4000-8000-000000000082'),
  'planned',
  'unassigning without a destination still releases the Slot'
);

-- Assignment safeguards --------------------------------------------------

select throws_ok(
  $$ select public.assign_deck_slot(
       '70000000-0000-4000-8000-000000000082',
       '60000000-0000-4000-8000-000000000084'
     ) $$,
  'P0001',
  'the assigned Card Copy does not match the Deck Slot Card',
  'a copy of a different Card cannot fill a Slot'
);

select throws_ok(
  $$ select public.assign_deck_slot(
       '70000000-0000-4000-8000-000000000082',
       '60000000-0000-4000-8000-000000000086'
     ) $$,
  'P0001',
  'an archived Card Copy cannot be assigned to a Deck Slot',
  'an archived copy cannot be assigned'
);

select throws_ok(
  $$ select public.assign_deck_slot(
       '70000000-0000-4000-8000-000000000082',
       '60000000-0000-4000-8000-000000000085'
     ) $$,
  '42501',
  'only the Owner can assign this Card Copy',
  'another User''s copy cannot be assigned'
);

select throws_ok(
  $$ select public.assign_deck_slot(
       '70000000-0000-4000-8000-000000000085',
       '60000000-0000-4000-8000-000000000081'
     ) $$,
  'P0001',
  'an archived Deck cannot be changed',
  'an archived Deck cannot take new assignments'
);

select throws_ok(
  $$ select public.unassign_deck_slot('70000000-0000-4000-8000-000000000083') $$,
  'P0001',
  'the Deck Slot has no assigned Card Copy',
  'a planned Slot cannot be unassigned'
);

-- Bulk assignment --------------------------------------------------------

select is(
  (
    public.assign_deck_slots(
      '50000000-0000-4000-8000-000000000084',
      '[
        {"slotId":"70000000-0000-4000-8000-000000000082","copyId":"60000000-0000-4000-8000-000000000081"},
        {"slotId":"70000000-0000-4000-8000-000000000083","copyId":"60000000-0000-4000-8000-000000000082"},
        {"slotId":"70000000-0000-4000-8000-000000000084","copyId":"60000000-0000-4000-8000-000000000084"}
      ]'::jsonb
    ) #>> '{counts,assignedSlots}'
  )::integer,
  3,
  'bulk assignment fills several Slots atomically'
);

select is(
  (select count(*) from public.card_copies
   where id in (
     '60000000-0000-4000-8000-000000000081',
     '60000000-0000-4000-8000-000000000082',
     '60000000-0000-4000-8000-000000000084'
   )
     and location_id = '50000000-0000-4000-8000-000000000084'),
  3::bigint,
  'bulk assignment moves every copy into the Deck Location'
);

select throws_ok(
  $$ select public.assign_deck_slots(
       '50000000-0000-4000-8000-000000000084',
       '[
         {"slotId":"70000000-0000-4000-8000-000000000082","copyId":"60000000-0000-4000-8000-000000000081"},
         {"slotId":"70000000-0000-4000-8000-000000000082","copyId":"60000000-0000-4000-8000-000000000082"}
       ]'::jsonb
     ) $$,
  'P0001',
  'a Deck Slot or Card Copy appears more than once in one assignment',
  'a bulk assignment cannot reuse a Slot'
);

select throws_ok(
  $$ select public.assign_deck_slots(
       '50000000-0000-4000-8000-000000000084',
       '[]'::jsonb
     ) $$,
  '22023',
  'choose at least one Deck Slot and Card Copy to assign',
  'a bulk assignment needs at least one pair'
);

select throws_ok(
  $$ select public.assign_deck_slots(
       '50000000-0000-4000-8000-000000000083',
       '[{"slotId":"70000000-0000-4000-8000-000000000082","copyId":"60000000-0000-4000-8000-000000000081"}]'::jsonb
     ) $$,
  'P0001',
  'every Deck Slot must belong to the Deck being assigned',
  'a bulk assignment cannot target another Deck''s Slot'
);

select throws_ok(
  $$ select public.assign_deck_slots(
       '50000000-0000-4000-8000-000000000083',
       '[{"slotId":"70000000-0000-4000-8000-000000000081","copyId":"60000000-0000-4000-8000-000000000081"}]'::jsonb,
       false
     ) $$,
  'P0001',
  null,
  'a bulk cross-Deck move without confirmation is rejected'
);

select is(
  (
    public.assign_deck_slots(
      '50000000-0000-4000-8000-000000000083',
      '[{"slotId":"70000000-0000-4000-8000-000000000081","copyId":"60000000-0000-4000-8000-000000000081"}]'::jsonb,
      true
    ) #>> '{counts,assignedSlots}'
  )::integer,
  1,
  'a confirmed bulk cross-Deck move succeeds'
);

select is(
  (select location_id from public.card_copies
   where id = '60000000-0000-4000-8000-000000000081'),
  '50000000-0000-4000-8000-000000000083'::uuid,
  'a confirmed bulk cross-Deck move relocates the copy'
);

select is(
  (select state::text from public.deck_slots
   where id = '70000000-0000-4000-8000-000000000082'),
  'planned',
  'a confirmed bulk cross-Deck move releases the source Slot'
);

select lives_ok(
  $$ select public.assign_deck_slot(
       '70000000-0000-4000-8000-000000000081',
       '60000000-0000-4000-8000-000000000081',
       false
     ) $$,
  'assigning the same copy to the same Slot is idempotent'
);

select is(
  (
    public.deck_detail('50000000-0000-4000-8000-000000000084') #>> '{counts,assignedSlots}'
  )::integer,
  2,
  'the Deck detail counts physically present Slots'
);

select is(
  (
    public.deck_detail('50000000-0000-4000-8000-000000000084') #>> '{counts,plannedSlots}'
  )::integer,
  1,
  'the Deck detail counts still-planned Slots'
);

select is(
  (
    select count(*)
    from jsonb_array_elements(
      public.deck_detail('50000000-0000-4000-8000-000000000084') -> 'slots'
    ) slot
    where slot ->> 'state' = 'assigned'
      and slot -> 'assignedCopy' ->> 'finish' = 'nonfoil'
  ),
  2::bigint,
  'the physical Deck view describes each present copy'
);

select * from finish();

rollback;
