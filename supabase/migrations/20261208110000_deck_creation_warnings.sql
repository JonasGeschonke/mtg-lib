-- Pasted decklist lines that could not become Deck Slots are kept with the Deck so its page can
-- explain exactly what was skipped and let the user fix it later.

alter table public.decks
  add column creation_warnings jsonb not null default '[]'::jsonb;

alter table public.decks
  add constraint decks_creation_warnings_array
  check (jsonb_typeof(creation_warnings) = 'array');

comment on column public.decks.creation_warnings is
  'Pasted decklist lines skipped during Deck creation, with the original line, reason, and ambiguous candidates.';

-- create_deck gains an optional list of skipped lines. Replace the old signature rather than
-- adding an overload so every caller resolves to one function.
drop function if exists public.create_deck(text, public.deck_format, text, uuid);

create or replace function public.create_deck(
  deck_name text,
  deck_format public.deck_format default 'commander',
  deck_notes text default null,
  parent_location_id uuid default null,
  deck_creation_warnings jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(deck_name, ''));
  v_id uuid := gen_random_uuid();
  v_creator uuid := auth.uid();
  v_warnings jsonb := case
    when jsonb_typeof(coalesce(deck_creation_warnings, '[]'::jsonb)) = 'array'
      then coalesce(deck_creation_warnings, '[]'::jsonb)
    else '[]'::jsonb
  end;
begin
  if v_name = '' then
    raise exception 'A Deck needs a name';
  end if;

  if v_creator is null then
    raise exception 'Sign in before creating a Deck' using errcode = '42501';
  end if;

  if parent_location_id is not null
    and not exists (select 1 from public.locations where id = parent_location_id)
  then
    raise exception 'Parent Location not found' using errcode = 'P0002';
  end if;

  insert into public.locations (id, name, parent_id, location_type)
  values (v_id, v_name, parent_location_id, 'deck');

  insert into public.decks (id, format, creator_id, notes, creation_warnings)
  values (v_id, deck_format, v_creator, nullif(btrim(coalesce(deck_notes, '')), ''), v_warnings);

  return public.deck_detail(v_id);
end;
$$;

comment on function public.create_deck(text, public.deck_format, text, uuid, jsonb) is
  'Creates a Deck and its leaf Location together; the signed-in User is the creator. Skipped pasted lines are stored for the Deck page.';

revoke all on function public.create_deck(text, public.deck_format, text, uuid, jsonb) from public, anon;
grant execute on function public.create_deck(text, public.deck_format, text, uuid, jsonb) to authenticated;

-- deck_detail exposes the stored skipped lines alongside validation warnings.
create or replace function public.deck_detail(target_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with warnings as (
    select public.deck_validation(target_id) as value
  )
  select jsonb_build_object(
    'id', d.id,
    'name', l.name,
    'format', d.format,
    'formatName', f.name,
    'notes', d.notes,
    'parentId', l.parent_id,
    'archivedAt', d.archived_at,
    'createdAt', d.created_at,
    'updatedAt', d.updated_at,
    'creatorName', creator.display_name,
    'slots', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', ds.id,
          'cardId', c.id,
          'cardName', c.name,
          'manaCost', c.mana_cost,
          'manaValue', c.mana_value,
          'typeLine', c.type_line,
          'oracleText', c.oracle_text,
          'colorIdentity', c.color_identity,
          'state', ds.state,
          'copyId', ds.copy_id,
          'assignedCopy', case
            when ds.copy_id is null then null
            else (
              select jsonb_build_object(
                'id', cc.id,
                'finish', cc.finish,
                'condition', cc.condition,
                'language', cc.language,
                'isProxy', cc.is_proxy,
                'printing', case
                  when p.id is null then null
                  else jsonb_build_object(
                    'id', p.id,
                    'setCode', p.set_code,
                    'setName', p.set_name,
                    'collectorNumber', p.collector_number
                  )
                end
              )
              from public.card_copies cc
              left join public.printings p on p.id = cc.printing_id
              where cc.id = ds.copy_id
            )
          end,
          'note', ds.note,
          'createdAt', ds.created_at,
          'commanderPosition', (
            select dc.position
            from public.deck_commanders dc
            where dc.deck_id = target_id and dc.card_id = c.id
          ),
          'alsoPlannedIn', coalesce((
            select jsonb_agg(
              distinct jsonb_build_object('id', other_deck.id, 'name', other_location.name)
              order by jsonb_build_object('id', other_deck.id, 'name', other_location.name)
            )
            from public.deck_slots other_slot
            join public.decks other_deck
              on other_deck.id = other_slot.deck_id and other_deck.archived_at is null
            join public.locations other_location on other_location.id = other_deck.id
            where other_slot.card_id = c.id and other_slot.deck_id <> target_id
          ), '[]'::jsonb)
        )
        order by lower(c.name), c.name, ds.created_at
      )
      from public.deck_slots ds
      join public.cards c on c.id = ds.card_id
      where ds.deck_id = target_id
    ), '[]'::jsonb),
    'commanders', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'cardId', c.id,
          'position', dc.position,
          'cardName', c.name,
          'manaCost', c.mana_cost,
          'manaValue', c.mana_value,
          'typeLine', c.type_line,
          'oracleText', c.oracle_text,
          'colorIdentity', c.color_identity,
          'alsoPlannedIn', coalesce((
            select jsonb_agg(
              distinct jsonb_build_object('id', other_deck.id, 'name', other_location.name)
              order by jsonb_build_object('id', other_deck.id, 'name', other_location.name)
            )
            from (
              select card_id, deck_id from public.deck_slots
              union
              select card_id, deck_id from public.deck_commanders
            ) other_card
            join public.decks other_deck
              on other_deck.id = other_card.deck_id and other_deck.archived_at is null
            join public.locations other_location on other_location.id = other_deck.id
            where other_card.card_id = c.id and other_card.deck_id <> target_id
          ), '[]'::jsonb)
        )
        order by dc.position
      )
      from public.deck_commanders dc
      join public.cards c on c.id = dc.card_id
      where dc.deck_id = target_id
    ), '[]'::jsonb),
    'warnings', w.value,
    'creationWarnings', d.creation_warnings,
    'counts', jsonb_build_object(
      'slots', (
        select count(*) from public.deck_slots where deck_id = target_id
      ),
      'commanders', (
        select count(*) from public.deck_commanders where deck_id = target_id
      ),
      'cards', (
        select count(*) + (
          select count(*)
          from public.deck_commanders dc
          where dc.deck_id = target_id
            and not exists (
              select 1 from public.deck_slots ds
              where ds.deck_id = target_id and ds.card_id = dc.card_id
            )
        )
        from public.deck_slots
        where deck_id = target_id
      ),
      'assignedSlots', (
        select count(*)
        from public.deck_slots
        where deck_id = target_id and state = 'assigned'
      ),
      'plannedSlots', (
        select count(*)
        from public.deck_slots
        where deck_id = target_id and state = 'planned'
      ),
      'warningCount', jsonb_array_length(w.value)
    )
  )
  from public.decks d
  join public.locations l on l.id = d.id
  join public.formats f on f.code = d.format
  left join public.profiles creator on creator.id = d.creator_id
  cross join warnings w
  where d.id = target_id;
$$;

comment on function public.deck_detail(uuid) is
  'One Deck with its planned Slots, commanders, counts, planned overlap, validation warnings, and skipped creation lines.';

revoke all on function public.deck_detail(uuid) from public, anon;
grant execute on function public.deck_detail(uuid) to authenticated;
