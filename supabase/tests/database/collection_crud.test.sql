begin;

create extension if not exists pgtap with schema extensions;

select plan(22);

-- Fixtures ---------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-0000000000c1', 'alice-copies@example.test', '{"display_name":"Alice"}'),
  ('00000000-0000-4000-8000-0000000000d1', 'bob-copies@example.test', '{"display_name":"Bob"}');

insert into public.cards (id, oracle_id, name, mana_cost, mana_value, type_line, oracle_text, colors, color_identity)
values (
  '10000000-0000-4000-8000-000000000011',
  '20000000-0000-4000-8000-000000000011',
  'Sol Ring', '{1}', 1, 'Artifact', '{T}: Add {C}{C}.', '{}', '{}'
);

insert into public.printings (
  id, scryfall_id, card_id, set_code, set_name, collector_number, language, rarity, finishes, released_at
)
values
  (
    '30000000-0000-4000-8000-000000000011',
    '40000000-0000-4000-8000-000000000011',
    '10000000-0000-4000-8000-000000000011',
    'cmr', 'Commander Legends', '1', 'en', 'uncommon',
    array['nonfoil']::public.card_finish[], '2020-11-20'
  ),
  (
    '30000000-0000-4000-8000-000000000012',
    '40000000-0000-4000-8000-000000000012',
    '10000000-0000-4000-8000-000000000011',
    'lea', 'Limited Edition Alpha', '270', 'ja', 'rare',
    array['nonfoil', 'foil']::public.card_finish[], '1993-08-05'
  );

insert into public.locations (id, name, location_type)
values ('50000000-0000-4000-8000-000000000011', 'Binder A', 'binder');

insert into public.locations (id, name, parent_id, location_type)
values ('50000000-0000-4000-8000-000000000012', 'Box B', '50000000-0000-4000-8000-000000000011', 'box');

-- Defaults and finish validation ----------------------------------------

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, printing_id
)
values (
  '60000000-0000-4000-8000-000000000011',
  '00000000-0000-4000-8000-0000000000c1',
  '00000000-0000-4000-8000-0000000000c1',
  '50000000-0000-4000-8000-000000000011',
  '10000000-0000-4000-8000-000000000011',
  '30000000-0000-4000-8000-000000000011'
);

select is(
  (select finish::text from public.card_copies where id = '60000000-0000-4000-8000-000000000011'),
  'nonfoil',
  'a genuine Card Copy defaults to the nonfoil Finish'
);

select is(
  (select condition::text from public.card_copies where id = '60000000-0000-4000-8000-000000000011'),
  'NM',
  'a genuine Card Copy defaults to NM'
);

select is(
  (select language from public.card_copies where id = '60000000-0000-4000-8000-000000000011'),
  'en',
  'a Card Copy defaults to the Printing language'
);

select throws_ok(
  $$
    insert into public.card_copies (
      owner_id, custodian_id, location_id, card_id, printing_id, finish, condition
    )
    values (
      '00000000-0000-4000-8000-0000000000c1',
      '00000000-0000-4000-8000-0000000000c1',
      '50000000-0000-4000-8000-000000000011',
      '10000000-0000-4000-8000-000000000011',
      '30000000-0000-4000-8000-000000000011',
      'foil',
      'NM'
    )
  $$,
  'P0001',
  null,
  'a Finish the Printing does not offer is rejected'
);

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, printing_id, finish, condition, language, is_proxy
)
values (
  '60000000-0000-4000-8000-000000000012',
  '00000000-0000-4000-8000-0000000000c1',
  '00000000-0000-4000-8000-0000000000c1',
  '50000000-0000-4000-8000-000000000012',
  '10000000-0000-4000-8000-000000000011',
  '30000000-0000-4000-8000-000000000012',
  'foil',
  'NM',
  'ja',
  false
);

select is(
  (select finish::text from public.card_copies where id = '60000000-0000-4000-8000-000000000012'),
  'foil',
  'a Finish the Printing offers is accepted'
);

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, finish, condition, language, is_proxy
)
values (
  '60000000-0000-4000-8000-000000000013',
  '00000000-0000-4000-8000-0000000000c1',
  '00000000-0000-4000-8000-0000000000c1',
  '50000000-0000-4000-8000-000000000011',
  '10000000-0000-4000-8000-000000000011',
  'foil',
  'NM',
  'en',
  true
);

select is(
  (select finish from public.card_copies where id = '60000000-0000-4000-8000-000000000013'),
  null::public.card_finish,
  'a Proxy stores no Finish'
);

select is(
  (select condition from public.card_copies where id = '60000000-0000-4000-8000-000000000013'),
  null::public.card_condition,
  'a Proxy stores no Condition'
);

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, printing_id, finish, condition, language
)
values (
  '60000000-0000-4000-8000-000000000014',
  '00000000-0000-4000-8000-0000000000d1',
  '00000000-0000-4000-8000-0000000000d1',
  '50000000-0000-4000-8000-000000000011',
  '10000000-0000-4000-8000-000000000011',
  '30000000-0000-4000-8000-000000000012',
  'nonfoil', 'NM', 'en'
);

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
select pg_temp.act_as('00000000-0000-4000-8000-0000000000c1');
set local role authenticated;

-- Collection list --------------------------------------------------------

select is(
  (public.list_collection_copies('{}') ->> 'total')::integer,
  3,
  'the Collection list only contains the signed-in User''s Card Copies'
);

select is(
  (public.list_collection_copies('{"finishes":["foil"]}') ->> 'total')::integer,
  1,
  'the Collection list filters by Finish'
);

select is(
  (public.list_collection_copies('{"proxy":true}') ->> 'total')::integer,
  1,
  'the Collection list filters Proxies'
);

select is(
  (public.list_collection_copies('{"locations":["50000000-0000-4000-8000-000000000011"]}') ->> 'total')::integer,
  3,
  'a Location filter includes child Locations'
);

select is(
  (public.list_collection_copies('{"q":"sol"}') ->> 'total')::integer,
  3,
  'text search matches the Card name'
);

-- Copy detail ------------------------------------------------------------

select is(
  public.card_copy_detail('60000000-0000-4000-8000-000000000012') #>> '{printing,setCode}',
  'lea',
  'copy detail includes the Printing'
);

select is(
  public.card_copy_detail('60000000-0000-4000-8000-000000000012') #>> '{owner,displayName}',
  'Alice',
  'copy detail includes the Owner'
);

-- Owner edit and Movement history ---------------------------------------

with changed as (
  update public.card_copies
  set location_id = '50000000-0000-4000-8000-000000000012'
  where id = '60000000-0000-4000-8000-000000000011'
  returning 1
)
select is(
  (select count(*) from changed),
  1::bigint,
  'the Owner can move their Card Copy'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000011'
     and movement_type = 'location_change'),
  1::bigint,
  'moving a Card Copy writes a location_change Movement'
);

select is(
  (select to_location_name from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000011'
     and movement_type = 'location_change'),
  'Box B',
  'the Movement snapshots the destination Location'
);

select is(
  (public.list_collection_copies('{"locations":["50000000-0000-4000-8000-000000000012"]}') ->> 'total')::integer,
  2,
  'the moved Card Copy now appears under the child Location filter'
);

select throws_ok(
  $$ update public.card_copies
     set finish = 'etched'
     where id = '60000000-0000-4000-8000-000000000011' $$,
  'P0001',
  null,
  'the Owner cannot set a Finish the Printing does not offer'
);

-- Privileges -------------------------------------------------------------

select ok(
  has_function_privilege('authenticated', 'public.list_collection_copies(jsonb)', 'execute'),
  'authenticated Users may list their Collection'
);

select ok(
  not has_function_privilege('anon', 'public.list_collection_copies(jsonb)', 'execute'),
  'anonymous callers may not list a Collection'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-0000000000d1');
set local role authenticated;

select is(
  (public.list_collection_copies('{}') ->> 'total')::integer,
  1,
  'a second User sees only their own Card Copies'
);

reset role;

select * from finish();
rollback;
