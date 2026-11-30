begin;

create extension if not exists pgtap with schema extensions;

select plan(35);

-- Fixtures ---------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-0000000000e9', 'alice-loans@example.test', '{"display_name":"Alice"}'),
  ('00000000-0000-4000-8000-0000000000f9', 'bob-loans@example.test', '{"display_name":"Bob"}'),
  ('00000000-0000-4000-8000-0000000000a9', 'cara-loans@example.test', '{"display_name":"Cara"}');

insert into public.cards (
  id, oracle_id, name, mana_cost, mana_value, type_line, oracle_text, colors, color_identity
)
values
  (
    '10000000-0000-4000-8000-000000000091', '20000000-0000-4000-8000-000000000091',
    'Sol Ring', '{1}', 1, 'Artifact', '{T}: Add {C}{C}.', '{}', '{}'
  ),
  (
    '10000000-0000-4000-8000-000000000092', '20000000-0000-4000-8000-000000000092',
    'Arcane Signet', '{2}', 2, 'Artifact', '{T}: Add one mana of any color.', '{}', '{}'
  );

insert into public.printings (
  id, scryfall_id, card_id, set_code, set_name, collector_number, language, rarity, finishes,
  released_at
)
values
  (
    '30000000-0000-4000-8000-000000000091',
    '40000000-0000-4000-8000-000000000091',
    '10000000-0000-4000-8000-000000000091',
    'cmr', 'Commander Legends', '1', 'en', 'uncommon',
    array['nonfoil']::public.card_finish[], '2020-11-20'
  ),
  (
    '30000000-0000-4000-8000-000000000092',
    '40000000-0000-4000-8000-000000000092',
    '10000000-0000-4000-8000-000000000092',
    'cmr', 'Commander Legends', '2', 'en', 'uncommon',
    array['nonfoil']::public.card_finish[], '2020-11-20'
  );

insert into public.locations (id, name, location_type)
values
  ('50000000-0000-4000-8000-000000000091', 'Alice Binder', 'binder'),
  ('50000000-0000-4000-8000-000000000092', 'Bob Binder', 'binder'),
  ('50000000-0000-4000-8000-000000000093', 'Return Shelf', 'other');

insert into public.card_copies (id, owner_id, custodian_id, location_id, card_id, printing_id, archived_at)
values
  (
    '60000000-0000-4000-8000-000000000091',
    '00000000-0000-4000-8000-0000000000e9',
    '00000000-0000-4000-8000-0000000000e9',
    '50000000-0000-4000-8000-000000000091',
    '10000000-0000-4000-8000-000000000091',
    '30000000-0000-4000-8000-000000000091',
    null
  ),
  (
    '60000000-0000-4000-8000-000000000092',
    '00000000-0000-4000-8000-0000000000e9',
    '00000000-0000-4000-8000-0000000000e9',
    '50000000-0000-4000-8000-000000000091',
    '10000000-0000-4000-8000-000000000092',
    '30000000-0000-4000-8000-000000000092',
    null
  ),
  (
    '60000000-0000-4000-8000-000000000093',
    '00000000-0000-4000-8000-0000000000e9',
    '00000000-0000-4000-8000-0000000000e9',
    '50000000-0000-4000-8000-000000000091',
    '10000000-0000-4000-8000-000000000091',
    '30000000-0000-4000-8000-000000000091',
    now()
  ),
  (
    '60000000-0000-4000-8000-000000000094',
    '00000000-0000-4000-8000-0000000000f9',
    '00000000-0000-4000-8000-0000000000f9',
    '50000000-0000-4000-8000-000000000092',
    '10000000-0000-4000-8000-000000000091',
    '30000000-0000-4000-8000-000000000091',
    null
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
select pg_temp.act_as('00000000-0000-4000-8000-0000000000e9');
set local role authenticated;

-- Lend -------------------------------------------------------------------

select is(
  public.create_loan(
    '00000000-0000-4000-8000-0000000000f9',
    array[
      '60000000-0000-4000-8000-000000000091',
      '60000000-0000-4000-8000-000000000092'
    ]::uuid[],
    '50000000-0000-4000-8000-000000000092',
    'Friday night Commander'
  ) ->> 'state',
  'active',
  'the Owner can lend several Card Copies to another User'
);

select is(
  (
    select count(*)
    from public.card_copies
    where id in (
      '60000000-0000-4000-8000-000000000091',
      '60000000-0000-4000-8000-000000000092'
    )
      and custodian_id = '00000000-0000-4000-8000-0000000000f9'
      and location_id = '50000000-0000-4000-8000-000000000092'
  ),
  2::bigint,
  'lending moves Custody and Location for every Card Copy'
);

select is(
  (
    select count(*)
    from public.movements
    where copy_id in (
      '60000000-0000-4000-8000-000000000091',
      '60000000-0000-4000-8000-000000000092'
    )
      and movement_type = 'loan'
  ),
  2::bigint,
  'lending records one loan Movement per Card Copy'
);

select is(
  (
    select count(*)
    from public.movements
    where copy_id in (
      '60000000-0000-4000-8000-000000000091',
      '60000000-0000-4000-8000-000000000092'
    )
      and movement_type = 'loan'
      and loan_id = (
        select id from public.loans
        where owner_id = '00000000-0000-4000-8000-0000000000e9'
          and custodian_id = '00000000-0000-4000-8000-0000000000f9'
      )
  ),
  2::bigint,
  'loan Movements are linked to their Loan'
);

select is(
  (public.list_loans('{"state":"active"}') ->> 'total')::integer,
  1,
  'the Loan list shows the active Loan'
);

select is(
  public.list_loans('{"state":"active"}') #>> '{items,0,outstandingCount}',
  '2',
  'the Loan list reports outstanding Card Copies'
);

select is(
  jsonb_array_length(public.loan_detail((
    select id from public.loans
    where owner_id = '00000000-0000-4000-8000-0000000000e9'
      and custodian_id = '00000000-0000-4000-8000-0000000000f9'
  )) -> 'items'),
  2,
  'Loan detail lists every Card Copy on the Loan'
);

select is(
  jsonb_array_length(public.loan_detail((
    select id from public.loans
    where owner_id = '00000000-0000-4000-8000-0000000000e9'
      and custodian_id = '00000000-0000-4000-8000-0000000000f9'
  )) -> 'movements'),
  2,
  'Loan detail includes the linked loan Movements'
);

select throws_ok(
  $$ select public.archive_card_copy('60000000-0000-4000-8000-000000000091') $$,
  'P0001',
  'a Card Copy on loan must be returned before it can be archived',
  'a Card Copy on loan cannot be archived'
);

select throws_ok(
  $$ update public.card_copies
     set location_id = '50000000-0000-4000-8000-000000000093'
     where id = '60000000-0000-4000-8000-000000000091' $$,
  'P0001',
  'a Card Copy on loan cannot be moved until it is returned',
  'a Card Copy on loan cannot be moved by its Owner'
);

select throws_ok(
  $$ select public.create_loan(
       '00000000-0000-4000-8000-0000000000a9',
       array['60000000-0000-4000-8000-000000000091']::uuid[],
       '50000000-0000-4000-8000-000000000091'
     ) $$,
  'P0001',
  'only active Card Copies owned by you and currently with you can be lent',
  'a borrowed Card Copy cannot be lent onward'
);

select throws_ok(
  $$ select public.create_loan(
       '00000000-0000-4000-8000-0000000000f9',
       array['60000000-0000-4000-8000-000000000093']::uuid[],
       '50000000-0000-4000-8000-000000000092'
     ) $$,
  'P0001',
  'only active Card Copies owned by you and currently with you can be lent',
  'an archived Card Copy cannot be lent'
);

select throws_ok(
  $$ select public.create_loan(
       '00000000-0000-4000-8000-0000000000f9',
       array[
         '60000000-0000-4000-8000-000000000092',
         '60000000-0000-4000-8000-000000000092'
       ]::uuid[],
       '50000000-0000-4000-8000-000000000092'
     ) $$,
  '22023',
  'a Card Copy cannot appear twice in one Loan',
  'a Loan cannot list the same Card Copy twice'
);

select throws_ok(
  $$ select public.create_loan(
       '00000000-0000-4000-8000-0000000000f9',
       array['60000000-0000-4000-8000-000000000091']::uuid[],
       '50000000-0000-4000-8000-000000000099'
     ) $$,
  'P0002',
  'Destination Location not found',
  'a Loan needs an existing destination Location'
);

-- Borrower's view and return --------------------------------------------

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-0000000000f9');
set local role authenticated;

select is(
  (public.list_loans('{"state":"active","role":"borrowed"}') ->> 'total')::integer,
  1,
  'the borrower sees the Loan as borrowed'
);

select throws_ok(
  $$ select public.create_loan(
       '00000000-0000-4000-8000-0000000000e9',
       array['60000000-0000-4000-8000-000000000092']::uuid[],
       '50000000-0000-4000-8000-000000000091'
     ) $$,
  'P0001',
  'only active Card Copies owned by you and currently with you can be lent',
  'a borrower cannot lend another User''s Card Copy'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-0000000000a9');
set local role authenticated;

select throws_ok(
  $$ select public.return_loan_items(
       (select id from public.loans
        where owner_id = '00000000-0000-4000-8000-0000000000e9'
          and custodian_id = '00000000-0000-4000-8000-0000000000f9'),
       null,
       '50000000-0000-4000-8000-000000000091'
     ) $$,
  '42501',
  'only the Owner or the borrower can record this return',
  'a third User cannot record the return'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-0000000000f9');
set local role authenticated;

select is(
  public.return_loan_items(
    (select id from public.loans
     where owner_id = '00000000-0000-4000-8000-0000000000e9'
       and custodian_id = '00000000-0000-4000-8000-0000000000f9'),
    array['60000000-0000-4000-8000-000000000091']::uuid[],
    '50000000-0000-4000-8000-000000000093'
  ) ->> 'state',
  'active',
  'a partial return leaves the Loan active'
);

select is(
  (
    select custodian_id::text || '|' || location_id::text
    from public.card_copies
    where id = '60000000-0000-4000-8000-000000000091'
  ),
  '00000000-0000-4000-8000-0000000000e9|50000000-0000-4000-8000-000000000093',
  'the borrower can return a Card Copy and Custody reverts to the Owner'
);

select ok(
  (
    select returned_at is not null
    from public.loan_items
    where loan_id = (
      select id from public.loans
      where owner_id = '00000000-0000-4000-8000-0000000000e9'
        and custodian_id = '00000000-0000-4000-8000-0000000000f9'
    )
      and copy_id = '60000000-0000-4000-8000-000000000091'
  ),
  'the returned Loan item records when it came back'
);

select is(
  (
    select count(*)
    from public.movements
    where copy_id = '60000000-0000-4000-8000-000000000091'
      and movement_type = 'return'
      and loan_id = (
        select id from public.loans
        where owner_id = '00000000-0000-4000-8000-0000000000e9'
          and custodian_id = '00000000-0000-4000-8000-0000000000f9'
      )
  ),
  1::bigint,
  'a partial return records a linked return Movement'
);

select is(
  public.loan_detail((
    select id from public.loans
    where owner_id = '00000000-0000-4000-8000-0000000000e9'
      and custodian_id = '00000000-0000-4000-8000-0000000000f9'
  )) #>> '{items,0,returnedAt}',
  null::text,
  'the outstanding Card Copy still has no return timestamp'
);

reset role;
select pg_temp.act_as('00000000-0000-4000-8000-0000000000e9');
set local role authenticated;

select is(
  public.return_loan_items(
    (select id from public.loans
     where owner_id = '00000000-0000-4000-8000-0000000000e9'
       and custodian_id = '00000000-0000-4000-8000-0000000000f9'),
    array['60000000-0000-4000-8000-000000000092']::uuid[],
    '50000000-0000-4000-8000-000000000091'
  ) ->> 'state',
  'returned',
  'the Owner can return the last outstanding Card Copy and close the Loan'
);

select ok(
  (
    select returned_at is not null
    from public.loans
    where owner_id = '00000000-0000-4000-8000-0000000000e9'
      and custodian_id = '00000000-0000-4000-8000-0000000000f9'
  ),
  'the closed Loan records when it was returned'
);

select is(
  (
    select custodian_id::text || '|' || location_id::text
    from public.card_copies
    where id = '60000000-0000-4000-8000-000000000092'
  ),
  '00000000-0000-4000-8000-0000000000e9|50000000-0000-4000-8000-000000000091',
  'the Owner can choose the return destination for the last Card Copy'
);

select is(
  (
    select count(*)
    from public.movements
    where copy_id in (
      '60000000-0000-4000-8000-000000000091',
      '60000000-0000-4000-8000-000000000092'
    )
      and movement_type = 'return'
  ),
  2::bigint,
  'returning writes a return Movement for each Card Copy'
);

select is(
  jsonb_array_length(public.loan_detail((
    select id from public.loans
    where owner_id = '00000000-0000-4000-8000-0000000000e9'
      and custodian_id = '00000000-0000-4000-8000-0000000000f9'
  )) -> 'movements'),
  4,
  'Loan detail keeps both loan and return Movements'
);

select is(
  (public.list_loans('{"state":"active"}') ->> 'total')::integer,
  0,
  'a returned Loan leaves the active Loan list'
);

select is(
  (public.list_loans('{"state":"returned"}') ->> 'total')::integer,
  1,
  'the returned filter finds the closed Loan'
);

select is(
  (public.list_loans('{"state":"all"}') ->> 'total')::integer,
  1,
  'the all filter includes returned Loans'
);

select is(
  (public.list_loans('{"state":"all","q":"signet"}') ->> 'total')::integer,
  1,
  'the Loan list text filter matches Card names'
);

select throws_ok(
  $$ select public.return_loan_items(
       (select id from public.loans
        where owner_id = '00000000-0000-4000-8000-0000000000e9'
          and custodian_id = '00000000-0000-4000-8000-0000000000f9'),
       null,
       '50000000-0000-4000-8000-000000000091'
     ) $$,
  'P0001',
  'this Loan has already been returned',
  'a returned Loan cannot be returned again'
);

select is(
  (
    select count(*)
    from jsonb_array_elements(public.list_loanable_copies()) as copy
    where copy ->> 'id' in (
      '60000000-0000-4000-8000-000000000091',
      '60000000-0000-4000-8000-000000000092'
    )
  ),
  2::bigint,
  'returned Card Copies become loanable again'
);

select is(
  (
    select count(*)
    from jsonb_array_elements(public.list_loanable_copies()) as copy
    where copy ->> 'id' = '60000000-0000-4000-8000-000000000093'
  ),
  0::bigint,
  'archived Card Copies are not loanable'
);

select ok(
  public.loan_detail((
    select id from public.loans
    where owner_id = '00000000-0000-4000-8000-0000000000e9'
      and custodian_id = '00000000-0000-4000-8000-0000000000f9'
  )) -> 'items' -> 0 ? 'location',
  'Loan detail shows each Card Copy''s current Location'
);

reset role;

select * from finish();
rollback;
