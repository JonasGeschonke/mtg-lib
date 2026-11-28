-- Catalog sync execution state, run log, and the bulk upsert the sync job calls (ADR 0003,
-- ADR 0014).
--
-- The bulk Scryfall mirror runs outside Edge Functions: a portable Bun script streams the
-- default_cards JSONL gzip and upserts through catalog_upsert_scryfall_rows(). This migration
-- adds the checkpoint that makes an interrupted run resumable, the run log Administrators read,
-- and a single-row status view over both.

create table public.catalog_sync_runs (
  id uuid primary key default gen_random_uuid(),
  initiated_by text not null check (initiated_by in ('manual', 'scheduled')),
  status text not null default 'running'
    check (status in ('running', 'succeeded', 'failed', 'paused')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  source_uri text,
  source_updated_at timestamptz,
  processed_rows integer not null default 0 check (processed_rows >= 0),
  skipped_rows integer not null default 0 check (skipped_rows >= 0),
  cards_written integer not null default 0 check (cards_written >= 0),
  printings_written integer not null default 0 check (printings_written >= 0),
  faces_written integer not null default 0 check (faces_written >= 0),
  error text
);

comment on table public.catalog_sync_runs is
  'One attempt at mirroring the Scryfall bulk catalog, with its progress counters and failure reason.';

create index catalog_sync_runs_started_at_idx on public.catalog_sync_runs (started_at desc);

-- Progress lives on the singleton so an Administrator can read it while a run is in flight.
-- checkpoint counts JSONL lines committed for source_uri; it is reset to 0 once a run succeeds
-- so the next run re-verifies the whole file (upserts are idempotent).
alter table public.catalog_sync_state
  add column run_id uuid references public.catalog_sync_runs (id),
  add column source_uri text,
  add column source_total_lines bigint check (source_total_lines is null or source_total_lines > 0),
  add column checkpoint bigint not null default 0 check (checkpoint >= 0),
  add column heartbeat_at timestamptz;

-- A deliberate stop (--limit smoke run, Ctrl-C) keeps its checkpoint for the next run, so the
-- state row mirrors the paused run status.
alter table public.catalog_sync_state
  drop constraint catalog_sync_state_status_check,
  add constraint catalog_sync_state_status_check
    check (status in ('idle', 'running', 'succeeded', 'failed', 'paused'));

comment on column public.catalog_sync_state.checkpoint is
  'JSONL lines committed for source_uri; a resumed run skips them. Reset to 0 after success.';
comment on column public.catalog_sync_state.heartbeat_at is
  'Last time the sync job reported progress; a run with no recent heartbeat is stalled.';

-- ---------------------------------------------------------------- Bulk upsert
--
-- The sync job sends normalized Scryfall rows as a JSON array. Everything is keyed on the
-- catalog's natural keys (oracle_id, scryfall_id, card + face index), so re-sending the same
-- rows never creates duplicates.

-- Gleemax's mana cost is {1000000}, which does not fit numeric(7, 2). Widen the column instead
-- of dropping the card from the mirror.
alter table public.cards
  alter column mana_value type numeric(12, 2);

-- Postgres has no cast from jsonb to text[]; this normalises a JSON array of strings (and
-- anything that is not one) into a text array the catalog constraints accept.
create or replace function public.jsonb_text_array(value jsonb)
returns text[]
language sql
immutable
as $$
  select case
    when value is null or jsonb_typeof(value) <> 'array' then '{}'::text[]
    else coalesce(
      (select array_agg(item::text) from jsonb_array_elements_text(value) as item),
      '{}'::text[]
    )
  end;
$$;

comment on function public.jsonb_text_array(jsonb) is
  'Converts a JSON string array to text[]; non-arrays and null become an empty array.';

create or replace function public.catalog_upsert_scryfall_rows(rows jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  entry jsonb;
  face jsonb;
  written_card_id uuid;
  cards integer := 0;
  printings integer := 0;
  faces integer := 0;
begin
  if jsonb_typeof(rows) is distinct from 'array' then
    raise exception 'rows must be a JSON array' using errcode = '22023';
  end if;

  for entry in select value from jsonb_array_elements(rows)
  loop
    insert into public.cards (
      oracle_id, name, mana_cost, mana_value, type_line, oracle_text,
      colors, color_identity, keywords, legalities, game_changer, layout,
      power, toughness, power_numeric, toughness_numeric, loyalty, defense
    )
    values (
      (entry ->> 'oracle_id')::uuid,
      entry ->> 'name',
      nullif(entry ->> 'mana_cost', ''),
      (entry ->> 'mana_value')::numeric,
      entry ->> 'type_line',
      entry ->> 'oracle_text',
      public.jsonb_text_array(entry -> 'colors'),
      public.jsonb_text_array(entry -> 'color_identity'),
      public.jsonb_text_array(entry -> 'keywords'),
      coalesce(entry -> 'legalities', '{}'::jsonb),
      coalesce((entry ->> 'game_changer')::boolean, false),
      entry ->> 'layout',
      entry ->> 'power',
      entry ->> 'toughness',
      (entry ->> 'power_numeric')::numeric,
      (entry ->> 'toughness_numeric')::numeric,
      entry ->> 'loyalty',
      entry ->> 'defense'
    )
    on conflict (oracle_id) do update set
      name = excluded.name,
      -- Reversible printings carry the face data instead of top-level text. Keeping the
      -- existing value when the incoming one is null stops file order from erasing a card.
      mana_cost = coalesce(excluded.mana_cost, cards.mana_cost),
      mana_value = coalesce(excluded.mana_value, cards.mana_value),
      type_line = coalesce(excluded.type_line, cards.type_line),
      oracle_text = coalesce(excluded.oracle_text, cards.oracle_text),
      colors = excluded.colors,
      color_identity = excluded.color_identity,
      keywords = excluded.keywords,
      legalities = excluded.legalities,
      game_changer = excluded.game_changer,
      layout = excluded.layout,
      power = coalesce(excluded.power, cards.power),
      toughness = coalesce(excluded.toughness, cards.toughness),
      power_numeric = coalesce(excluded.power_numeric, cards.power_numeric),
      toughness_numeric = coalesce(excluded.toughness_numeric, cards.toughness_numeric),
      loyalty = coalesce(excluded.loyalty, cards.loyalty),
      defense = coalesce(excluded.defense, cards.defense)
    returning id into written_card_id;

    cards := cards + 1;

    for face in select value from jsonb_array_elements(coalesce(entry -> 'card_faces', '[]'::jsonb))
    loop
      insert into public.card_faces (
        card_id, face_index, name, mana_cost, type_line, oracle_text,
        colors, color_identity, power, toughness, power_numeric, toughness_numeric,
        loyalty, defense, image_uris
      )
      values (
        written_card_id,
        (face ->> 'face_index')::smallint,
        face ->> 'name',
        nullif(face ->> 'mana_cost', ''),
        face ->> 'type_line',
        face ->> 'oracle_text',
        public.jsonb_text_array(face -> 'colors'),
        public.jsonb_text_array(face -> 'color_identity'),
        face ->> 'power',
        face ->> 'toughness',
        (face ->> 'power_numeric')::numeric,
        (face ->> 'toughness_numeric')::numeric,
        face ->> 'loyalty',
        face ->> 'defense',
        face -> 'image_uris'
      )
      on conflict (card_id, face_index) do update set
        name = excluded.name,
        mana_cost = excluded.mana_cost,
        type_line = excluded.type_line,
        oracle_text = excluded.oracle_text,
        colors = excluded.colors,
        color_identity = excluded.color_identity,
        power = excluded.power,
        toughness = excluded.toughness,
        power_numeric = excluded.power_numeric,
        toughness_numeric = excluded.toughness_numeric,
        loyalty = excluded.loyalty,
        defense = excluded.defense,
        image_uris = excluded.image_uris;

      faces := faces + 1;
    end loop;

    insert into public.printings (
      scryfall_id, card_id, set_code, set_name, collector_number, language,
      rarity, finishes, released_at, digital, image_uris
    )
    values (
      (entry ->> 'scryfall_id')::uuid,
      written_card_id,
      entry ->> 'set_code',
      entry ->> 'set_name',
      entry ->> 'collector_number',
      coalesce(entry ->> 'language', 'en'),
      entry ->> 'rarity',
      coalesce(
        nullif(
          public.jsonb_text_array(entry -> 'finishes')::public.card_finish[],
          '{}'::public.card_finish[]
        ),
        array['nonfoil']::public.card_finish[]
      ),
      (entry ->> 'released_at')::date,
      coalesce((entry ->> 'digital')::boolean, false),
      entry -> 'image_uris'
    )
    on conflict (scryfall_id) do update set
      card_id = excluded.card_id,
      set_code = excluded.set_code,
      set_name = excluded.set_name,
      collector_number = excluded.collector_number,
      language = excluded.language,
      rarity = excluded.rarity,
      finishes = excluded.finishes,
      released_at = excluded.released_at,
      digital = excluded.digital,
      image_uris = excluded.image_uris;

    printings := printings + 1;
  end loop;

  return jsonb_build_object('cards', cards, 'printings', printings, 'faces', faces);
end;
$$;

comment on function public.catalog_upsert_scryfall_rows(jsonb) is
  'Idempotent bulk upsert of normalized Scryfall rows; keyed on oracle_id, scryfall_id, and face index. Reserved for the sync job and the fetch function (service role).';

-- ---------------------------------------------------------------- Status view

create view public.catalog_sync_status
with (security_invoker = on) as
select
  s.status,
  s.last_success_at,
  s.source_updated_at,
  s.source_uri,
  s.source_total_lines,
  s.checkpoint,
  s.heartbeat_at,
  s.error,
  r.id as run_id,
  r.initiated_by as run_initiated_by,
  r.status as run_status,
  r.started_at as run_started_at,
  r.finished_at as run_finished_at,
  r.processed_rows as run_processed_rows,
  r.skipped_rows as run_skipped_rows,
  r.cards_written as run_cards_written,
  r.printings_written as run_printings_written,
  r.faces_written as run_faces_written,
  r.error as run_error
from public.catalog_sync_state s
left join public.catalog_sync_runs r on r.id = s.run_id;

comment on view public.catalog_sync_status is
  'Single-row catalog sync status with the current or last run, for the Administrator.';

-- ---------------------------------------------------------------- RLS and grants

alter table public.catalog_sync_runs enable row level security;

create policy "authenticated Users can read catalog sync runs"
on public.catalog_sync_runs for select
to authenticated
using (true);

-- Supabase grants table privileges by default; new catalog sync objects stay service-role only
-- apart from the read surface the Administrator needs.
revoke all on public.catalog_sync_runs, public.catalog_sync_state, public.catalog_sync_status
  from anon, authenticated;

grant select on public.catalog_sync_runs to authenticated;
grant select on public.catalog_sync_state to authenticated;
grant select on public.catalog_sync_status to authenticated;

grant select, insert, update, delete on public.catalog_sync_runs to service_role;
grant select, insert, update, delete on public.catalog_sync_state to service_role;

revoke all on function public.catalog_upsert_scryfall_rows(jsonb) from public, anon, authenticated;
grant execute on function public.catalog_upsert_scryfall_rows(jsonb) to service_role;

-- The text-array helper is an implementation detail of the upsert; keep it off the Data API.
revoke all on function public.jsonb_text_array(jsonb) from public, anon, authenticated;
grant execute on function public.jsonb_text_array(jsonb) to service_role;
