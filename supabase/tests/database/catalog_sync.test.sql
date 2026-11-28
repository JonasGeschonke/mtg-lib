begin;

create extension if not exists pgtap with schema extensions;

select plan(27);

-- Helpers ----------------------------------------------------------------

-- Postgres has no jsonb -> text[] cast, so the sync path goes through this helper.
select is(
  public.jsonb_text_array('["W", "U"]'::jsonb),
  array['W', 'U']::text[],
  'jsonb_text_array converts a JSON string array'
);

select is(
  public.jsonb_text_array('null'::jsonb),
  '{}'::text[],
  'jsonb_text_array turns null into an empty array'
);

select is(
  public.jsonb_text_array('{"not": "an array"}'::jsonb),
  '{}'::text[],
  'jsonb_text_array turns a non-array into an empty array'
);

-- A normalised row shaped like the sync job's payload, including a two-face Card.
create function pg_temp.scryfall_row(card_name text default 'Test Card')
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'scryfall_id', '30000000-0000-4000-8000-000000000001',
    'oracle_id', '40000000-0000-4000-8000-000000000001',
    'name', card_name,
    'mana_cost', '{1}{U}',
    'mana_value', 2,
    'type_line', 'Creature — Human Wizard',
    'oracle_text', 'Flying',
    'colors', jsonb_build_array('U'),
    'color_identity', jsonb_build_array('U'),
    'keywords', jsonb_build_array('Flying'),
    'legalities', '{"modern": "legal"}'::jsonb,
    'game_changer', false,
    'layout', 'transform',
    'power', '1',
    'toughness', '1',
    'power_numeric', 1,
    'toughness_numeric', 1,
    'loyalty', null,
    'defense', null,
    'set_code', 'tst',
    'set_name', 'Test Set',
    'collector_number', '42',
    'language', 'en',
    'rarity', 'common',
    'finishes', jsonb_build_array('nonfoil', 'foil'),
    'released_at', '2024-01-01',
    'digital', false,
    'image_uris', '{"normal": "https://cards.scryfall.io/normal/front/x.jpg"}'::jsonb,
    'card_faces', jsonb_build_array(
      jsonb_build_object(
        'face_index', 0, 'name', 'Front Face',
        'colors', jsonb_build_array('U'), 'color_identity', jsonb_build_array('U'),
        'power', '1', 'toughness', '1', 'power_numeric', 1, 'toughness_numeric', 1
      ),
      jsonb_build_object(
        'face_index', 1, 'name', 'Back Face',
        'colors', jsonb_build_array('U'), 'color_identity', jsonb_build_array('U'),
        'power', '3', 'toughness', '2', 'power_numeric', 3, 'toughness_numeric', 2
      )
    )
  );
$$;

-- Idempotent bulk upsert -------------------------------------------------

select is(
  public.catalog_upsert_scryfall_rows(jsonb_build_array(pg_temp.scryfall_row())) ->> 'cards',
  '1',
  'the upsert reports the number of Cards written'
);

select is((select count(*) from public.cards), 1::bigint, 'the Card was inserted');
select is((select count(*) from public.card_faces), 2::bigint, 'both faces were inserted');
select is((select count(*) from public.printings), 1::bigint, 'the Printing was inserted');

-- Re-sending the same row (as the next daily run does) must not duplicate anything.
select is(
  public.catalog_upsert_scryfall_rows(jsonb_build_array(pg_temp.scryfall_row('Renamed Card')))
    ->> 'cards',
  '1',
  'a second upsert still reports one Card written'
);

select is((select count(*) from public.cards), 1::bigint, 'a second upsert does not duplicate the Card');
select is((select name from public.cards), 'Renamed Card', 'a second upsert updates the Card');
select is((select count(*) from public.card_faces), 2::bigint, 'a second upsert does not duplicate faces');
select is((select count(*) from public.printings), 1::bigint, 'a second upsert does not duplicate the Printing');

select is(
  (select finishes from public.printings),
  array['nonfoil', 'foil']::public.card_finish[],
  'finishes are stored as the card_finish enum array'
);
select is(
  (select power_numeric from public.card_faces where face_index = 1),
  3.00::numeric,
  'face power is stored numerically as well as text'
);
select is(
  (select collector_number from public.printings),
  '42',
  'the collector number is stored as text'
);
select is((select language from public.printings), 'en', 'the Printing language is stored');

-- Privileges and RLS -----------------------------------------------------

select ok(
  has_function_privilege('service_role', 'public.catalog_upsert_scryfall_rows(jsonb)', 'execute'),
  'the service role may run the bulk upsert'
);
select ok(
  not has_function_privilege('authenticated', 'public.catalog_upsert_scryfall_rows(jsonb)', 'execute'),
  'authenticated Users may not run the bulk upsert'
);
select ok(
  not has_function_privilege('anon', 'public.catalog_upsert_scryfall_rows(jsonb)', 'execute'),
  'anonymous callers may not run the bulk upsert'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.catalog_sync_runs'::regclass),
  'RLS is enabled on catalog_sync_runs'
);
select ok(
  not has_table_privilege('authenticated', 'public.catalog_sync_runs', 'insert'),
  'authenticated Users cannot write the run log'
);
select ok(
  has_table_privilege('service_role', 'public.catalog_sync_runs', 'insert'),
  'the service role can write the run log'
);
select ok(
  has_table_privilege('authenticated', 'public.catalog_sync_status', 'select'),
  'authenticated Users can read the sync status view'
);
select ok(
  not has_table_privilege('anon', 'public.catalog_sync_status', 'select'),
  'anonymous callers cannot read the sync status view'
);

-- Status view ------------------------------------------------------------

insert into public.catalog_sync_runs (id, initiated_by, status, source_uri, processed_rows)
values (
  '50000000-0000-4000-8000-000000000001',
  'manual',
  'succeeded',
  'https://example.test/default-cards.jsonl.gz',
  12
);

update public.catalog_sync_state
set
  status = 'succeeded',
  run_id = '50000000-0000-4000-8000-000000000001',
  source_uri = 'https://example.test/default-cards.jsonl.gz',
  source_total_lines = 12,
  checkpoint = 0,
  last_success_at = now()
where id;

select is(
  (select count(*) from public.catalog_sync_status),
  1::bigint,
  'the status view has a single row'
);
select is(
  (select run_status from public.catalog_sync_status),
  'succeeded',
  'the status view joins the current run'
);
select is(
  (select run_processed_rows from public.catalog_sync_status),
  12,
  'the status view exposes run progress'
);

select * from finish();
rollback;
