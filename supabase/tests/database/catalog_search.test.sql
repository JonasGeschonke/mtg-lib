begin;

create extension if not exists pgtap with schema extensions;

select plan(30);

-- Fixtures ---------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-0000000000a1', 'alice-search@example.test', '{"display_name":"Alice"}'),
  ('00000000-0000-4000-8000-0000000000b1', 'bob-search@example.test', '{"display_name":"Bob"}');

insert into public.cards (
  id, oracle_id, name, mana_cost, mana_value, type_line, oracle_text,
  colors, color_identity, keywords, legalities, layout, power, toughness,
  power_numeric, toughness_numeric
)
values
  (
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'Sol Ring', '{1}', 1, 'Artifact', '{T}: Add {C}{C}.',
    '{}', '{}', '{}', '{"commander":"legal"}', 'normal', null, null, null, null
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    'Llanowar Elves', '{G}', 1, 'Creature — Elf Druid', '{T}: Add {G}.',
    '{G}', '{G}', '{}', '{"commander":"legal"}', 'normal', '1', '1', 1, 1
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000003',
    'Lightning Bolt', '{R}', 1, 'Instant', 'Lightning Bolt deals 3 damage to any target.',
    '{R}', '{R}', '{}', '{"commander":"legal"}', 'normal', null, null, null, null
  ),
  (
    '10000000-0000-4000-8000-000000000004',
    '20000000-0000-4000-8000-000000000004',
    'Tarmogoyf', '{1}{G}', 2, 'Creature — Lhurgoyf',
    'Tarmogoyf''s power is equal to the number of card types among cards in all graveyards.',
    '{G}', '{G}', '{}', '{"commander":"legal"}', 'normal', '*', '1+*', null, null
  ),
  (
    '10000000-0000-4000-8000-000000000005',
    '20000000-0000-4000-8000-000000000005',
    'Birds of Paradise', '{G}', 1, 'Creature — Bird', 'Flying. {T}: Add one mana of any color.',
    '{G}', '{G}', array['Flying'], '{"commander":"legal"}', 'normal', '0', '1', 0, 1
  ),
  (
    '10000000-0000-4000-8000-000000000006',
    '20000000-0000-4000-8000-000000000006',
    'Delver of Secrets // Insectile Aberration', null, 1, null, null,
    '{U}', '{U}', '{}', '{"commander":"not_legal"}', 'transform', null, null, null, null
  );

insert into public.card_faces (
  card_id, face_index, name, mana_cost, type_line, oracle_text, colors, color_identity,
  power, toughness, power_numeric, toughness_numeric
)
values
  (
    '10000000-0000-4000-8000-000000000006', 0,
    'Delver of Secrets', '{U}', 'Creature — Human Insect',
    'At the beginning of your upkeep, look at the top card of your library.',
    '{U}', '{U}', '1', '1', 1, 1
  ),
  (
    '10000000-0000-4000-8000-000000000006', 1,
    'Insectile Aberration', null, 'Creature — Human Insect', 'Flying',
    '{U}', '{U}', '3', '2', 3, 2
  );

insert into public.printings (
  id, scryfall_id, card_id, set_code, set_name, collector_number, language,
  rarity, finishes, released_at
)
values
  (
    '30000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'cmr', 'Commander Legends', '1', 'en', 'uncommon',
    array['nonfoil', 'foil']::public.card_finish[], '2020-11-20'
  ),
  (
    '30000000-0000-4000-8000-000000000002',
    '40000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000001',
    'lea', 'Limited Edition Alpha', '270', 'en', 'rare',
    array['nonfoil', 'foil']::public.card_finish[], '1993-08-05'
  ),
  (
    '30000000-0000-4000-8000-000000000003',
    '40000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000002',
    'm10', 'Magic 2010', '186', 'en', 'common',
    array['nonfoil', 'foil']::public.card_finish[], '2009-07-17'
  ),
  (
    '30000000-0000-4000-8000-000000000004',
    '40000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000003',
    'm10', 'Magic 2010', '146', 'en', 'common',
    array['nonfoil', 'foil']::public.card_finish[], '2009-07-17'
  ),
  (
    '30000000-0000-4000-8000-000000000005',
    '40000000-0000-4000-8000-000000000005',
    '10000000-0000-4000-8000-000000000004',
    'fut', 'Future Sight', '153', 'en', 'rare',
    array['nonfoil', 'foil']::public.card_finish[], '2007-05-04'
  ),
  (
    '30000000-0000-4000-8000-000000000006',
    '40000000-0000-4000-8000-000000000006',
    '10000000-0000-4000-8000-000000000005',
    'm10', 'Magic 2010', '169', 'en', 'rare',
    array['nonfoil', 'foil']::public.card_finish[], '2009-07-17'
  ),
  (
    '30000000-0000-4000-8000-000000000007',
    '40000000-0000-4000-8000-000000000007',
    '10000000-0000-4000-8000-000000000006',
    'isd', 'Innistrad', '51', 'en', 'common',
    array['nonfoil', 'foil']::public.card_finish[], '2011-09-30'
  );

insert into public.locations (id, name, location_type)
values
  ('50000000-0000-4000-8000-000000000001', 'Binder A', 'binder'),
  ('50000000-0000-4000-8000-000000000002', 'Binder B', 'binder');

insert into public.locations (id, name, parent_id, location_type)
values ('50000000-0000-4000-8000-000000000003', 'Box in A', '50000000-0000-4000-8000-000000000001', 'box');

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, printing_id,
  finish, condition, language, is_proxy
)
values
  (
    '60000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-0000000000a1',
    '00000000-0000-4000-8000-0000000000a1',
    '50000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000001',
    'nonfoil', 'NM', 'en', false
  ),
  (
    '60000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-0000000000a1',
    '00000000-0000-4000-8000-0000000000a1',
    '50000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000002',
    'foil', 'LP', 'ja', false
  ),
  (
    '60000000-0000-4000-8000-000000000003',
    '00000000-0000-4000-8000-0000000000a1',
    '00000000-0000-4000-8000-0000000000a1',
    '50000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000003',
    '30000000-0000-4000-8000-000000000004',
    'foil', 'MP', 'en', false
  ),
  (
    '60000000-0000-4000-8000-000000000004',
    '00000000-0000-4000-8000-0000000000a1',
    '00000000-0000-4000-8000-0000000000a1',
    '50000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000004',
    '30000000-0000-4000-8000-000000000005',
    null, null, 'en', true
  ),
  (
    '60000000-0000-4000-8000-000000000005',
    '00000000-0000-4000-8000-0000000000a1',
    '00000000-0000-4000-8000-0000000000a1',
    '50000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000006',
    '30000000-0000-4000-8000-000000000007',
    'nonfoil', 'HP', 'en', false
  ),
  (
    '60000000-0000-4000-8000-000000000006',
    '00000000-0000-4000-8000-0000000000a1',
    '00000000-0000-4000-8000-0000000000a1',
    '50000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000003',
    '30000000-0000-4000-8000-000000000004',
    'nonfoil', 'NM', 'ja', false
  ),
  (
    '60000000-0000-4000-8000-000000000007',
    '00000000-0000-4000-8000-0000000000b1',
    '00000000-0000-4000-8000-0000000000b1',
    '50000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002',
    '30000000-0000-4000-8000-000000000003',
    'nonfoil', 'NM', 'en', false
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
select pg_temp.act_as('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;

-- Catalog full-text and filters -----------------------------------------

select is(
  public.search_catalog('{"q":"lightning"}') #>> '{items,0,card,name}',
  'Lightning Bolt',
  'full-text search matches a Card name'
);

select is(
  public.search_catalog('{"q":"look at the top card"}') #>> '{items,0,card,name}',
  'Delver of Secrets // Insectile Aberration',
  'full-text search also covers multi-face oracle text'
);

select is(
  (public.search_catalog('{"typeLine":"creature"}') ->> 'total')::integer,
  4,
  'type-line filtering includes faces and case-insensitive matching'
);

select is(
  (public.search_catalog('{"colors":["G"]}') ->> 'total')::integer,
  3,
  'color identity requires every selected color'
);

select is(
  public.search_catalog('{"manaValueMin":"2","manaValueMax":"2"}') #>> '{items,0,card,name}',
  'Tarmogoyf',
  'mana value range returns the Card at that value'
);

select is(
  (public.search_catalog('{"sets":["fut"]}') ->> 'total')::integer,
  1,
  'set filtering matches Printings'
);

select is(
  (public.search_catalog('{"rarities":["rare"]}') ->> 'total')::integer,
  3,
  'rarity filtering matches any Printing of a Card'
);

select is(
  (public.search_catalog('{"commanderLegal":false}') ->> 'total')::integer,
  1,
  'Commander legality filters on the local legalities mirror'
);

select is(
  public.search_catalog('{"keywords":["Flying"]}') #>> '{items,0,card,name}',
  'Birds of Paradise',
  'keyword multi-select matches Cards carrying the keyword'
);

select is(
  (public.search_catalog('{"powerMin":"1","powerMax":"3"}') ->> 'total')::integer,
  2,
  'power range uses numeric power including face values'
);

select is(
  public.search_catalog('{"powerText":"*"}') #>> '{items,0,card,name}',
  'Tarmogoyf',
  'non-numeric power can be filtered as text'
);

select is(
  (public.search_catalog('{"q":"bolt","colors":["R"]}') ->> 'total')::integer,
  1,
  'catalog facets combine in one query'
);

select is(
  (public.search_catalog('{"colors":["C"]}') ->> 'total')::integer,
  1,
  'the Colorless facet value matches Cards with an empty color identity'
);

select is(
  (public.search_catalog('{"ids":["10000000-0000-4000-8000-000000000003"]}') ->> 'total')::integer,
  1,
  'an ids filter limits the query to the requested Cards'
);

select is(
  public.search_catalog('{"ids":["10000000-0000-4000-8000-000000000003"],"includeFacets":false}') -> 'facets',
  '{}'::jsonb,
  'includeFacets=false skips facet aggregation for a page details request'
);

-- Collection scope and filters ------------------------------------------

select is(
  (public.search_catalog('{"scope":"collection"}') ->> 'total')::integer,
  4,
  'collection scope only includes Cards the signed-in User owns'
);

select is(
  (public.search_catalog('{"owned":true}') ->> 'total')::integer,
  4,
  'owned filter matches Collection scope for the signed-in User'
);

select is(
  (public.search_catalog('{"owned":false}') ->> 'total')::integer,
  2,
  'unowned filter excludes Cards with an active owned Card Copy'
);

select is(
  (public.search_catalog('{"scope":"collection","finishes":["foil"]}') ->> 'total')::integer,
  2,
  'finish filtering only counts the User''s foil Card Copies'
);

select is(
  (public.search_catalog('{"scope":"collection","conditions":["HP"]}') ->> 'total')::integer,
  1,
  'condition filtering applies to Card Copies'
);

select is(
  (public.search_catalog('{"scope":"collection","languages":["ja"]}') ->> 'total')::integer,
  2,
  'language filtering applies to Card Copies'
);

select is(
  (public.search_catalog('{"scope":"collection","proxy":true}') ->> 'total')::integer,
  1,
  'proxy filtering applies to Card Copies'
);

select is(
  (public.search_catalog('{"scope":"collection","locations":["50000000-0000-4000-8000-000000000003"]}') ->> 'total')::integer,
  1,
  'a Location filter matches Card Copies in that Location'
);

select is(
  (public.search_catalog('{"scope":"collection","locations":["50000000-0000-4000-8000-000000000001"]}') ->> 'total')::integer,
  2,
  'a Location filter includes descendant Locations'
);

-- Sorting, pagination, and facets ---------------------------------------

select is(
  public.search_catalog('{"sort":"release_date","direction":"desc"}') #>> '{items,0,card,name}',
  'Sol Ring',
  'release-date sorting uses the newest Printing of each Card'
);

select is(
  jsonb_array_length(public.search_catalog('{"pageSize":2,"page":1}') -> 'items'),
  2,
  'pagination caps the returned page'
);

select is(
  (public.search_catalog('{"pageSize":2,"page":1}') ->> 'total')::integer,
  6,
  'pagination reports the total filtered count'
);

select ok(
  exists (
    select 1
    from jsonb_array_elements(public.search_catalog('{}') -> 'facets' -> 'sets') as facet
    where facet ->> 'value' = 'lea'
  ),
  'set facets expose local Printing sets'
);

-- Privileges -------------------------------------------------------------

select ok(
  has_function_privilege('authenticated', 'public.search_catalog(jsonb)', 'execute'),
  'authenticated Users may run catalog search'
);

select ok(
  not has_function_privilege('anon', 'public.search_catalog(jsonb)', 'execute'),
  'anonymous callers may not run catalog search'
);

select * from finish();
rollback;
