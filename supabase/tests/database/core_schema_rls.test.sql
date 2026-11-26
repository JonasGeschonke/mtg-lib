begin;

create extension if not exists pgtap with schema extensions;

select plan(52);

-- Fixtures ---------------------------------------------------------------
-- Profiles are created by the auth.users trigger from the migration.

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-00000000000a', 'alice@example.test', '{"display_name":"Alice"}'),
  ('00000000-0000-4000-8000-00000000000b', 'bob@example.test', '{"display_name":"Bob"}'),
  ('00000000-0000-4000-8000-00000000000c', 'carol@example.test', '{"display_name":"Carol"}');

update public.profiles
set role = 'administrator'
where id = '00000000-0000-4000-8000-00000000000c';

insert into public.cards (
  id, oracle_id, name, mana_cost, mana_value, type_line, oracle_text,
  colors, color_identity, keywords, legalities
)
values (
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  'Sol Ring',
  '{1}',
  1,
  'Artifact',
  '{T}: Add {C}{C}.',
  '{}',
  '{}',
  array['test-keyword'],
  '{"commander":"legal"}'::jsonb
);

insert into public.printings (
  id, scryfall_id, card_id, set_code, set_name, collector_number, rarity, finishes
)
values (
  '30000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'cmr',
  'Commander Legends',
  '1',
  'uncommon',
  array['nonfoil', 'foil']::public.card_finish[]
);

insert into public.locations (id, name, location_type)
values
  ('50000000-0000-4000-8000-000000000001', 'Binder A', 'binder'),
  ('50000000-0000-4000-8000-000000000002', 'Binder B', 'binder');

insert into public.locations (id, name, parent_id, location_type)
values ('50000000-0000-4000-8000-000000000003', 'Alice Deck', null, 'deck');

insert into public.decks (id, creator_id, notes)
values (
  '50000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-00000000000a',
  'Alice''s deck'
);

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, printing_id,
  finish, condition, language, purchase_price, purchase_currency
)
values (
  '60000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-00000000000a',
  '00000000-0000-4000-8000-00000000000a',
  '50000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  'nonfoil',
  'NM',
  'en',
  4.50,
  'EUR'
);

insert into public.card_copies (
  id, owner_id, custodian_id, location_id, card_id, printing_id,
  finish, condition, language
)
values (
  '60000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-00000000000a',
  '00000000-0000-4000-8000-00000000000a',
  '50000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  'foil',
  'LP',
  'en'
);

insert into public.deck_slots (id, deck_id, card_id, state, copy_id)
values (
  '70000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000001',
  'assigned',
  '60000000-0000-4000-8000-000000000001'
);

-- The insert trigger writes the initial Movement.
select is(
  (select count(*) from public.movements where copy_id = '60000000-0000-4000-8000-000000000001'),
  1::bigint,
  'creating a Card Copy writes its initial Movement'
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

-- Owner-only Card Copy writes -------------------------------------------

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000b');
set local role authenticated;

with changed as (
  update public.card_copies
  set condition = 'LP'
  where id = '60000000-0000-4000-8000-000000000001'
  returning 1
)
select is(
  (select count(*) from changed),
  0::bigint,
  'a non-owner cannot update another User''s Card Copy'
);

select is(
  (select condition::text from public.card_copies
   where id = '60000000-0000-4000-8000-000000000001'),
  'NM',
  'the non-owner update left the Card Copy unchanged'
);

select throws_ok(
  $$
    insert into public.card_copies (
      owner_id, custodian_id, location_id, card_id, finish, condition
    )
    values (
      '00000000-0000-4000-8000-00000000000a',
      '00000000-0000-4000-8000-00000000000b',
      '50000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001',
      'nonfoil',
      'NM'
    )
  $$,
  '42501',
  null,
  'a User cannot create a Card Copy owned by someone else'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
set local role authenticated;

with changed as (
  update public.card_copies
  set condition = 'LP'
  where id = '60000000-0000-4000-8000-000000000001'
  returning 1
)
select is(
  (select count(*) from changed),
  1::bigint,
  'the Owner can update their Card Copy'
);

select is(
  (select condition::text from public.card_copies
   where id = '60000000-0000-4000-8000-000000000001'),
  'LP',
  'the Owner update persisted'
);

with changed as (
  update public.card_copies
  set location_id = '50000000-0000-4000-8000-000000000002'
  where id = '60000000-0000-4000-8000-000000000001'
  returning 1
)
select is(
  (select count(*) from changed),
  1::bigint,
  'the Owner can move their Card Copy'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000001'
     and movement_type = 'location_change'),
  1::bigint,
  'a Location change writes one location_change Movement'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000001'),
  2::bigint,
  'creation and move are both retained in Movement history'
);

select is(
  (select from_location_name from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000001'
     and movement_type = 'location_change'),
  'Binder A',
  'a Movement snapshots the previous Location name'
);

select is(
  (select to_location_name from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000001'
     and movement_type = 'location_change'),
  'Binder B',
  'a Movement snapshots the new Location name'
);

-- Shared Deck access ----------------------------------------------------

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000b');
set local role authenticated;

select is(
  (select count(*) from public.decks where id = '50000000-0000-4000-8000-000000000003'),
  1::bigint,
  'any authenticated User can read a shared Deck'
);

with changed as (
  update public.decks
  set notes = 'Updated by Bob'
  where id = '50000000-0000-4000-8000-000000000003'
  returning 1
)
select is(
  (select count(*) from changed),
  1::bigint,
  'any authenticated User can edit a shared Deck'
);

select is(
  (select notes from public.decks where id = '50000000-0000-4000-8000-000000000003'),
  'Updated by Bob',
  'the shared Deck edit persisted'
);

-- Archive, no hard delete, Movement history ----------------------------

select throws_ok(
  $$ delete from public.card_copies
     where id = '60000000-0000-4000-8000-000000000001' $$,
  '42501',
  null,
  'authenticated clients have no delete privilege on Card Copies'
);

select is(
  (select count(*) from public.card_copies where id = '60000000-0000-4000-8000-000000000001'),
  1::bigint,
  'the blocked delete left the Card Copy in place'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
set local role authenticated;

with changed as (
  update public.card_copies
  set archived_at = now()
  where id = '60000000-0000-4000-8000-000000000001'
  returning 1
)
select is(
  (select count(*) from changed),
  1::bigint,
  'the Owner can archive their Card Copy'
);

select ok(
  (select archived_at from public.card_copies where id = '60000000-0000-4000-8000-000000000001') is not null,
  'archiving sets archived_at'
);

select is(
  (select state::text from public.deck_slots where id = '70000000-0000-4000-8000-000000000001'),
  'planned',
  'archiving unassigns the Card Copy from its Deck Slot'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000001'
     and movement_type = 'archived'),
  1::bigint,
  'archiving writes an archived Movement'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000001'),
  3::bigint,
  'archiving retains all prior Movement history'
);

select throws_ok(
  $$ update public.movements set note = 'rewritten' $$,
  '42501',
  null,
  'authenticated clients cannot update Movement history'
);

select throws_ok(
  $$ delete from public.movements $$,
  '42501',
  null,
  'authenticated clients cannot delete Movement history'
);

reset role;

select throws_ok(
  $$ delete from public.card_copies
     where id = '60000000-0000-4000-8000-000000000001' $$,
  'P0001',
  null,
  'even a privileged caller cannot hard-delete a Card Copy'
);

select is(
  (select count(*) from public.card_copies where id = '60000000-0000-4000-8000-000000000001'),
  1::bigint,
  'the rejected privileged delete retained the archived Card Copy'
);

select throws_ok(
  $$ delete from public.movements $$,
  'P0001',
  null,
  'Movement history rejects deletion at the table level'
);

select throws_ok(
  $$ update public.movements set note = 'rewritten' $$,
  'P0001',
  null,
  'Movement history rejects updates at the table level'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000001'),
  3::bigint,
  'failed mutation attempts did not change Movement history'
);

-- Loans and returns -----------------------------------------------------

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
set local role authenticated;

select lives_ok(
  $$ insert into public.loans (id, owner_id, custodian_id)
     values (
       '80000000-0000-4000-8000-000000000001',
       '00000000-0000-4000-8000-00000000000a',
       '00000000-0000-4000-8000-00000000000b'
     ) $$,
  'the Owner can record a Loan'
);

select lives_ok(
  $$ insert into public.loan_items (loan_id, copy_id)
     values (
       '80000000-0000-4000-8000-000000000001',
       '60000000-0000-4000-8000-000000000002'
     ) $$,
  'the Owner can add their Card Copy to the Loan'
);

with changed as (
  update public.card_copies
  set custodian_id = '00000000-0000-4000-8000-00000000000b',
      location_id = '50000000-0000-4000-8000-000000000002'
  where id = '60000000-0000-4000-8000-000000000002'
  returning 1
)
select is(
  (select count(*) from changed),
  1::bigint,
  'the loan handover moves Custody and Location'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000002'
     and movement_type = 'loan'),
  1::bigint,
  'the loan handover writes a loan Movement'
);

select throws_ok(
  $$ update public.card_copies
     set location_id = '50000000-0000-4000-8000-000000000001'
     where id = '60000000-0000-4000-8000-000000000002' $$,
  'P0001',
  null,
  'a borrowed Card Copy cannot be moved before it is returned'
);

with closed_loan as (
  update public.loans
  set state = 'returned', returned_at = now()
  where id = '80000000-0000-4000-8000-000000000001'
  returning 1
),
closed_items as (
  update public.loan_items
  set returned_at = now()
  where loan_id = '80000000-0000-4000-8000-000000000001'
  returning 1
)
select is(
  (select count(*) from closed_loan) + (select count(*) from closed_items),
  2::bigint,
  'the Loan and its items can be marked returned'
);

with changed as (
  update public.card_copies
  set custodian_id = '00000000-0000-4000-8000-00000000000a',
      location_id = '50000000-0000-4000-8000-000000000001'
  where id = '60000000-0000-4000-8000-000000000002'
  returning 1
)
select is(
  (select count(*) from changed),
  1::bigint,
  'the return restores the Owner as Custodian'
);

select is(
  (select count(*) from public.movements
   where copy_id = '60000000-0000-4000-8000-000000000002'
     and movement_type = 'return'),
  1::bigint,
  'the return writes a return Movement'
);

-- Administrator-only settings and account operations -------------------

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
set local role authenticated;

with changed as (
  update public.instance_settings
  set instance_name = 'Taken over by Alice'
  where id = true
  returning 1
)
select is(
  (select count(*) from changed),
  0::bigint,
  'a non-administrator cannot update instance settings'
);

select is(
  (select instance_name from public.instance_settings where id = true),
  'MTG Library',
  'the blocked settings update changed nothing'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000c');
set local role authenticated;

with changed as (
  update public.instance_settings
  set instance_name = 'Home Library'
  where id = true
  returning 1
)
select is(
  (select count(*) from changed),
  1::bigint,
  'an Administrator can update instance settings'
);

select is(
  (select instance_name from public.instance_settings where id = true),
  'Home Library',
  'the Administrator settings update persisted'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
set local role authenticated;

select throws_ok(
  $$ select public.set_user_role('00000000-0000-4000-8000-00000000000a', 'administrator') $$,
  '42501',
  null,
  'a non-administrator cannot change roles'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000c');
set local role authenticated;

select lives_ok(
  $$ select public.set_user_role('00000000-0000-4000-8000-00000000000b', 'administrator') $$,
  'an Administrator can promote another User'
);

select is(
  (select role::text from public.profiles where id = '00000000-0000-4000-8000-00000000000b'),
  'administrator',
  'the promoted User is an Administrator'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
set local role authenticated;

select throws_ok(
  $$ update public.profiles
     set role = 'administrator'
     where id = '00000000-0000-4000-8000-00000000000a' $$,
  '42501',
  null,
  'a User cannot change their own role through a direct update'
);

with changed as (
  update public.profiles
  set display_name = 'Alice A.'
  where id = '00000000-0000-4000-8000-00000000000a'
  returning 1
)
select is(
  (select count(*) from changed),
  1::bigint,
  'a User can update their own display name'
);

-- Catalog is read-only to clients ---------------------------------------

select throws_ok(
  $$ insert into public.cards (oracle_id, name)
     values ('90000000-0000-4000-8000-000000000001', 'Forged Card') $$,
  '42501',
  null,
  'authenticated clients cannot write the catalog'
);

select is(
  (select count(*) from public.cards),
  1::bigint,
  'authenticated clients can read the catalog'
);

-- Location constraints --------------------------------------------------

select throws_ok(
  $$ insert into public.locations (id, name, parent_id)
     values (
       '50000000-0000-4000-8000-000000000010',
       'Inside a Deck',
       '50000000-0000-4000-8000-000000000003'
     ) $$,
  'P0001',
  null,
  'a Deck cannot contain child Locations'
);

select throws_ok(
  $$ delete from public.locations
     where id = '50000000-0000-4000-8000-000000000002' $$,
  'P0001',
  null,
  'a Location holding Card Copies cannot be deleted, even archived ones'
);

select lives_ok(
  $$ insert into public.locations (id, name)
     values ('50000000-0000-4000-8000-000000000009', 'Empty Box') $$,
  'authenticated Users can create a Location'
);

select lives_ok(
  $$ delete from public.locations
     where id = '50000000-0000-4000-8000-000000000009' $$,
  'an empty Location can be deleted'
);

select is(
  (select count(*) from public.locations where id = '50000000-0000-4000-8000-000000000009'),
  0::bigint,
  'the empty Location is gone'
);

reset role;

select * from finish();
rollback;
