begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

-- Fixtures ---------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-0000000000f1', 'alice-import@example.test', '{"display_name":"Alice"}'),
  ('00000000-0000-4000-8000-0000000000f2', 'bob-import@example.test', '{"display_name":"Bob"}');

insert into public.cards (id, oracle_id, name, mana_cost, mana_value, type_line, oracle_text, colors, color_identity)
values
  (
    '11000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    'Sol Ring', '{1}', 1, 'Artifact', '{T}: Add {C}{C}.', '{}', '{}'
  ),
  (
    '11000000-0000-4000-8000-000000000002',
    '21000000-0000-4000-8000-000000000002',
    'Arcane Signet', '{2}', 2, 'Artifact', '{T}: Add one mana of any color.', '{}', '{}'
  ),
  (
    '11000000-0000-4000-8000-000000000003',
    '21000000-0000-4000-8000-000000000003',
    'Delver of Secrets // Insectile Aberration', '{U}', 1, 'Creature', 'Transform.', '{U}', '{U}'
  );

insert into public.card_faces (card_id, face_index, name, type_line)
values
  ('11000000-0000-4000-8000-000000000003', 0, 'Delver of Secrets', 'Creature'),
  ('11000000-0000-4000-8000-000000000003', 1, 'Insectile Aberration', 'Creature');

insert into public.printings (
  id, scryfall_id, card_id, set_code, set_name, collector_number, language, rarity, finishes, released_at
)
values
  (
    '31000000-0000-4000-8000-000000000001',
    '41000000-0000-4000-8000-000000000001',
    '11000000-0000-4000-8000-000000000001',
    'cmr', 'Commander Legends', '1', 'en', 'uncommon',
    array['nonfoil', 'foil']::public.card_finish[], '2020-11-20'
  ),
  (
    '31000000-0000-4000-8000-000000000002',
    '41000000-0000-4000-8000-000000000002',
    '11000000-0000-4000-8000-000000000001',
    'cmr', 'Commander Legends', '1', 'ja', 'uncommon',
    array['nonfoil']::public.card_finish[], '2020-11-20'
  ),
  (
    '31000000-0000-4000-8000-000000000003',
    '41000000-0000-4000-8000-000000000003',
    '11000000-0000-4000-8000-000000000001',
    'lea', 'Limited Edition Alpha', '270', 'en', 'rare',
    array['nonfoil']::public.card_finish[], '1993-08-05'
  ),
  (
    '31000000-0000-4000-8000-000000000004',
    '41000000-0000-4000-8000-000000000004',
    '11000000-0000-4000-8000-000000000002',
    'moc', 'March of the Machine Commander', '123', 'en', 'common',
    array['nonfoil', 'foil']::public.card_finish[], '2023-04-21'
  ),
  (
    '31000000-0000-4000-8000-000000000005',
    '41000000-0000-4000-8000-000000000005',
    '11000000-0000-4000-8000-000000000003',
    'isd', 'Innistrad', '51', 'en', 'rare',
    array['nonfoil']::public.card_finish[], '2011-09-30'
  );

insert into public.locations (id, name, location_type)
values
  ('51000000-0000-4000-8000-000000000001', 'Import root', 'box'),
  ('51000000-0000-4000-8000-000000000002', 'Fallback box', 'box'),
  ('51000000-0000-4000-8000-000000000003', 'A Deck', 'deck');

insert into public.decks (id, creator_id)
values ('51000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-0000000000f1');

create temp table import_ctx (
  key text primary key,
  value uuid,
  result jsonb
);

grant all on table import_ctx to authenticated;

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
select pg_temp.act_as('00000000-0000-4000-8000-0000000000f1');
set local role authenticated;

-- Resolution order -------------------------------------------------------

select is(
  public.resolve_import_query('{"scryfallId":"41000000-0000-4000-8000-000000000001"}'::jsonb)
    ->> 'method',
  'scryfall_id',
  'a Scryfall id resolves by exact Printing'
);

select is(
  public.resolve_import_query('{"scryfallId":"41000000-0000-4000-8000-000000000001"}'::jsonb)
    ->> 'printingId',
  '31000000-0000-4000-8000-000000000001',
  'the Scryfall id match returns that Printing'
);

select is(
  public.resolve_import_query('{"name":"Sol Ring","setCode":"CMR","collectorNumber":"1"}'::jsonb)
    ->> 'printingId',
  '31000000-0000-4000-8000-000000000001',
  'set + collector number prefers English when no language is given'
);

select is(
  public.resolve_import_query(
    '{"name":"Sol Ring","setCode":"cmr","collectorNumber":"1","language":"ja"}'::jsonb
  ) ->> 'printingId',
  '31000000-0000-4000-8000-000000000002',
  'set + collector number honours the requested language'
);

select is(
  public.resolve_import_query('{"name":"Sol Ring","setCode":"lea"}'::jsonb) ->> 'method',
  'name_set',
  'name + set resolves when the collector number is absent'
);

select is(
  public.resolve_import_query('{"name":"Sol Ring","setCode":"lea"}'::jsonb) ->> 'printingId',
  '31000000-0000-4000-8000-000000000003',
  'name + set picks the Printing in that set'
);

select is(
  public.resolve_import_query('{"name":"Sol Ring"}'::jsonb) ->> 'method',
  'name',
  'name only falls back after set matching'
);

select is(
  public.resolve_import_query('{"name":"Sol Ring"}'::jsonb) ->> 'printingId',
  '31000000-0000-4000-8000-000000000001',
  'name only picks the newest English Printing'
);

select is(
  public.resolve_import_query('{"name":"Insectile Aberration"}'::jsonb) ->> 'cardId',
  '11000000-0000-4000-8000-000000000003',
  'a face name resolves its multi-face Card'
);

select is(
  public.resolve_import_query('{"name":"Definitely Not A Card"}'::jsonb) ->> 'status',
  'unresolved',
  'an unknown Card name stays unresolved'
);

select ok(
  public.resolve_import_query('{"name":"Definitely Not A Card"}'::jsonb) ->> 'reason' is not null,
  'an unresolved row carries a reason for the report'
);

select is(
  public.resolve_import_query('{}'::jsonb) ->> 'status',
  'unresolved',
  'an empty lookup is unresolved'
);

-- Staging is idempotent --------------------------------------------------

insert into import_ctx (key, value, result)
select 'batchA', (result -> 'batch' ->> 'id')::uuid, result
from (
  select public.stage_import_batch(
    'manabox',
    'collection.csv',
    'fingerprint-a',
    $json$[
      {"rowNumber":1,"raw":{"line":"1"},"query":{"name":"Sol Ring","setCode":"cmr","collectorNumber":"1","language":"en","finish":"nonfoil","condition":"NM","proxy":false,"binderPath":["Trade","Binder A"],"binderType":"binder","purchasePrice":1.5,"purchaseCurrency":"EUR"}},
      {"rowNumber":2,"raw":{"line":"2"},"query":{"name":"Arcane Signet","setCode":"moc","collectorNumber":"123","language":"en","finish":"foil","condition":"LP","proxy":false}},
      {"rowNumber":3,"raw":{"line":"3"},"query":{"name":"Definitely Not A Card"}}
    ]$json$::jsonb
  ) as result
) as staged;

select is(
  (select (result ->> 'inserted')::integer from import_ctx where key = 'batchA'),
  3,
  'staging inserts every new row'
);

select is(
  (select (result -> 'batch' ->> 'rowCount')::integer from import_ctx where key = 'batchA'),
  3,
  'the staged batch records its row count'
);

select is(
  (
    public.stage_import_batch(
      'manabox',
      'collection.csv',
      'fingerprint-a',
      $json$[
        {"rowNumber":1,"raw":{"line":"1"},"query":{"name":"Sol Ring","setCode":"cmr","collectorNumber":"1","language":"en","finish":"nonfoil","condition":"NM","proxy":false,"binderPath":["Trade","Binder A"],"binderType":"binder","purchasePrice":1.5,"purchaseCurrency":"EUR"}},
        {"rowNumber":2,"raw":{"line":"2"},"query":{"name":"Arcane Signet","setCode":"moc","collectorNumber":"123","language":"en","finish":"foil","condition":"LP","proxy":false}},
        {"rowNumber":3,"raw":{"line":"3"},"query":{"name":"Definitely Not A Card"}}
      ]$json$::jsonb
    ) ->> 'inserted'
  )::integer,
  0,
  're-staging the same file inserts no duplicate rows'
);

select is(
  (
    public.stage_import_batch(
      'manabox',
      'collection.csv',
      'fingerprint-a',
      $json$[
        {"rowNumber":1,"raw":{"line":"1"},"query":{"name":"Sol Ring","setCode":"cmr","collectorNumber":"1","language":"en","finish":"nonfoil","condition":"NM","proxy":false,"binderPath":["Trade","Binder A"],"binderType":"binder","purchasePrice":1.5,"purchaseCurrency":"EUR"}},
        {"rowNumber":2,"raw":{"line":"2"},"query":{"name":"Arcane Signet","setCode":"moc","collectorNumber":"123","language":"en","finish":"foil","condition":"LP","proxy":false}},
        {"rowNumber":3,"raw":{"line":"3"},"query":{"name":"Definitely Not A Card"}}
      ]$json$::jsonb
    ) -> 'batch' ->> 'id'
  )::uuid,
  (select value from import_ctx where key = 'batchA'),
  're-staging the same file resumes the same Import Batch'
);

select is(
  (
    public.stage_import_batch(
      'manabox',
      'collection.csv',
      'fingerprint-a',
      $json$[
        {"rowNumber":4,"raw":{},"query":{"name":"Sol Ring","proxy":true}}
      ]$json$::jsonb
    ) ->> 'inserted'
  )::integer,
  1,
  'a resumed batch can stage a newly added row'
);

select is(
  (
    select count(*)::integer from public.import_rows
    where batch_id = (select value from import_ctx where key = 'batchA')
  ),
  4,
  'the resumed batch keeps one row per source row number'
);

-- Resolution of a staged batch ------------------------------------------

insert into import_ctx (key, result)
select 'reviewA', public.resolve_import_batch((select value from import_ctx where key = 'batchA'));

select is(
  (select (result -> 'counts' ->> 'resolved')::integer from import_ctx where key = 'reviewA'),
  3,
  'the review resolves every row it can'
);

select is(
  (select (result -> 'counts' ->> 'unresolved')::integer from import_ctx where key = 'reviewA'),
  1,
  'the review reports unresolved rows'
);

select is(
  (
    select row -> 'resolution' ->> 'method'
    from jsonb_array_elements(
      (select result -> 'rows' from import_ctx where key = 'reviewA')
    ) as row
    where (row ->> 'rowNumber')::integer = 1
  ),
  'set_collector',
  'the review records how each row was resolved'
);

select is(
  (
    select r ->> 'status'
    from jsonb_array_elements(
      (select result -> 'rows' from import_ctx where key = 'reviewA')
    ) as r
    where (r ->> 'rowNumber')::integer = 3
  ),
  'unresolved',
  'the unresolved row is marked in the review'
);

-- Apply: copies, binders, and purchase data -----------------------------

insert into import_ctx (key, result)
select 'applyA', public.apply_import_batch(
  (select value from import_ctx where key = 'batchA'),
  '{"fallbackLocationId":"51000000-0000-4000-8000-000000000002","parentLocationId":"51000000-0000-4000-8000-000000000001","recreateBinders":true,"skipExistingMatches":true}'::jsonb
);

select is(
  (select (result ->> 'importedThisRun')::integer from import_ctx where key = 'applyA'),
  3,
  'applying creates one Card Copy per resolved row'
);

select is(
  (select (result ->> 'unresolved')::integer from import_ctx where key = 'applyA'),
  1,
  'applying reports unresolved rows'
);

select is(
  (
    select count(*)::integer
    from public.import_rows
    where batch_id = (select value from import_ctx where key = 'batchA') and status = 'imported'
  ),
  3,
  'every resolved row links to an imported Card Copy'
);

select is(
  (select (result ->> 'locationsCreated')::integer from import_ctx where key = 'applyA'),
  2,
  'the binder folder chain is recreated under the chosen parent'
);

select is(
  (select location_type::text from public.locations where name = 'Trade'),
  'other',
  'a folder segment becomes an unclassified intermediate Location'
);

select is(
  (select location_type::text from public.locations where name = 'Binder A'),
  'binder',
  'the final binder segment keeps the binder Location Type'
);

select is(
  (
    select parent_id
    from public.locations
    where name = 'Binder A'
  ),
  (select id from public.locations where name = 'Trade'),
  'the binder sits inside its folder'
);

select is(
  (
    select parent_id
    from public.locations
    where name = 'Trade'
  ),
  '51000000-0000-4000-8000-000000000001',
  'the folder chain starts under the chosen binder parent'
);

select is(
  (
    select count(*)::integer
    from public.card_copies
    where location_id = (select id from public.locations where name = 'Binder A')
  ),
  1,
  'rows with a binder location go into the recreated binder'
);

select is(
  (
    select count(*)::integer
    from public.card_copies
    where location_id = '51000000-0000-4000-8000-000000000002'
  ),
  2,
  'rows without a binder use the fallback Location'
);

select is(
  (
    select count(*)::integer
    from public.card_copies
    where is_proxy and finish is null and condition is null
  ),
  1,
  'a Proxy stores neither Finish nor Condition'
);

select is(
  (
    select purchase_price::text || ' ' || purchase_currency
    from public.card_copies
    where purchase_price is not null
  ),
  '1.50 EUR',
  'the raw purchase price and currency are stored together'
);

select is(
  (
    select (b.result ->> 'importedThisRun')::integer
    from import_ctx b
    where b.key = 'applyA'
  ),
  (select count(*)::integer from public.card_copies where owner_id = auth.uid()),
  'the summary count matches the Card Copies created for the User'
);

select is(
  (
    select status::text from public.import_batches
    where id = (select value from import_ctx where key = 'batchA')
  ),
  'applied',
  'applying marks the Import Batch applied'
);

select is(
  (
    select imported_count from public.import_batches
    where id = (select value from import_ctx where key = 'batchA')
  ),
  3,
  'the batch stores its imported count'
);

-- A retry never duplicates copies ---------------------------------------

insert into import_ctx (key, result)
select 'applyA2', public.apply_import_batch(
  (select value from import_ctx where key = 'batchA'),
  '{"fallbackLocationId":"51000000-0000-4000-8000-000000000002","recreateBinders":true}'::jsonb
);

select is(
  (select (result ->> 'importedThisRun')::integer from import_ctx where key = 'applyA2'),
  0,
  're-applying a batch creates no new Card Copies'
);

select is(
  (select (result ->> 'alreadyImported')::integer from import_ctx where key = 'applyA2'),
  3,
  're-applying reports the rows already imported'
);

select is(
  (select count(*)::integer from public.card_copies where owner_id = auth.uid()),
  3,
  'the Collection still holds exactly the imported copies'
);

select is(
  (
    public.stage_import_batch(
      'manabox',
      'collection.csv',
      'fingerprint-a',
      '[]'::jsonb
    ) ->> 'alreadyApplied'
  )::boolean,
  true,
  're-uploading an applied file returns its existing batch'
);

select is(
  (
    select count(*)::integer from public.import_rows
    where batch_id = (select value from import_ctx where key = 'batchA')
  ),
  4,
  're-uploading an applied file adds no rows'
);

-- Remap an unresolved row and retry -------------------------------------

select is(
  (
    public.remap_import_row(
      (select value from import_ctx where key = 'batchA'),
      3,
      '{"name":"Delver of Secrets // Insectile Aberration","setCode":"isd","collectorNumber":"51"}'::jsonb
    ) ->> 'status'
  ),
  'pending',
  'remapping an unresolved row makes it ready to import'
);

select is(
  (
    public.remap_import_row(
      (select value from import_ctx where key = 'batchA'),
      3,
      '{"name":"Delver of Secrets // Insectile Aberration","setCode":"isd","collectorNumber":"51"}'::jsonb
    ) -> 'resolution' ->> 'cardName'
  ),
  'Delver of Secrets // Insectile Aberration',
  'the remapped row stores its new resolution'
);

insert into import_ctx (key, result)
select 'applyA3', public.apply_import_batch(
  (select value from import_ctx where key = 'batchA'),
  '{"fallbackLocationId":"51000000-0000-4000-8000-000000000002","recreateBinders":true}'::jsonb
);

select is(
  (select (result ->> 'importedThisRun')::integer from import_ctx where key = 'applyA3'),
  1,
  'a retry imports only the newly resolved row'
);

select is(
  (select count(*)::integer from public.card_copies where owner_id = auth.uid()),
  4,
  'the retry adds one Card Copy and leaves the others alone'
);

-- Correcting a header mapping updates rows before import -----------------

insert into import_ctx (key, value, result)
select 'batchC', (result -> 'batch' ->> 'id')::uuid, result
from (
  select public.stage_import_batch(
    'csv',
    'mapping.csv',
    'fingerprint-c',
    '[{"rowNumber":1,"raw":{"Card":"Definitely Not A Card"},"query":{"name":"Definitely Not A Card"}}]'::jsonb
  ) as result
) as staged;

select public.stage_import_batch(
  'csv',
  'mapping.csv',
  'fingerprint-c',
  '[{"rowNumber":1,"raw":{"Card":"Delver of Secrets // Insectile Aberration"},"query":{"name":"Delver of Secrets // Insectile Aberration","setCode":"isd","collectorNumber":"51"}}]'::jsonb
);

select is(
  (
    select query ->> 'name' from public.import_rows
    where batch_id = (select value from import_ctx where key = 'batchC')
      and row_number = 1
  ),
  'Delver of Secrets // Insectile Aberration',
  're-staging a corrected header mapping updates a not-yet-imported row'
);

select is(
  (
    select status::text from public.import_rows
    where batch_id = (select value from import_ctx where key = 'batchC')
      and row_number = 1
  ),
  'pending',
  'the corrected row is queued for resolution again'
);

select public.resolve_import_batch((select value from import_ctx where key = 'batchC'));

select is(
  (
    select resolution ->> 'cardId' from public.import_rows
    where batch_id = (select value from import_ctx where key = 'batchC')
      and row_number = 1
  ),
  '11000000-0000-4000-8000-000000000003',
  'the corrected row resolves against the new query'
);

-- A 1,000-row import finishes with a summary -----------------------------

insert into import_ctx (key, value, result)
select 'batch1000', (result -> 'batch' ->> 'id')::uuid, result
from (
  select public.stage_import_batch(
    'csv',
    'big.csv',
    'fingerprint-1000',
    (
      select jsonb_agg(
        jsonb_build_object(
          'rowNumber', n,
          'raw', jsonb_build_object('line', n::text),
          'query', jsonb_build_object('name', 'Sol Ring', 'setCode', 'cmr', 'collectorNumber', '1')
        )
      )
      from generate_series(1, 1000) as n
    )
  ) as result
) as staged;

select is(
  (select (result -> 'batch' ->> 'rowCount')::integer from import_ctx where key = 'batch1000'),
  1000,
  'a 1,000-row file stages every row'
);

insert into import_ctx (key, result)
select 'review1000', public.resolve_import_batch((select value from import_ctx where key = 'batch1000'));

select is(
  (select (result -> 'counts' ->> 'resolved')::integer from import_ctx where key = 'review1000'),
  1000,
  'a 1,000-row file resolves every row'
);

insert into import_ctx (key, result)
select 'apply1000', public.apply_import_batch(
  (select value from import_ctx where key = 'batch1000'),
  '{"fallbackLocationId":"51000000-0000-4000-8000-000000000002","skipExistingMatches":false}'::jsonb
);

select is(
  (select (result ->> 'importedThisRun')::integer from import_ctx where key = 'apply1000'),
  1000,
  'a 1,000-row import creates 1,000 Card Copies'
);

select is(
  (
    select count(*)::integer
    from public.import_rows
    where batch_id = (select value from import_ctx where key = 'batch1000')
      and status = 'imported'
  ),
  1000,
  'every row of the 1,000-row import is marked imported'
);

select is(
  (select (result ->> 'unresolved')::integer from import_ctx where key = 'apply1000'),
  0,
  'the 1,000-row import reports no unresolved rows'
);

select is(
  (select (result ->> 'errors')::integer from import_ctx where key = 'apply1000'),
  0,
  'the 1,000-row import reports no errors'
);

-- Guard rails ------------------------------------------------------------

select throws_ok(
  $$
    select public.apply_import_batch(
      (select value from import_ctx where key = 'batchA'),
      '{"fallbackLocationId":"51000000-0000-4000-8000-000000000003"}'::jsonb
    )
  $$,
  '22023',
  'a Deck cannot contain child Locations; choose another binder parent',
  'a Deck is rejected as a binder parent'
);

select throws_ok(
  $$
    select public.apply_import_batch(
      (select value from import_ctx where key = 'batchA'),
      '{}'::jsonb
    )
  $$,
  '22023',
  'a fallback Location is required',
  'applying without a fallback Location is rejected'
);

select ok(
  has_function_privilege('authenticated', 'public.apply_import_batch(uuid, jsonb)', 'execute'),
  'authenticated Users may apply an Import Batch'
);

select ok(
  not has_function_privilege('anon', 'public.apply_import_batch(uuid, jsonb)', 'execute'),
  'anonymous callers may not apply an Import Batch'
);

select * from finish();
rollback;
