begin;

create extension if not exists pgtap with schema extensions;

select plan(20);

-- Fixtures ---------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-0000000000e1', 'alice-archive@example.test', '{"display_name":"Alice"}'),
  ('00000000-0000-4000-8000-0000000000f1', 'bob-archive@example.test', '{"display_name":"Bob"}');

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

insert into public.locations (id, name, location_type)
values
  ('50000000-0000-4000-8000-000000000021', 'Binder A', 'binder'),
  ('50000000-0000-4000-8000-000000000022', 'Alice Deck', 'deck');

insert into public.decks (id, creator_id, notes)
values (
  '50000000-0000-4000-8000-000000000022',
  '00000000-0000-4000-8000-0000000000e1',
  'Alice''s deck'
);

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, printing_id
)
values
  (
    '60000000-0000-4000-8000-000000000021',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000021',
    '10000000-0000-4000-8000-000000000021',
    '30000000-0000-4000-8000-000000000021'
  ),
  (
    '60000000-0000-4000-8000-000000000022',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000021',
    '10000000-0000-4000-8000-000000000021',
    '30000000-0000-4000-8000-000000000021'
  ),
  (
    '60000000-0000-4000-8000-000000000023',
    '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000e1',
    '50000000-0000-4000-8000-000000000021',
    '10000000-0000-4000-8000-000000000021',
    '30000000-0000-4000-8000-000000000021'
  );

insert into public.deck_slots (id, deck_id, card_id, state, copy_id)
values (
  '70000000-0000-4000-8000-000000000021',
  '50000000-0000-4000-8000-000000000022',
  '10000000-0000-4000-8000-000000000021',
  'assigned',
  '60000000-0000-4000-8000-000000000021'
);

insert into public.loans (id, owner_id, custodian_id, created_by)
values (
  '80000000-0000-4000-8000-000000000021',
  '00000000-0000-4000-8000-0000000000e1',
  '00000000-0000-4000-8000-0000000000f1',
  '00000000-0000-4000-8000-0000000000e1'
);

insert into public.loan_items (loan_id, copy_id)
values ('80000000-0000-4000-8000-000000000021', '60000000-0000-4000-8000-000000000023');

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

-- Active list before archiving ------------------------------------------

select is(
  (public.list_collection_copies('{}') ->> 'total')::integer,
  3,
  'the default Collection list contains only active Card Copies'
);

-- Archive ----------------------------------------------------------------

select ok(
  public.archive_card_copy('60000000-0000-4000-8000-000000000021') ->> 'archivedAt' is not null,
  'the Owner can archive their Card Copy'
);

select is(
  (public.list_collection_copies('{}') ->> 'total')::integer,
  2,
  'an archived Card Copy disappears from the default list and count'
);

select is(
  (public.list_collection_copies('{"archived":false}') ->> 'total')::integer,
  2,
  'an explicit active filter keeps archived Card Copies out'
);

select is(
  (public.list_collection_copies('{"archived":true}') ->> 'total')::integer,
  1,
  'the archived filter exposes archived Card Copies'
);

select is(
  public.list_collection_copies('{"archived":true}') #>> '{items,0,id}',
  '60000000-0000-4000-8000-000000000021',
  'the archived filter returns the archived Card Copy'
);

select ok(
  public.list_collection_copies('{"archived":true}') #>> '{items,0,archivedAt}' is not null,
  'the Collection list reports when a Card Copy was archived'
);

select is(
  (select state::text from public.deck_slots where id = '70000000-0000-4000-8000-000000000021'),
  'planned',
  'archiving unassigns the Card Copy from its Deck Slot'
);

select is(
  (select copy_id from public.deck_slots where id = '70000000-0000-4000-8000-000000000021'),
  null::uuid,
  'the Deck Slot is left in place without a Card Copy'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000021'
     and movement_type = 'archived'),
  1::bigint,
  'archiving writes an archived Movement'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000021'),
  2::bigint,
  'archiving retains the earlier Movement history'
);

-- Restore ----------------------------------------------------------------

select ok(
  public.restore_card_copy('60000000-0000-4000-8000-000000000021') ->> 'archivedAt' is null,
  'the Owner can restore their archived Card Copy'
);

select is(
  (public.list_collection_copies('{}') ->> 'total')::integer,
  3,
  'a restored Card Copy returns to the default list and count'
);

select is(
  (public.list_collection_copies('{"archived":true}') ->> 'total')::integer,
  0,
  'a restored Card Copy leaves the archived filter'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000021'
     and movement_type = 'restored'),
  1::bigint,
  'restoring writes a restored Movement'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000021'),
  3::bigint,
  'Movement history survives archive and restore'
);

-- Loan and ownership guards ---------------------------------------------

select throws_ok(
  $$ update public.card_copies
     set archived_at = now()
     where id = '60000000-0000-4000-8000-000000000023' $$,
  'P0001',
  'a Card Copy on loan must be returned before it can be archived',
  'a Card Copy on loan cannot be archived'
);

select ok(
  (select archived_at from public.card_copies
   where id = '60000000-0000-4000-8000-000000000023') is null,
  'the blocked archive left the Card Copy active'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-0000000000f1');
set local role authenticated;

select throws_ok(
  $$ select public.archive_card_copy('60000000-0000-4000-8000-000000000022') $$,
  '42501',
  'Only the Owner can archive this Card Copy',
  'a non-owner cannot archive another User''s Card Copy'
);

select ok(
  (select archived_at from public.card_copies
   where id = '60000000-0000-4000-8000-000000000022') is null,
  'the blocked non-owner archive left the Card Copy active'
);

reset role;

select * from finish();
rollback;
