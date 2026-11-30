-- Deck CRUD, planned Deck Slots, and warning-only Commander validation.
--
-- A Deck is a leaf Location (ADR 0002). Planned Slots are Cards chosen before any physical Card
-- Copy is assigned; copy assignment belongs to a later flow. Validation never blocks a save: every
-- rule produces a warning with enough detail to fix the deck. Deck archives are non-destructive
-- and must move any assigned Card Copies to a destination Location first (ADR 0012).

-- ---------------------------------------------------------------- Archived Deck guard
--
-- The original trigger let a planned, unassigned slot be inserted into an archived Deck. Archiving
-- freezes the deck's plan too; only unassigning an existing slot remains possible so the archive
-- flow can release its copies.

create or replace function public.deck_slots_validate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  copy_card_id uuid;
  copy_archived_at timestamptz;
  deck_archived_at timestamptz;
begin
  select archived_at into deck_archived_at
  from public.decks
  where id = new.deck_id;

  if deck_archived_at is not null then
    if tg_op = 'INSERT'
      or not (new.state = 'planned' and new.copy_id is null)
    then
      raise exception 'an archived Deck cannot be changed';
    end if;
  end if;

  if new.copy_id is not null then
    select card_id, archived_at
    into copy_card_id, copy_archived_at
    from public.card_copies
    where id = new.copy_id;

    if copy_archived_at is not null then
      raise exception 'an archived Card Copy cannot be assigned to a Deck Slot';
    end if;

    if copy_card_id <> new.card_id then
      raise exception 'the assigned Card Copy does not match the Deck Slot Card';
    end if;
  end if;

  return new;
end;
$$;

comment on function public.deck_slots_validate() is
  'Freezes archived Decks, and prevents assigning archived copies or mismatched Cards.';

-- ---------------------------------------------------------------- Commander pairing

create or replace function public.commander_pair_is_valid(
  first_card_id uuid,
  second_card_id uuid
)
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce((
    select
      -- A Choose a Background commander pairs with a Background.
      (
        coalesce(first.oracle_text, '') ~* 'choose a background'
        and coalesce(second.type_line, '') ~* '\mbackground\M'
      )
      or (
        coalesce(second.oracle_text, '') ~* 'choose a background'
        and coalesce(first.type_line, '') ~* '\mbackground\M'
      )
      -- Two generic Partner commanders pair with each other, but "Partner with" is specific.
      or (
        coalesce(first.oracle_text, '') ~* '\mpartner\M'
        and coalesce(first.oracle_text, '') !~* 'partner with'
        and coalesce(second.oracle_text, '') ~* '\mpartner\M'
        and coalesce(second.oracle_text, '') !~* 'partner with'
      )
      -- Partner with names its one allowed partner.
      or (
        coalesce(first.oracle_text, '') ~* 'partner with'
        and position(lower(second.name) in lower(first.oracle_text)) > 0
        and coalesce(second.oracle_text, '') ~* 'partner with'
        and position(lower(first.name) in lower(second.oracle_text)) > 0
      )
      -- A named Partner with may only print the clause on one side; accept a one-way match too.
      or (
        coalesce(first.oracle_text, '') ~* 'partner with'
        and position(lower(second.name) in lower(first.oracle_text)) > 0
        and coalesce(second.type_line, '') ~* '\mcreature\M'
      )
      or (
        coalesce(second.oracle_text, '') ~* 'partner with'
        and position(lower(first.name) in lower(second.oracle_text)) > 0
        and coalesce(first.type_line, '') ~* '\mcreature\M'
      )
    from public.cards first
    cross join public.cards second
    where first.id = first_card_id and second.id = second_card_id
  ), false);
$$;

comment on function public.commander_pair_is_valid(uuid, uuid) is
  'Whether two Cards may lead the same Commander Deck through Partner / Partner with or a Background pairing.';

revoke all on function public.commander_pair_is_valid(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- Validation

create or replace function public.deck_validation(target_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_warnings jsonb := '[]'::jsonb;
  v_total integer;
  v_commander_count integer;
  v_identity text[] := array[]::text[];
  v_record record;
  v_first public.cards;
  v_second public.cards;
  v_pair_names text;
begin
  if not exists (select 1 from public.decks where id = target_id) then
    raise exception 'Deck not found' using errcode = 'P0002';
  end if;

  select count(*) into v_commander_count
  from public.deck_commanders
  where deck_id = target_id;

  select count(*) + (
    select count(*)
    from public.deck_commanders dc
    where dc.deck_id = target_id
      and not exists (
        select 1 from public.deck_slots ds
        where ds.deck_id = target_id and ds.card_id = dc.card_id
      )
  )
  into v_total
  from public.deck_slots
  where deck_id = target_id;

  if v_total <> 100 then
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'deck_size',
      'count', v_total,
      'message', format(
        'This deck has %s cards; a Commander deck needs exactly 100 including commanders.',
        v_total
      )
    ));
  end if;

  if v_commander_count = 0 then
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'commander_missing',
      'message', 'A Commander deck needs a commander.'
    ));
  elsif v_commander_count = 1 then
    select c.* into v_first
    from public.deck_commanders dc
    join public.cards c on c.id = dc.card_id
    where dc.deck_id = target_id
    order by dc.position
    limit 1;

    if coalesce(v_first.type_line, '') ~* '\mbackground\M' then
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'code', 'commander_pairing',
        'cardId', v_first.id,
        'message', format(
          '%s is a Background and needs a commander with Choose a Background.',
          v_first.name
        )
      ));
    elsif coalesce(v_first.oracle_text, '') ~* 'choose a background' then
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'code', 'commander_pairing',
        'cardId', v_first.id,
        'message', format('%s needs a Background to pair with.', v_first.name)
      ));
    end if;
  elsif v_commander_count = 2 then
    select c.* into v_first
    from public.deck_commanders dc
    join public.cards c on c.id = dc.card_id
    where dc.deck_id = target_id and dc.position = 1;

    select c.* into v_second
    from public.deck_commanders dc
    join public.cards c on c.id = dc.card_id
    where dc.deck_id = target_id and dc.position = 2;

    if not public.commander_pair_is_valid(v_first.id, v_second.id) then
      v_pair_names := format('%s and %s', v_first.name, v_second.name);
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'code', 'commander_pairing',
        'cardIds', jsonb_build_array(v_first.id, v_second.id),
        'message', format(
          '%s cannot be paired. Use two Partner cards, a matched Partner with pair, or a Choose a Background commander with a Background.',
          v_pair_names
        )
      ));
    end if;
  end if;

  select coalesce(array_agg(distinct color), '{}')
  into v_identity
  from (
    select unnest(c.color_identity) as color
    from public.deck_commanders dc
    join public.cards c on c.id = dc.card_id
    where dc.deck_id = target_id
  ) colors;

  if v_commander_count > 0 then
    for v_record in
      select distinct c.id, c.name, c.color_identity
      from public.deck_slots ds
      join public.cards c on c.id = ds.card_id
      where ds.deck_id = target_id
        and not exists (
          select 1 from public.deck_commanders dc
          where dc.deck_id = target_id and dc.card_id = c.id
        )
        and not (c.color_identity <@ v_identity)
      order by c.name
    loop
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'code', 'color_identity',
        'cardId', v_record.id,
        'message', format(
          '%s has color identity %s outside the deck''s %s.',
          v_record.name,
          array_to_string(v_record.color_identity, ''),
          array_to_string(v_identity, '')
        )
      ));
    end loop;
  end if;

  for v_record in
    select c.id, c.name, count(*) as copies
    from public.deck_slots ds
    join public.cards c on c.id = ds.card_id
    where ds.deck_id = target_id
      -- Basic lands and Cards that explicitly allow any number are exempt from singleton.
      and not (
        coalesce(c.type_line, '') ~* '\mbasic\M'
        and coalesce(c.type_line, '') ~* '\mland\M'
      )
      and coalesce(c.oracle_text, '') !~* 'a deck can have any number of cards named'
    group by c.id, c.name
    having count(*) > 1
    order by c.name
  loop
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'singleton',
      'cardId', v_record.id,
      'count', v_record.copies,
      'message', format(
        '%s appears %s times; a Commander deck allows one copy by Card, even across Printings.',
        v_record.name,
        v_record.copies
      )
    ));
  end loop;

  for v_record in
    select distinct c.id, c.name
    from public.cards c
    where c.id in (
      select card_id from public.deck_slots where deck_id = target_id
      union
      select card_id from public.deck_commanders where deck_id = target_id
    )
      and coalesce(c.legalities ->> 'commander', '') = 'banned'
    order by c.name
  loop
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'banned',
      'cardId', v_record.id,
      'message', format('%s is banned in Commander.', v_record.name)
    ));
  end loop;

  for v_record in
    with own_cards as (
      select card_id from public.deck_slots where deck_id = target_id
      union
      select card_id from public.deck_commanders where deck_id = target_id
    ),
    other_cards as (
      select ds.card_id, ds.deck_id
      from public.deck_slots ds
      join public.decks d on d.id = ds.deck_id and d.archived_at is null
      union
      select dc.card_id, dc.deck_id
      from public.deck_commanders dc
      join public.decks d on d.id = dc.deck_id and d.archived_at is null
    )
    select
      c.id,
      c.name,
      string_agg(distinct other_location.name, ', ' order by other_location.name) as deck_names,
      jsonb_agg(
        distinct jsonb_build_object('id', other_deck.id, 'name', other_location.name)
        order by jsonb_build_object('id', other_deck.id, 'name', other_location.name)
      ) as decks
    from own_cards own
    join public.cards c on c.id = own.card_id
    join other_cards other on other.card_id = own.card_id and other.deck_id <> target_id
    join public.decks other_deck on other_deck.id = other.deck_id
    join public.locations other_location on other_location.id = other_deck.id
    group by c.id, c.name
    order by c.name
  loop
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'planned_overlap',
      'cardId', v_record.id,
      'deckIds', v_record.decks,
      'message', format('%s is also planned in %s.', v_record.name, v_record.deck_names)
    ));
  end loop;

  return v_warnings;
end;
$$;

comment on function public.deck_validation(uuid) is
  'Warning-only Commander checks: size, singleton, color identity, commander pairing, banned list, and planned overlap.';

revoke all on function public.deck_validation(uuid) from public, anon;
grant execute on function public.deck_validation(uuid) to authenticated;

-- ---------------------------------------------------------------- Reads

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
  'One Deck with its planned Slots, commanders, counts, planned overlap, and validation warnings.';

revoke all on function public.deck_detail(uuid) from public, anon;
grant execute on function public.deck_detail(uuid) to authenticated;

create or replace function public.list_decks(include_archived boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', d.id,
        'name', l.name,
        'format', d.format,
        'formatName', f.name,
        'notes', d.notes,
        'archivedAt', d.archived_at,
        'createdAt', d.created_at,
        'updatedAt', d.updated_at,
        'creatorName', creator.display_name,
        'slotCount', (
          select count(*) from public.deck_slots ds where ds.deck_id = d.id
        ),
        'commanderCount', (
          select count(*) from public.deck_commanders dc where dc.deck_id = d.id
        ),
        'cardCount', (
          select count(*) + (
            select count(*)
            from public.deck_commanders dc
            where dc.deck_id = d.id
              and not exists (
                select 1 from public.deck_slots ds
                where ds.deck_id = d.id and ds.card_id = dc.card_id
              )
          )
          from public.deck_slots
          where deck_id = d.id
        ),
        'commanderNames', coalesce((
          select jsonb_agg(c.name order by dc.position)
          from public.deck_commanders dc
          join public.cards c on c.id = dc.card_id
          where dc.deck_id = d.id
        ), '[]'::jsonb),
        'warnings', w.value,
        'warningCount', jsonb_array_length(w.value)
      )
      order by d.archived_at nulls first, lower(l.name), l.id
    ),
    '[]'::jsonb
  )
  from public.decks d
  join public.locations l on l.id = d.id
  join public.formats f on f.code = d.format
  left join public.profiles creator on creator.id = d.creator_id
  cross join lateral (
    select public.deck_validation(d.id) as value
  ) w
  where include_archived or d.archived_at is null;
$$;

comment on function public.list_decks(boolean) is
  'Active Decks, or every Deck including archived ones, with counts and validation warnings.';

revoke all on function public.list_decks(boolean) from public, anon;
grant execute on function public.list_decks(boolean) to authenticated;

-- ---------------------------------------------------------------- Writes

create or replace function public.create_deck(
  deck_name text,
  deck_format public.deck_format default 'commander',
  deck_notes text default null,
  parent_location_id uuid default null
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

  insert into public.decks (id, format, creator_id, notes)
  values (v_id, deck_format, v_creator, nullif(btrim(coalesce(deck_notes, '')), ''));

  return public.deck_detail(v_id);
end;
$$;

comment on function public.create_deck(text, public.deck_format, text, uuid) is
  'Creates a Deck and its leaf Location together; the signed-in User is the creator.';

revoke all on function public.create_deck(text, public.deck_format, text, uuid) from public, anon;
grant execute on function public.create_deck(text, public.deck_format, text, uuid) to authenticated;

create or replace function public.update_deck(
  target_id uuid,
  deck_name text,
  deck_format public.deck_format,
  deck_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(deck_name, ''));
begin
  if not exists (select 1 from public.decks where id = target_id) then
    raise exception 'Deck not found' using errcode = 'P0002';
  end if;

  if v_name = '' then
    raise exception 'A Deck needs a name';
  end if;

  update public.locations set name = v_name where id = target_id;
  update public.decks
  set format = deck_format,
      notes = nullif(btrim(coalesce(deck_notes, '')), '')
  where id = target_id;

  return public.deck_detail(target_id);
end;
$$;

comment on function public.update_deck(uuid, text, public.deck_format, text) is
  'Renames a Deck, changes its Format, and replaces its notes.';

revoke all on function public.update_deck(uuid, text, public.deck_format, text) from public, anon;
grant execute on function public.update_deck(uuid, text, public.deck_format, text) to authenticated;

create or replace function public.archive_deck(
  target_id uuid,
  destination_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assigned integer;
begin
  if not exists (select 1 from public.decks where id = target_id) then
    raise exception 'Deck not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.decks where id = target_id and archived_at is not null
  ) then
    return public.deck_detail(target_id);
  end if;

  select count(*) into v_assigned
  from public.deck_slots
  where deck_id = target_id and copy_id is not null;

  if v_assigned > 0 and destination_id is null then
    raise exception 'a Deck with assigned Card Copies needs a destination Location before it can be archived';
  end if;

  if destination_id is not null then
    if not exists (select 1 from public.locations where id = destination_id) then
      raise exception 'Destination Location not found' using errcode = 'P0002';
    end if;

    if destination_id = target_id then
      raise exception 'the destination must be outside the Deck being archived';
    end if;

    update public.card_copies
    set location_id = destination_id
    where id in (
      select copy_id from public.deck_slots
      where deck_id = target_id and copy_id is not null
    );

    update public.deck_slots
    set state = 'planned', copy_id = null
    where deck_id = target_id and copy_id is not null;
  end if;

  update public.decks set archived_at = now() where id = target_id;

  return public.deck_detail(target_id);
end;
$$;

comment on function public.archive_deck(uuid, uuid) is
  'Archives a Deck without deleting it; assigned Card Copies move to a required destination Location first.';

revoke all on function public.archive_deck(uuid, uuid) from public, anon;
grant execute on function public.archive_deck(uuid, uuid) to authenticated;

create or replace function public.restore_deck(target_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.decks where id = target_id) then
    raise exception 'Deck not found' using errcode = 'P0002';
  end if;

  update public.decks set archived_at = null where id = target_id;

  return public.deck_detail(target_id);
end;
$$;

comment on function public.restore_deck(uuid) is
  'Restores an archived Deck to active use, keeping its records and Slots.';

revoke all on function public.restore_deck(uuid) from public, anon;
grant execute on function public.restore_deck(uuid) to authenticated;

create or replace function public.add_deck_slots(
  target_deck_id uuid,
  target_card_id uuid,
  quantity integer default 1,
  slot_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quantity integer := least(99, greatest(1, coalesce(quantity, 1)));
begin
  if not exists (select 1 from public.decks where id = target_deck_id) then
    raise exception 'Deck not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.decks where id = target_deck_id and archived_at is not null
  ) then
    raise exception 'an archived Deck cannot be changed';
  end if;

  if not exists (select 1 from public.cards where id = target_card_id) then
    raise exception 'Card not found' using errcode = 'P0002';
  end if;

  insert into public.deck_slots (deck_id, card_id, state, note)
  select target_deck_id, target_card_id, 'planned', nullif(btrim(coalesce(slot_note, '')), '')
  from generate_series(1, v_quantity);

  return public.deck_detail(target_deck_id);
end;
$$;

comment on function public.add_deck_slots(uuid, uuid, integer, text) is
  'Adds one planned Deck Slot per requested copy; duplicates are allowed and only warned about.';

revoke all on function public.add_deck_slots(uuid, uuid, integer, text) from public, anon;
grant execute on function public.add_deck_slots(uuid, uuid, integer, text) to authenticated;

create or replace function public.remove_deck_slot(target_slot_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deck_id uuid;
  v_card_id uuid;
  v_copy_id uuid;
begin
  select deck_id, card_id, copy_id
  into v_deck_id, v_card_id, v_copy_id
  from public.deck_slots
  where id = target_slot_id;

  if v_deck_id is null then
    raise exception 'Deck Slot not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.decks where id = v_deck_id and archived_at is not null
  ) then
    raise exception 'an archived Deck cannot be changed';
  end if;

  if v_copy_id is not null then
    raise exception 'an assigned Deck Slot must be unassigned before it can be removed';
  end if;

  delete from public.deck_slots where id = target_slot_id;

  -- Removing the last planned copy of a designated commander also clears that designation.
  if not exists (
    select 1 from public.deck_slots
    where deck_id = v_deck_id and card_id = v_card_id
  ) then
    delete from public.deck_commanders
    where deck_id = v_deck_id and card_id = v_card_id;
  end if;

  return public.deck_detail(v_deck_id);
end;
$$;

comment on function public.remove_deck_slot(uuid) is
  'Removes a planned Deck Slot, retaining any assigned copy; a commander with no copies left loses the designation.';

revoke all on function public.remove_deck_slot(uuid) from public, anon;
grant execute on function public.remove_deck_slot(uuid) to authenticated;

create or replace function public.set_deck_commanders(
  target_deck_id uuid,
  commander_card_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[] := coalesce(commander_card_ids, array[]::uuid[]);
begin
  if not exists (select 1 from public.decks where id = target_deck_id) then
    raise exception 'Deck not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.decks where id = target_deck_id and archived_at is not null
  ) then
    raise exception 'an archived Deck cannot be changed';
  end if;

  if cardinality(v_ids) > 2 then
    raise exception 'A Commander deck can have at most two commanders';
  end if;

  if (select count(distinct card_id) from unnest(v_ids) as commander(card_id))
    <> cardinality(v_ids)
  then
    raise exception 'the same Card cannot be both commanders';
  end if;

  if exists (
    select 1
    from unnest(v_ids) as commander(card_id)
    where not exists (select 1 from public.cards where id = commander.card_id)
  ) then
    raise exception 'Commander Card not found' using errcode = 'P0002';
  end if;

  -- A commander is also a card in the deck, so make sure each designation has a planned Slot.
  insert into public.deck_slots (deck_id, card_id, state)
  select target_deck_id, commander.card_id, 'planned'
  from unnest(v_ids) as commander(card_id)
  where not exists (
    select 1 from public.deck_slots
    where deck_id = target_deck_id and card_id = commander.card_id
  );

  delete from public.deck_commanders where deck_id = target_deck_id;

  insert into public.deck_commanders (deck_id, card_id, position)
  select target_deck_id, commander.card_id, commander.ordinality::smallint
  from unnest(v_ids) with ordinality as commander(card_id, ordinality);

  return public.deck_detail(target_deck_id);
end;
$$;

comment on function public.set_deck_commanders(uuid, uuid[]) is
  'Replaces the Deck''s commanders in order; each designated Card gains a planned Slot if needed.';

revoke all on function public.set_deck_commanders(uuid, uuid[]) from public, anon;
grant execute on function public.set_deck_commanders(uuid, uuid[]) to authenticated;
