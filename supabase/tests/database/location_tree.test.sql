begin;

create extension if not exists pgtap with schema extensions;

select plan(45);

-- Fixtures ---------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-4000-8000-0000000000e1', 'alice-locations@example.test', '{"display_name":"Alice"}');

insert into public.cards (id, oracle_id, name, mana_cost, mana_value, type_line, oracle_text, colors, color_identity)
values (
  '10000000-0000-4000-8000-000000000021',
  '20000000-0000-4000-8000-000000000021',
  'Sol Ring', '{1}', 1, 'Artifact', '{T}: Add {C}{C}.', '{}', '{}'
);

insert into public.printings (
  id, scryfall_id, card_id, set_code, set_name, collector_number, language, rarity, finishes, released_at
)
values (
  '30000000-0000-4000-8000-000000000021',
  '40000000-0000-4000-8000-000000000021',
  '10000000-0000-4000-8000-000000000021',
  'cmr', 'Commander Legends', '1', 'en', 'uncommon',
  array['nonfoil']::public.card_finish[], '2020-11-20'
);

-- Tree-move branch: root -> child -> grandchild.
insert into public.locations (id, name, location_type) values
  ('50000000-0000-4000-8000-000000000001', 'Location tree root', 'binder'),
  ('50000000-0000-4000-8000-000000000004', 'Box D', 'box'),
  ('50000000-0000-4000-8000-000000000005', 'Case E', 'case');

insert into public.locations (id, name, parent_id, location_type) values
  ('50000000-0000-4000-8000-000000000002', 'A child', '50000000-0000-4000-8000-000000000001', 'box'),
  ('50000000-0000-4000-8000-000000000003', 'A grandchild', '50000000-0000-4000-8000-000000000002', 'other');

-- Subtree-copy branch.
insert into public.locations (id, name, location_type) values
  ('50000000-0000-4000-8000-000000000011', 'B subtree root', 'binder'),
  ('50000000-0000-4000-8000-000000000013', 'B destination', 'box');

insert into public.locations (id, name, parent_id, location_type) values
  ('50000000-0000-4000-8000-000000000012', 'B child', '50000000-0000-4000-8000-000000000011', 'box');

-- Guided-delete branch.
insert into public.locations (id, name, location_type) values
  ('50000000-0000-4000-8000-000000000021', 'C root', 'binder'),
  ('50000000-0000-4000-8000-000000000023', 'C destination', 'box');

insert into public.locations (id, name, parent_id, location_type) values
  ('50000000-0000-4000-8000-000000000022', 'C child', '50000000-0000-4000-8000-000000000021', 'box');

-- Bulk-move branch and an empty Location.
insert into public.locations (id, name, location_type) values
  ('50000000-0000-4000-8000-000000000031', 'D root', 'box'),
  ('50000000-0000-4000-8000-000000000032', 'D destination', 'box'),
  ('50000000-0000-4000-8000-000000000041', 'Empty box', 'box'),
  ('50000000-0000-4000-8000-000000000051', 'Alice Deck', 'deck'),
  ('50000000-0000-4000-8000-000000000052', 'Typed deck without a row', 'deck');

insert into public.decks (id, creator_id)
values ('50000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-0000000000e1');

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, printing_id
)
values
  ('60000000-0000-4000-8000-000000000061', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1', '50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021'),
  ('60000000-0000-4000-8000-000000000062', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1', '50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021'),
  ('60000000-0000-4000-8000-000000000063', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1', '50000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021'),
  ('60000000-0000-4000-8000-000000000071', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1', '50000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021'),
  ('60000000-0000-4000-8000-000000000072', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1', '50000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021'),
  ('60000000-0000-4000-8000-000000000081', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1', '50000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021'),
  ('60000000-0000-4000-8000-000000000082', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1', '50000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021'),
  ('60000000-0000-4000-8000-000000000091', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1', '50000000-0000-4000-8000-000000000031', '10000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021'),
  ('60000000-0000-4000-8000-000000000092', '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1', '50000000-0000-4000-8000-000000000031', '10000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021');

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

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-0000000000e1');
set local role authenticated;

-- Tree reads -------------------------------------------------------------

select is(
  (select node ->> 'subtreeCopies' from jsonb_array_elements(public.list_locations()) node
   where node ->> 'id' = '50000000-0000-4000-8000-000000000001')::integer,
  3,
  'the tree roll-up counts every Card Copy in the subtree'
);

select is(
  (select node ->> 'directCopies' from jsonb_array_elements(public.list_locations()) node
   where node ->> 'id' = '50000000-0000-4000-8000-000000000001')::integer,
  1,
  'the tree separates direct Card Copies from subtree Card Copies'
);

select is(
  (select node ->> 'childCount' from jsonb_array_elements(public.list_locations()) node
   where node ->> 'id' = '50000000-0000-4000-8000-000000000001')::integer,
  1,
  'the tree reports direct child Locations'
);

select is(
  (select node ->> 'descendantLocationCount' from jsonb_array_elements(public.list_locations()) node
   where node ->> 'id' = '50000000-0000-4000-8000-000000000001')::integer,
  2,
  'the tree reports descendant Locations'
);

select is(
  (select node ->> 'locationType' from jsonb_array_elements(public.list_locations()) node
   where node ->> 'id' = '50000000-0000-4000-8000-000000000001'),
  'binder',
  'the tree includes the optional Location Type'
);

select is(
  jsonb_array_length(public.location_detail('50000000-0000-4000-8000-000000000001') -> 'contents'),
  1,
  'the Location page lists its direct Card Copies'
);

select is(
  public.location_detail('50000000-0000-4000-8000-000000000001') #>> '{children,0,name}',
  'A child',
  'the Location page lists its child Locations'
);

select is(
  jsonb_array_length(public.location_detail('50000000-0000-4000-8000-000000000001') -> 'descendants'),
  2,
  'the Location page lists every descendant Location'
);

select is(
  (public.location_detail('50000000-0000-4000-8000-000000000001') #>> '{descendants,0,depth}')::integer,
  1,
  'descendant Locations carry their depth'
);

select is(
  (public.location_detail('50000000-0000-4000-8000-000000000001') #>> '{counts,subtreeCopies}')::integer,
  3,
  'the Location page shows the subtree roll-up'
);

select is(
  jsonb_array_length(public.location_detail('50000000-0000-4000-8000-000000000003') -> 'breadcrumbs'),
  3,
  'breadcrumbs start at the root'
);

select is(
  public.location_detail('50000000-0000-4000-8000-000000000003') #>> '{breadcrumbs,2,name}',
  'A grandchild',
  'breadcrumbs end at the current Location'
);

-- Tree moves -------------------------------------------------------------

select throws_ok(
  $$ select public.move_location(
       '50000000-0000-4000-8000-000000000001',
       '50000000-0000-4000-8000-000000000003'
     ) $$,
  'P0001',
  null,
  'a Location cannot be moved inside its own subtree'
);

select is(
  public.move_location(
    '50000000-0000-4000-8000-000000000002',
    '50000000-0000-4000-8000-000000000005'
  ) #>> '{location,parentId}',
  '50000000-0000-4000-8000-000000000005',
  'moving a Location reparents its subtree'
);

select is(
  (select location_id from public.card_copies
   where id = '60000000-0000-4000-8000-000000000062'),
  '50000000-0000-4000-8000-000000000002'::uuid,
  'a tree move keeps contained Card Copies in their own Location'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000062'
     and movement_type = 'location_change'),
  0::bigint,
  'a tree move does not invent Movement history for copies that did not move'
);

select is(
  jsonb_array_length(public.location_detail('50000000-0000-4000-8000-000000000002') -> 'breadcrumbs'),
  2,
  'the moved subtree gets new breadcrumbs'
);

-- Subtree copy moves -----------------------------------------------------

select is(
  (public.move_subtree_copies(
    '50000000-0000-4000-8000-000000000011',
    '50000000-0000-4000-8000-000000000013'
  ) ->> 'movedCopies')::integer,
  2,
  'moving a subtree copies every contained Card Copy'
);

select is(
  (select location_id from public.card_copies
   where id = '60000000-0000-4000-8000-000000000071'),
  '50000000-0000-4000-8000-000000000013'::uuid,
  'a Card Copy directly in the subtree root moves'
);

select is(
  (select location_id from public.card_copies
   where id = '60000000-0000-4000-8000-000000000072'),
  '50000000-0000-4000-8000-000000000013'::uuid,
  'a Card Copy in a descendant Location moves too'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000071'
     and movement_type = 'location_change'),
  1::bigint,
  'every moved Card Copy gets one location_change Movement'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000072'
     and movement_type = 'location_change'),
  1::bigint,
  'the descendant Card Copy gets its own Movement'
);

select throws_ok(
  $$ select public.move_subtree_copies(
       '50000000-0000-4000-8000-000000000011',
       '50000000-0000-4000-8000-000000000012'
     ) $$,
  'P0001',
  null,
  'subtree Card Copies cannot be moved into the same subtree'
);

-- Guided deletion --------------------------------------------------------

select throws_ok(
  $$ select public.delete_location('50000000-0000-4000-8000-000000000021', null) $$,
  'P0001',
  null,
  'a non-empty Location cannot be deleted without a destination'
);

select throws_ok(
  $$ delete from public.locations
     where id = '50000000-0000-4000-8000-000000000021' $$,
  'P0001',
  null,
  'the database trigger still blocks deleting a non-empty Location directly'
);

select is(
  (public.delete_location(
    '50000000-0000-4000-8000-000000000021',
    '50000000-0000-4000-8000-000000000023'
  ) ->> 'deleted')::boolean,
  true,
  'guided delete removes the now-empty Location'
);

select is(
  (select count(*) from public.locations
   where id = '50000000-0000-4000-8000-000000000021'),
  0::bigint,
  'the source Location is gone'
);

select is(
  (select parent_id from public.locations
   where id = '50000000-0000-4000-8000-000000000022'),
  '50000000-0000-4000-8000-000000000023'::uuid,
  'guided delete moves child Locations to the destination'
);

select is(
  (select location_id from public.card_copies
   where id = '60000000-0000-4000-8000-000000000081'),
  '50000000-0000-4000-8000-000000000023'::uuid,
  'guided delete moves direct Card Copies to the destination'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000081'
     and movement_type = 'location_change'
     and to_location_name = 'C destination'),
  1::bigint,
  'guided delete logs a Movement for each moved Card Copy'
);

select is(
  (select location_id from public.card_copies
   where id = '60000000-0000-4000-8000-000000000082'),
  '50000000-0000-4000-8000-000000000022'::uuid,
  'Card Copies inside a moved child Location travel with it'
);

select throws_ok(
  $$ delete from public.locations
     where id = '50000000-0000-4000-8000-000000000022' $$,
  'P0001',
  null,
  'a moved child Location is still protected while it holds Card Copies'
);

-- Bulk moves -------------------------------------------------------------

select is(
  (public.bulk_move_copies(
    array[
      '60000000-0000-4000-8000-000000000091',
      '60000000-0000-4000-8000-000000000092'
    ]::uuid[],
    '50000000-0000-4000-8000-000000000032'
  ) ->> 'movedCopies')::integer,
  2,
  'bulk move updates every selected Card Copy'
);

select is(
  (select count(*) from public.card_copies
   where id in (
     '60000000-0000-4000-8000-000000000091',
     '60000000-0000-4000-8000-000000000092'
   )
     and location_id = '50000000-0000-4000-8000-000000000032'),
  2::bigint,
  'the selected Card Copies now live in the destination'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000091'
     and movement_type = 'location_change'),
  1::bigint,
  'bulk move logs one Movement per affected Card Copy'
);

select is(
  (public.bulk_move_copies(
    array[]::uuid[],
    '50000000-0000-4000-8000-000000000032'
  ) ->> 'movedCopies')::integer,
  0,
  'bulk move with no selection is a no-op'
);

select is(
  (public.delete_location('50000000-0000-4000-8000-000000000041') ->> 'deleted')::boolean,
  true,
  'an empty Location can be deleted'
);

select is(
  (select count(*) from public.locations
   where id = '50000000-0000-4000-8000-000000000041'),
  0::bigint,
  'the empty Location is gone'
);

-- Deck leaf rule ---------------------------------------------------------

select throws_ok(
  $$ insert into public.locations (name, parent_id)
     values ('Inside a Deck', '50000000-0000-4000-8000-000000000051') $$,
  'P0001',
  null,
  'a Deck row cannot contain child Locations'
);

select throws_ok(
  $$ insert into public.locations (name, parent_id)
     values ('Inside a typed deck', '50000000-0000-4000-8000-000000000052') $$,
  'P0001',
  null,
  'a Location typed as a deck cannot contain child Locations'
);

select throws_ok(
  $$ update public.locations
     set location_type = 'deck'
     where id = '50000000-0000-4000-8000-000000000011' $$,
  'P0001',
  null,
  'a Location with children cannot be reclassified as a deck'
);

select throws_ok(
  $$ select public.delete_location('50000000-0000-4000-8000-000000000051') $$,
  'P0001',
  null,
  'a Deck is archived rather than deleted'
);

-- Privileges -------------------------------------------------------------

select ok(
  has_function_privilege('authenticated', 'public.list_locations()', 'execute'),
  'authenticated Users may read the Location tree'
);

select ok(
  has_function_privilege('authenticated', 'public.delete_location(uuid, uuid)', 'execute'),
  'authenticated Users may run guided deletion'
);

select ok(
  not has_function_privilege('anon', 'public.list_locations()', 'execute'),
  'anonymous callers may not read the Location tree'
);

select * from finish();
rollback;
