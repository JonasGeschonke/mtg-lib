-- Collection import pipeline: resolve staged rows, then materialise Card Copies (ADR 0010).
--
-- Parsing happens in the browser because ManaBox, generic CSV, and plaintext files are user
-- input, not catalog data. This migration owns the part that must be atomic and idempotent:
-- staging rows against a file fingerprint, resolving them against the catalog, recreating the
-- ManaBox binder/folder structure as Locations, and creating one Card Copy per row.
--
-- Imports only ever INSERT Card Copies. A retry skips rows already imported, and re-uploading
-- the same file resumes the same Import Batch instead of creating a second one.

-- ---------------------------------------------------------------- Batch provenance

alter table public.import_batches
  add column destination jsonb not null default '{}'::jsonb,
  add column summary jsonb;

comment on column public.import_batches.destination is
  'Where an applied batch put its Card Copies: the fallback Location and the binder parent.';

comment on column public.import_batches.summary is
  'The last apply summary: created copies, skipped rows, unresolved rows, and errors.';

alter table public.import_rows
  add column query jsonb not null default '{}'::jsonb;

comment on column public.import_rows.query is
  'The normalised lookup fields for a row: Scryfall id, name, set, collector number, finish, condition, language, proxy, binder path, and purchase data.';

create or replace function public.import_batch_json(p_batch public.import_batches)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'id', p_batch.id,
    'source', p_batch.source,
    'fileName', p_batch.file_name,
    'fileFingerprint', p_batch.file_fingerprint,
    'status', p_batch.status,
    'rowCount', p_batch.row_count,
    'importedCount', p_batch.imported_count,
    'skippedCount', p_batch.skipped_count,
    'destination', p_batch.destination,
    'summary', p_batch.summary,
    'createdAt', p_batch.created_at,
    'appliedAt', p_batch.applied_at
  );
$$;

comment on function public.import_batch_json(public.import_batches) is
  'The camelCase Import Batch shape the browser consumes.';

revoke all on function public.import_batch_json(public.import_batches) from public, anon;
grant execute on function public.import_batch_json(public.import_batches) to authenticated;

-- ---------------------------------------------------------------- Resolution

-- Resolves one row in the documented order: Scryfall id, then set + collector number, then
-- name + set, then name only. The result always carries the requested values so the review
-- screen can show what the importer understood even when nothing matched.
create or replace function public.resolve_import_query(p_query jsonb)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_scryfall text := nullif(btrim(coalesce(p_query ->> 'scryfallId', '')), '');
  v_name text := nullif(btrim(coalesce(p_query ->> 'name', '')), '');
  v_set_code text := lower(nullif(btrim(coalesce(p_query ->> 'setCode', '')), ''));
  v_collector text := nullif(btrim(coalesce(p_query ->> 'collectorNumber', '')), '');
  v_language text := lower(nullif(btrim(coalesce(p_query ->> 'language', '')), ''));

  v_card_id uuid;
  v_card_name text;
  v_printing_id uuid;
  v_set_code_found text;
  v_set_name text;
  v_collector_found text;
  v_printing_language text;
  v_finishes public.card_finish[];
  v_method text;
begin
  if p_query is null or jsonb_typeof(p_query) <> 'object' then
    raise exception 'query must be a JSON object' using errcode = '22023';
  end if;

  -- 1. Scryfall id identifies one Printing exactly.
  if v_scryfall ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select p.id, p.card_id, p.set_code, p.set_name, p.collector_number, p.language, p.finishes
    into v_printing_id, v_card_id, v_set_code_found, v_set_name, v_collector_found,
      v_printing_language, v_finishes
    from public.printings p
    where p.scryfall_id = v_scryfall::uuid;

    if v_printing_id is not null then
      v_method := 'scryfall_id';
    end if;
  end if;

  -- 2. Set + collector number, preferring the requested language and then English.
  if v_printing_id is null and v_set_code is not null and v_collector is not null then
    select p.id, p.card_id, p.set_code, p.set_name, p.collector_number, p.language, p.finishes
    into v_printing_id, v_card_id, v_set_code_found, v_set_name, v_collector_found,
      v_printing_language, v_finishes
    from public.printings p
    where p.set_code = v_set_code
      and lower(p.collector_number) = lower(v_collector)
    order by
      (p.language = coalesce(v_language, 'en')) desc,
      (p.language = 'en') desc,
      p.id
    limit 1;

    if v_printing_id is not null then
      v_method := 'set_collector';
    end if;
  end if;

  -- 3. Name + set, choosing the newest Printing in that set.
  if v_printing_id is null and v_name is not null and v_set_code is not null then
    select p.id, p.card_id, p.set_code, p.set_name, p.collector_number, p.language, p.finishes
    into v_printing_id, v_card_id, v_set_code_found, v_set_name, v_collector_found,
      v_printing_language, v_finishes
    from public.cards c
    join public.printings p on p.card_id = c.id
    where lower(c.name) = lower(v_name)
      and p.set_code = v_set_code
    order by
      (p.language = coalesce(v_language, 'en')) desc,
      (p.language = 'en') desc,
      p.released_at desc nulls last,
      p.collector_number,
      p.id
    limit 1;

    if v_printing_id is not null then
      v_method := 'name_set';
    end if;
  end if;

  -- 4. Name only. Match a Card name, or one face of a multi-face Card when the list used the
  -- face name instead of the full "A // B" name.
  if v_card_id is null and v_name is not null then
    select c.id
    into v_card_id
    from public.cards c
    where lower(c.name) = lower(v_name)
      or exists (
        select 1
        from public.card_faces f
        where f.card_id = c.id
          and lower(f.name) = lower(v_name)
      )
    order by
      (lower(c.name) = lower(v_name)) desc,
      c.name,
      c.id
    limit 1;

    if v_card_id is not null then
      v_method := 'name';
    end if;
  end if;

  -- A Card matched by name but no set: use its newest Printing so Finish and language have a
  -- concrete source, while still allowing a Card with no mirrored Printing.
  if v_printing_id is null and v_card_id is not null then
    select p.id, p.set_code, p.set_name, p.collector_number, p.language, p.finishes
    into v_printing_id, v_set_code_found, v_set_name, v_collector_found,
      v_printing_language, v_finishes
    from public.printings p
    where p.card_id = v_card_id
    order by
      (p.language = coalesce(v_language, 'en')) desc,
      (p.language = 'en') desc,
      p.released_at desc nulls last,
      p.set_code,
      p.collector_number,
      p.id
    limit 1;
  end if;

  if v_card_id is not null then
    select c.name into v_card_name from public.cards c where c.id = v_card_id;
  end if;

  if v_card_id is null then
    return jsonb_build_object(
      'status', 'unresolved',
      'method', null,
      'reason', case
        when v_scryfall is null and v_name is null and v_set_code is null then
          'The row has no Card name, set, or Scryfall id.'
        else 'No matching Card in the catalog.'
      end
    );
  end if;

  return jsonb_build_object(
    'status', 'resolved',
    'method', v_method,
    'cardId', v_card_id,
    'cardName', v_card_name,
    'printingId', v_printing_id,
    'setCode', v_set_code_found,
    'setName', v_set_name,
    'collectorNumber', v_collector_found,
    'language', v_printing_language,
    'finishes', coalesce(to_jsonb(v_finishes), '[]'::jsonb)
  );
end;
$$;

comment on function public.resolve_import_query(jsonb) is
  'Resolves one normalised import query by Scryfall id, set + collector number, name + set, then name only.';

revoke all on function public.resolve_import_query(jsonb) from public, anon;
grant execute on function public.resolve_import_query(jsonb) to authenticated;

-- ---------------------------------------------------------------- Staging

-- Creates or resumes the Import Batch for a file fingerprint. Rows whose row number already
-- exists are left untouched, which is what makes a retry resume instead of duplicate. An applied
-- batch stays frozen: re-uploading the same file returns its existing summary.
create or replace function public.stage_import_batch(
  p_source text,
  p_file_name text,
  p_file_fingerprint text,
  p_rows jsonb
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_batch public.import_batches%rowtype;
  v_inserted integer;
begin
  if p_source not in ('manabox', 'csv', 'text') then
    raise exception 'source must be manabox, csv, or text' using errcode = '22023';
  end if;

  if p_file_fingerprint is null or length(btrim(p_file_fingerprint)) = 0 then
    raise exception 'a file fingerprint is required' using errcode = '22023';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rows must be a JSON array' using errcode = '22023';
  end if;

  insert into public.import_batches (
    creator_id, source, file_name, file_fingerprint, status, row_count
  )
  values (
    auth.uid(), p_source, p_file_name, p_file_fingerprint, 'pending',
    jsonb_array_length(p_rows)
  )
  on conflict (creator_id, file_fingerprint) do nothing;

  select *
  into v_batch
  from public.import_batches
  where creator_id = auth.uid()
    and file_fingerprint = p_file_fingerprint
  for update;

  if v_batch.status = 'applied' then
    return jsonb_build_object(
      'batch', public.import_batch_json(v_batch),
      'inserted', 0,
      'alreadyApplied', true
    );
  end if;

  insert into public.import_rows (batch_id, row_number, row_fingerprint, raw, query)
  select
    v_batch.id,
    (entry ->> 'rowNumber')::integer,
    coalesce(
      nullif(entry ->> 'rowFingerprint', ''),
      md5(coalesce(entry -> 'query', '{}'::jsonb)::text)
    ),
    coalesce(entry -> 'raw', '{}'::jsonb),
    coalesce(entry -> 'query', '{}'::jsonb)
  from jsonb_array_elements(p_rows) as entry
  on conflict (batch_id, row_number) do nothing;

  get diagnostics v_inserted = row_count;

  -- Re-staging a file after correcting a header mapping must update rows that have not been
  -- imported yet. Rows with the same payload are left alone, and imported rows are never
  -- touched, so a retry still resumes exactly where it stopped.
  update public.import_rows r
  set raw = coalesce(entry -> 'raw', '{}'::jsonb),
      query = coalesce(entry -> 'query', '{}'::jsonb),
      row_fingerprint = coalesce(
        nullif(entry ->> 'rowFingerprint', ''),
        md5(coalesce(entry -> 'query', '{}'::jsonb)::text)
      ),
      resolution = null,
      status = 'pending',
      error = null
  from jsonb_array_elements(p_rows) as entry
  where r.batch_id = v_batch.id
    and r.row_number = (entry ->> 'rowNumber')::integer
    and r.card_copy_id is null
    and r.status <> 'imported'
    and (
      r.query is distinct from coalesce(entry -> 'query', '{}'::jsonb)
      or r.raw is distinct from coalesce(entry -> 'raw', '{}'::jsonb)
    );

  update public.import_batches
  set row_count = (
        select count(*) from public.import_rows where batch_id = v_batch.id
      ),
      status = case when status = 'failed' then 'pending' else status end,
      error = null
  where id = v_batch.id
  returning * into v_batch;

  return jsonb_build_object(
    'batch', public.import_batch_json(v_batch),
    'inserted', v_inserted,
    'alreadyApplied', false
  );
end;
$$;

comment on function public.stage_import_batch(text, text, text, jsonb) is
  'Creates or resumes the Import Batch for a file fingerprint and inserts rows that are not already staged.';

revoke all on function public.stage_import_batch(text, text, text, jsonb) from public, anon;
grant execute on function public.stage_import_batch(text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------- Resolve a batch

create or replace function public.resolve_import_batch(p_batch_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_batch public.import_batches%rowtype;
  v_row_count integer;
begin
  select *
  into v_batch
  from public.import_batches
  where id = p_batch_id
    and creator_id = auth.uid()
  for update;

  if not found then
    raise exception 'Import Batch not found' using errcode = 'P0002';
  end if;

  -- Rows already imported, skipped, or manually resolved are left alone. Re-resolving is only
  -- for rows that are still pending or unresolved.
  update public.import_rows r
  set resolution = resolved.value || jsonb_build_object(
        'existingCopies',
        case
          when resolved.value ->> 'status' = 'resolved' and resolved.value ->> 'cardId' is not null
          then (
            select count(*)
            from public.card_copies cc
            where cc.owner_id = auth.uid()
              and cc.archived_at is null
              and cc.card_id = (resolved.value ->> 'cardId')::uuid
              and cc.printing_id is not distinct from nullif(resolved.value ->> 'printingId', '')::uuid
              and cc.is_proxy = coalesce((r.query ->> 'proxy')::boolean, false)
              and (
                coalesce((r.query ->> 'proxy')::boolean, false)
                or cc.finish is not distinct from nullif(r.query ->> 'finish', '')::public.card_finish
              )
              and cc.id not in (
                select ir.card_copy_id
                from public.import_rows ir
                where ir.batch_id = p_batch_id and ir.card_copy_id is not null
              )
          )
          else 0
        end
      ),
      status = case
        when resolved.value ->> 'status' = 'resolved' then 'pending'::public.import_row_status
        else 'unresolved'::public.import_row_status
      end,
      error = case
        when resolved.value ->> 'status' = 'resolved' then null
        else resolved.value ->> 'reason'
      end
  from (
    select r2.id, public.resolve_import_query(r2.query) as value
    from public.import_rows r2
    where r2.batch_id = p_batch_id
      and r2.status in ('pending', 'unresolved')
      and r2.card_copy_id is null
  ) as resolved
  where r.id = resolved.id;

  update public.import_batches
  set status = case
        when v_batch.status = 'applied' then 'applied'::public.import_status
        else 'reviewing'::public.import_status
      end,
      error = null,
      row_count = (select count(*) from public.import_rows where batch_id = p_batch_id)
  where id = p_batch_id
  returning * into v_batch;

  select count(*) into v_row_count from public.import_rows where batch_id = p_batch_id;

  return jsonb_build_object(
    'batch', public.import_batch_json(v_batch),
    'rows', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'rowNumber', r.row_number,
            'status', r.status,
            'query', r.query,
            'resolution', r.resolution,
            'cardCopyId', r.card_copy_id,
            'error', r.error
          )
          order by r.row_number
        ),
        '[]'::jsonb
      )
      from public.import_rows r
      where r.batch_id = p_batch_id
    ),
    'counts', jsonb_build_object(
      'rowCount', v_row_count,
      'resolved', (
        select count(*) from public.import_rows
        where batch_id = p_batch_id
          and status = 'pending'
          and card_copy_id is null
      ),
      'imported', (
        select count(*) from public.import_rows where batch_id = p_batch_id and status = 'imported'
      ),
      'skipped', (
        select count(*) from public.import_rows where batch_id = p_batch_id and status = 'skipped'
      ),
      'unresolved', (
        select count(*) from public.import_rows where batch_id = p_batch_id and status = 'unresolved'
      ),
      'errors', (
        select count(*) from public.import_rows where batch_id = p_batch_id and status = 'error'
      )
    )
  );
end;
$$;

comment on function public.resolve_import_batch(uuid) is
  'Resolves every pending row of an Import Batch and returns the review rows with counts.';

revoke all on function public.resolve_import_batch(uuid) from public, anon;
grant execute on function public.resolve_import_batch(uuid) to authenticated;

-- ---------------------------------------------------------------- Manual remap

create or replace function public.remap_import_row(
  p_batch_id uuid,
  p_row_number integer,
  p_query jsonb
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_row public.import_rows%rowtype;
  v_resolution jsonb;
begin
  if not exists (
    select 1 from public.import_batches
    where id = p_batch_id and creator_id = auth.uid()
  ) then
    raise exception 'Import Batch not found' using errcode = 'P0002';
  end if;

  select *
  into v_row
  from public.import_rows
  where batch_id = p_batch_id
    and row_number = p_row_number
  for update;

  if not found then
    raise exception 'Import row not found' using errcode = 'P0002';
  end if;

  if v_row.status = 'imported' or v_row.card_copy_id is not null then
    raise exception 'an imported row cannot be remapped' using errcode = '22023';
  end if;

  if p_query is null or jsonb_typeof(p_query) <> 'object' then
    raise exception 'query must be a JSON object' using errcode = '22023';
  end if;

  v_resolution := public.resolve_import_query(p_query);
  v_resolution := v_resolution || jsonb_build_object(
    'existingCopies',
    case
      when v_resolution ->> 'status' = 'resolved' and v_resolution ->> 'cardId' is not null
      then (
        select count(*)
        from public.card_copies cc
        where cc.owner_id = auth.uid()
          and cc.archived_at is null
          and cc.card_id = (v_resolution ->> 'cardId')::uuid
          and cc.printing_id is not distinct from nullif(v_resolution ->> 'printingId', '')::uuid
          and cc.is_proxy = coalesce((p_query ->> 'proxy')::boolean, false)
          and (
            coalesce((p_query ->> 'proxy')::boolean, false)
            or cc.finish is not distinct from nullif(p_query ->> 'finish', '')::public.card_finish
          )
          and cc.id not in (
            select ir.card_copy_id
            from public.import_rows ir
            where ir.batch_id = p_batch_id and ir.card_copy_id is not null
          )
      )
      else 0
    end
  );

  update public.import_rows
  set query = p_query,
      resolution = v_resolution,
      status = case
        when v_resolution ->> 'status' = 'resolved' then 'pending'::public.import_row_status
        else 'unresolved'::public.import_row_status
      end,
      error = case
        when v_resolution ->> 'status' = 'resolved' then null
        else v_resolution ->> 'reason'
      end
  where id = v_row.id
  returning * into v_row;

  return jsonb_build_object(
    'rowNumber', v_row.row_number,
    'status', v_row.status,
    'query', v_row.query,
    'resolution', v_row.resolution,
    'cardCopyId', v_row.card_copy_id,
    'error', v_row.error
  );
end;
$$;

comment on function public.remap_import_row(uuid, integer, jsonb) is
  'Re-resolves one not-yet-imported row with corrected lookup fields and stores the result.';

revoke all on function public.remap_import_row(uuid, integer, jsonb) from public, anon;
grant execute on function public.remap_import_row(uuid, integer, jsonb) to authenticated;

-- ---------------------------------------------------------------- Apply

-- Creates the binder/folder chain under the chosen parent, reusing a same-named child if it
-- already exists so a retry does not multiply Locations. Returns the deepest Location id.
create or replace function public.ensure_import_location(
  p_parent_id uuid,
  p_path text[],
  p_type public.location_type
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_parent uuid := p_parent_id;
  v_location uuid;
  v_index integer;
begin
  for v_index in 1..coalesce(cardinality(p_path), 0) loop
    select l.id
    into v_location
    from public.locations l
    where l.parent_id = v_parent
      and lower(l.name) = lower(p_path[v_index])
    order by l.id
    limit 1;

    if v_location is null then
      insert into public.locations (name, parent_id, location_type)
      values (
        p_path[v_index],
        v_parent,
        case when v_index = cardinality(p_path) then p_type else 'other' end
      )
      returning id into v_location;
    end if;

    v_parent := v_location;
  end loop;

  return v_parent;
end;
$$;

comment on function public.ensure_import_location(uuid, text[], public.location_type) is
  'Finds or creates a Location chain under a parent; the last segment gets the binder type.';

revoke all on function public.ensure_import_location(uuid, text[], public.location_type)
  from public, anon;
grant execute on function public.ensure_import_location(uuid, text[], public.location_type)
  to authenticated;

create or replace function public.apply_import_batch(
  p_batch_id uuid,
  p_options jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_batch public.import_batches%rowtype;
  v_fallback_id uuid := nullif(p_options ->> 'fallbackLocationId', '')::uuid;
  v_parent_id uuid := nullif(p_options ->> 'parentLocationId', '')::uuid;
  v_recreate boolean := coalesce((p_options ->> 'recreateBinders')::boolean, false);
  v_skip_matches boolean := coalesce((p_options ->> 'skipExistingMatches')::boolean, true);

  v_row public.import_rows%rowtype;
  v_resolution jsonb;
  v_location_id uuid;
  v_copy_id uuid;
  v_proxy boolean;
  v_finish public.card_finish;
  v_condition public.card_condition;
  v_language text;
  v_finishes public.card_finish[];
  v_path text[];
  v_binder_type text;
  v_location_type public.location_type;

  v_imported_this_run integer := 0;
  v_already_imported integer := 0;
  v_skipped_this_run integer := 0;
  v_unresolved integer := 0;
  v_errors integer := 0;
  v_locations_before integer;
  v_locations_after integer;
begin
  select *
  into v_batch
  from public.import_batches
  where id = p_batch_id
    and creator_id = auth.uid()
  for update;

  if not found then
    raise exception 'Import Batch not found' using errcode = 'P0002';
  end if;

  if v_fallback_id is null then
    raise exception 'a fallback Location is required' using errcode = '22023';
  end if;

  if not exists (select 1 from public.locations where id = v_fallback_id) then
    raise exception 'Fallback Location not found' using errcode = 'P0002';
  end if;

  v_parent_id := coalesce(v_parent_id, v_fallback_id);

  if not exists (select 1 from public.locations where id = v_parent_id) then
    raise exception 'Binder parent Location not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from public.locations
    where id = v_parent_id
      and (location_type = 'deck' or exists (select 1 from public.decks d where d.id = v_parent_id))
  ) then
    raise exception 'a Deck cannot contain child Locations; choose another binder parent'
      using errcode = '22023';
  end if;

  select count(*) into v_already_imported
  from public.import_rows
  where batch_id = p_batch_id and status = 'imported';

  select count(*) into v_locations_before from public.locations;

  for v_row in
    select *
    from public.import_rows
    where batch_id = p_batch_id
      and card_copy_id is null
      and (
        status in ('pending', 'unresolved')
        or (status = 'skipped' and not v_skip_matches)
      )
    order by row_number
  loop
    v_resolution := v_row.resolution;

    if v_resolution is null or v_resolution ->> 'status' <> 'resolved' then
      update public.import_rows
      set status = 'unresolved',
          error = coalesce(v_resolution ->> 'reason', 'The row has not been resolved.')
      where id = v_row.id;
      v_unresolved := v_unresolved + 1;
      continue;
    end if;

    v_proxy := coalesce((v_row.query ->> 'proxy')::boolean, false);
    v_language := nullif(btrim(coalesce(v_row.query ->> 'language', '')), '');

    -- A Finish the Printing does not offer is downgraded the same way the manual add form
    -- defaults: nonfoil when available, otherwise the Printing's first Finish.
    select coalesce(
      array(
        select jsonb_array_elements_text(coalesce(v_resolution -> 'finishes', '[]'::jsonb))
      )::public.card_finish[],
      array[]::public.card_finish[]
    )
    into v_finishes;

    if v_proxy then
      v_finish := null;
      v_condition := null;
    else
      v_finish := nullif(v_row.query ->> 'finish', '')::public.card_finish;
      if v_finish is null or not (v_finish = any(v_finishes)) then
        v_finish := case
          when 'nonfoil' = any(v_finishes) then 'nonfoil'::public.card_finish
          when cardinality(v_finishes) > 0 then v_finishes[1]
          else 'nonfoil'::public.card_finish
        end;
      end if;

      v_condition := coalesce(
        nullif(v_row.query ->> 'condition', '')::public.card_condition,
        'NM'::public.card_condition
      );
    end if;

    -- Matching copies only count if they came from outside this batch. That keeps a genuine
    -- multi-copy file importable while a different file that repeats the same physical cards
    -- is reported and skipped by default.
    if v_skip_matches and exists (
      select 1
      from public.card_copies cc
      where cc.owner_id = auth.uid()
        and cc.archived_at is null
        and cc.card_id = (v_resolution ->> 'cardId')::uuid
        and cc.printing_id is not distinct from nullif(v_resolution ->> 'printingId', '')::uuid
        and cc.is_proxy = v_proxy
        and (
          v_proxy
          or (
            cc.finish is not distinct from v_finish
            and cc.condition is not distinct from v_condition
          )
        )
        and cc.id not in (
          select ir.card_copy_id
          from public.import_rows ir
          where ir.batch_id = p_batch_id and ir.card_copy_id is not null
        )
    ) then
      update public.import_rows
      set status = 'skipped',
          error = 'A matching Card Copy already exists in the Collection.'
      where id = v_row.id;
      v_skipped_this_run := v_skipped_this_run + 1;
      continue;
    end if;

    begin
      v_location_id := v_fallback_id;

      if v_recreate and jsonb_typeof(v_row.query -> 'binderPath') = 'array' then
        select coalesce(array_agg(value), array[]::text[])
        into v_path
        from jsonb_array_elements_text(v_row.query -> 'binderPath') as entry(value);

        if cardinality(v_path) > 0 then
          v_binder_type := lower(coalesce(v_row.query ->> 'binderType', ''));
          v_location_type := case
            when v_binder_type in ('binder', 'box', 'case', 'deck') then v_binder_type::public.location_type
            else 'other'::public.location_type
          end;

          v_location_id := public.ensure_import_location(v_parent_id, v_path, v_location_type);
        end if;
      end if;

      insert into public.card_copies (
        owner_id,
        custodian_id,
        location_id,
        card_id,
        printing_id,
        finish,
        condition,
        language,
        is_proxy,
        purchase_price,
        purchase_currency,
        notes
      )
      values (
        auth.uid(),
        auth.uid(),
        v_location_id,
        (v_resolution ->> 'cardId')::uuid,
        nullif(v_resolution ->> 'printingId', '')::uuid,
        v_finish,
        v_condition,
        v_language,
        v_proxy,
        nullif(v_row.query ->> 'purchasePrice', '')::numeric,
        nullif(v_row.query ->> 'purchaseCurrency', ''),
        nullif(v_row.query ->> 'notes', '')
      )
      returning id into v_copy_id;

      update public.import_rows
      set status = 'imported',
          card_copy_id = v_copy_id,
          error = null
      where id = v_row.id;

      v_imported_this_run := v_imported_this_run + 1;
    exception
      when others then
        update public.import_rows
        set status = 'error',
            error = sqlerrm
        where id = v_row.id;
        v_errors := v_errors + 1;
    end;
  end loop;

  select count(*) into v_locations_after from public.locations;

  update public.import_batches
  set status = 'applied',
      applied_at = now(),
      error = null,
      row_count = (select count(*) from public.import_rows where batch_id = p_batch_id),
      imported_count = (
        select count(*) from public.import_rows
        where batch_id = p_batch_id and status = 'imported'
      ),
      skipped_count = (
        select count(*) from public.import_rows
        where batch_id = p_batch_id and status = 'skipped'
      ),
      destination = jsonb_build_object(
        'fallbackLocationId', v_fallback_id,
        'parentLocationId', v_parent_id,
        'recreateBinders', v_recreate,
        'skipExistingMatches', v_skip_matches
      ),
      summary = jsonb_build_object(
        'importedThisRun', v_imported_this_run,
        'alreadyImported', v_already_imported,
        'skippedThisRun', v_skipped_this_run,
        'unresolved', v_unresolved,
        'errors', v_errors,
        'locationsCreated', v_locations_after - v_locations_before
      )
  where id = p_batch_id
  returning * into v_batch;

  return jsonb_build_object(
    'batch', public.import_batch_json(v_batch),
    'importedThisRun', v_imported_this_run,
    'alreadyImported', v_already_imported,
    'skippedThisRun', v_skipped_this_run,
    'unresolved', v_unresolved,
    'errors', v_errors,
    'locationsCreated', v_locations_after - v_locations_before,
    'unresolvedRows', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'rowNumber', r.row_number,
            'name', r.query ->> 'name',
            'setCode', r.query ->> 'setCode',
            'collectorNumber', r.query ->> 'collectorNumber',
            'reason', r.error
          )
          order by r.row_number
        ),
        '[]'::jsonb
      )
      from public.import_rows r
      where r.batch_id = p_batch_id and r.status = 'unresolved'
    ),
    'errorRows', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'rowNumber', r.row_number,
            'name', r.query ->> 'name',
            'setCode', r.query ->> 'setCode',
            'collectorNumber', r.query ->> 'collectorNumber',
            'reason', r.error
          )
          order by r.row_number
        ),
        '[]'::jsonb
      )
      from public.import_rows r
      where r.batch_id = p_batch_id and r.status = 'error'
    )
  );
end;
$$;

comment on function public.apply_import_batch(uuid, jsonb) is
  'Creates Card Copies for every resolved pending row, recreates binder Locations under the chosen parent, and returns a summary; retries skip imported rows.';

revoke all on function public.apply_import_batch(uuid, jsonb) from public, anon;
grant execute on function public.apply_import_batch(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------- Batch history read

create or replace function public.list_import_batches()
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'source', b.source,
        'fileName', b.file_name,
        'fileFingerprint', b.file_fingerprint,
        'status', b.status,
        'rowCount', b.row_count,
        'importedCount', b.imported_count,
        'skippedCount', b.skipped_count,
        'destination', b.destination,
        'summary', b.summary,
        'createdAt', b.created_at,
        'appliedAt', b.applied_at
      )
      order by b.created_at desc
    ),
    '[]'::jsonb
  )
  from public.import_batches b
  where b.creator_id = auth.uid();
$$;

comment on function public.list_import_batches() is
  'Import Batch history for the signed-in User, newest first.';

revoke all on function public.list_import_batches() from public, anon;
grant execute on function public.list_import_batches() to authenticated;
