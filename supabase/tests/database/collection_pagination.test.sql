begin;

create extension if not exists pgtap with schema extensions;

select plan(23);

-- Fixtures ---------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data)
values (
  '00000000-0000-4000-8000-0000000000e1',
  'alice-pagination@example.test',
  '{"display_name":"Alice"}'
);

insert into public.cards (id, oracle_id, name)
values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Alpha'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Bravo'),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003', 'Charlie'),
  ('10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004', 'Delta'),
  ('10000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000005', 'Echo');

insert into public.locations (id, name, location_type)
values ('50000000-0000-4000-8000-000000000021', 'Binder X', 'binder');

insert into public.locations (id, name, parent_id, location_type)
values ('50000000-0000-4000-8000-000000000022', 'Box Y', '50000000-0000-4000-8000-000000000021', 'box');

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, finish, condition, is_proxy
)
values
  (
    '60000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000022',
    '10000000-0000-4000-8000-000000000001',
    'foil', 'NM', false
  ),
  (
    '60000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000021',
    '10000000-0000-4000-8000-000000000002',
    'foil', 'NM', false
  ),
  (
    '60000000-0000-4000-8000-000000000003',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000021',
    '10000000-0000-4000-8000-000000000003',
    'nonfoil', 'NM', false
  ),
  (
    '60000000-0000-4000-8000-000000000004',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000021',
    '10000000-0000-4000-8000-000000000004',
    'nonfoil', 'NM', false
  ),
  (
    '60000000-0000-4000-8000-000000000005',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000022',
    '10000000-0000-4000-8000-000000000005',
    'nonfoil', 'NM', false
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

create function pg_temp.item_names(result jsonb)
returns text[]
language sql
as $$
  select coalesce(
    array_agg(item -> 'card' ->> 'name' order by ord),
    '{}'::text[]
  )
  from jsonb_array_elements(result -> 'items') with ordinality as entry(item, ord);
$$;

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-0000000000e1');
set local role authenticated;

-- Pagination -------------------------------------------------------------

select is(
  pg_temp.item_names(public.list_collection_copies('{"page":1,"pageSize":2}')),
  array['Alpha', 'Bravo']::text[],
  'the first page returns the first slice in Collection order'
);

select is(
  (public.list_collection_copies('{"page":1,"pageSize":2}') ->> 'total')::integer,
  5,
  'the first page still reports the full matching total'
);

select is(
  (
    select jsonb_build_object(
      'page', (result ->> 'page')::integer,
      'pageSize', (result ->> 'pageSize')::integer
    )
    from public.list_collection_copies('{"page":1,"pageSize":2}') as result
  ),
  '{"page":1,"pageSize":2}'::jsonb,
  'the first page echoes the requested page and page size'
);

select is(
  pg_temp.item_names(public.list_collection_copies('{}')),
  array['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']::text[],
  'the default call returns every matching row in Collection order'
);

select is(
  (
    select jsonb_build_object(
      'page', (result ->> 'page')::integer,
      'pageSize', (result ->> 'pageSize')::integer,
      'total', (result ->> 'total')::integer,
      'truncated', (result ->> 'truncated')::boolean
    )
    from public.list_collection_copies('{}') as result
  ),
  '{"page":1,"pageSize":500,"total":5,"truncated":false}'::jsonb,
  'the default call keeps page 1 at the historic default size'
);

select is(
  pg_temp.item_names(public.list_collection_copies('{"page":2,"pageSize":2}')),
  array['Charlie', 'Delta']::text[],
  'a middle page returns the next slice'
);

select is(
  pg_temp.item_names(public.list_collection_copies('{"page":3,"pageSize":2}')),
  array['Echo']::text[],
  'the last page returns the remaining partial slice'
);

select is(
  (public.list_collection_copies('{"page":3,"pageSize":2}') ->> 'total')::integer,
  5,
  'the last partial page reports the full matching total'
);

select is(
  jsonb_array_length(public.list_collection_copies('{"page":99,"pageSize":2}') -> 'items'),
  0,
  'a page past the end returns no rows'
);

select is(
  (public.list_collection_copies('{"page":99,"pageSize":2}') ->> 'total')::integer,
  5,
  'a page past the end still reports the full matching total'
);

-- Filter combinations ----------------------------------------------------

select is(
  (
    public.list_collection_copies(
      '{"finishes":["foil"],"locations":["50000000-0000-4000-8000-000000000021"],"page":1,"pageSize":1}'
    ) ->> 'total'
  )::integer,
  2,
  'paging combines with Finish and Location subtree filters'
);

select is(
  pg_temp.item_names(
    public.list_collection_copies(
      '{"finishes":["foil"],"locations":["50000000-0000-4000-8000-000000000021"],"page":1,"pageSize":1}'
    )
  ),
  array['Alpha']::text[],
  'the filtered first page returns its first slice'
);

select is(
  pg_temp.item_names(
    public.list_collection_copies(
      '{"finishes":["foil"],"locations":["50000000-0000-4000-8000-000000000021"],"page":2,"pageSize":1}'
    )
  ),
  array['Bravo']::text[],
  'the filtered second page returns the next slice'
);

select is(
  (
    public.list_collection_copies(
      '{"q":"a","conditions":["NM"],"finishes":["foil"],"page":1,"pageSize":1}'
    ) ->> 'total'
  )::integer,
  2,
  'paging combines with text, Condition, and Finish filters'
);

select is(
  jsonb_array_length(
    public.list_collection_copies(
      '{"q":"a","conditions":["NM"],"finishes":["foil"],"page":99,"pageSize":1}'
    ) -> 'items'
  ),
  0,
  'a filtered page past the end returns no rows'
);

-- Page fallbacks and clamping --------------------------------------------

select is(
  pg_temp.item_names(public.list_collection_copies('{"page":"nope","pageSize":2}')),
  array['Alpha', 'Bravo']::text[],
  'an invalid page falls back to page 1'
);

select is(
  (public.list_collection_copies('{"page":"nope","pageSize":2}') ->> 'page')::integer,
  1,
  'an invalid page reports page 1'
);

select is(
  pg_temp.item_names(public.list_collection_copies('{"pageSize":2}')),
  array['Alpha', 'Bravo']::text[],
  'a missing page defaults to page 1'
);

select is(
  (public.list_collection_copies('{"page":1,"pageSize":5000}') ->> 'pageSize')::integer,
  1000,
  'a page size above the maximum is clamped'
);

select is(
  (public.list_collection_copies('{"page":1,"pageSize":0}') ->> 'pageSize')::integer,
  1,
  'a page size below the minimum is clamped'
);

-- Legacy limit callers stay on page 1 ------------------------------------

select is(
  pg_temp.item_names(public.list_collection_copies('{"limit":2}')),
  array['Alpha', 'Bravo']::text[],
  'the legacy limit parameter still returns the first page'
);

select is(
  (public.list_collection_copies('{"limit":2}') ->> 'pageSize')::integer,
  2,
  'the legacy limit parameter is reported as the page size'
);

-- Stable paging for copies that share every sort key ---------------------

reset role;

insert into public.cards (id, oracle_id, name)
values ('10000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000006', 'Foxtrot');

select pg_temp.act_as('00000000-0000-4000-8000-0000000000e1');
set local role authenticated;

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, finish, condition, is_proxy
)
values
  (
    '60000000-0000-4000-8000-000000000061',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000021',
    '10000000-0000-4000-8000-000000000006',
    'nonfoil', 'NM', false
  ),
  (
    '60000000-0000-4000-8000-000000000062',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000021',
    '10000000-0000-4000-8000-000000000006',
    'nonfoil', 'NM', false
  ),
  (
    '60000000-0000-4000-8000-000000000063',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000021',
    '10000000-0000-4000-8000-000000000006',
    'nonfoil', 'NM', false
  );

select is(
  (
    select count(distinct id)
    from (
      select public.list_collection_copies(
        jsonb_build_object('page', page, 'pageSize', 1)
      ) #>> '{items,0,id}' as id
      from generate_series(1, 8) as page
    ) pages
  ),
  8::bigint,
  'paging across copies that share every sort key neither repeats nor skips rows'
);

reset role;

select * from finish();
rollback;
