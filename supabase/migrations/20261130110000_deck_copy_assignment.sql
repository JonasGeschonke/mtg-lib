-- Assign physical Card Copies to Deck Slots and resolve cross-Deck conflicts.
--
-- A Card Copy is in at most one Deck because an assigned copy physically sits in the Deck's Leaf
-- Location (ADR 0002). Assigning a copy that another Deck already holds therefore needs an explicit
-- confirmation: the copy is unassigned from the old Slot, moved to the new Deck Location, and the
-- normal Card Copy Movement trigger records the location change (ADR 0009). Nothing moves silently.

-- ---------------------------------------------------------------- Assignment internals

create or replace function public.deck_slot_assign_internal(
  target_slot_id uuid,
  target_copy_id uuid,
  confirm_conflict boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deck_id uuid;
  v_slot_card_id uuid;
  v_slot_state public.slot_state;
  v_slot_copy_id uuid;
  v_deck_archived_at timestamptz;
  v_deck_name text;
  v_copy_card_id uuid;
  v_copy_archived_at timestamptz;
  v_copy_owner_id uuid;
  v_copy_location_id uuid;
  v_other_slot_id uuid;
  v_other_deck_id uuid;
  v_other_deck_name text;
begin
  select ds.deck_id, ds.card_id, ds.state, ds.copy_id
  into v_deck_id, v_slot_card_id, v_slot_state, v_slot_copy_id
  from public.deck_slots ds
  where ds.id = target_slot_id;

  if v_deck_id is null then
    raise exception 'Deck Slot not found' using errcode = 'P0002';
  end if;

  select d.archived_at, l.name
  into v_deck_archived_at, v_deck_name
  from public.decks d
  join public.locations l on l.id = d.id
  where d.id = v_deck_id;

  if v_deck_archived_at is not null then
    raise exception 'an archived Deck cannot be changed';
  end if;

  if v_slot_state = 'assigned' and v_slot_copy_id = target_copy_id then
    return;
  end if;

  if v_slot_state = 'assigned' then
    raise exception 'unassign the Deck Slot before assigning a different Card Copy';
  end if;

  select cc.card_id, cc.archived_at, cc.owner_id, cc.location_id
  into v_copy_card_id, v_copy_archived_at, v_copy_owner_id, v_copy_location_id
  from public.card_copies cc
  where cc.id = target_copy_id;

  if v_copy_card_id is null then
    raise exception 'Card Copy not found' using errcode = 'P0002';
  end if;

  if v_copy_archived_at is not null then
    raise exception 'an archived Card Copy cannot be assigned to a Deck Slot';
  end if;

  if v_copy_owner_id <> auth.uid() then
    raise exception 'only the Owner can assign this Card Copy' using errcode = '42501';
  end if;

  if v_copy_card_id <> v_slot_card_id then
    raise exception 'the assigned Card Copy does not match the Deck Slot Card';
  end if;

  select ds.id, ds.deck_id, l.name
  into v_other_slot_id, v_other_deck_id, v_other_deck_name
  from public.deck_slots ds
  join public.locations l on l.id = ds.deck_id
  where ds.copy_id = target_copy_id;

  if v_other_deck_id = v_deck_id then
    raise exception 'the Card Copy is already assigned to this Deck';
  end if;

  if v_other_deck_id is not null and not coalesce(confirm_conflict, false) then
    raise exception 'the Card Copy is assigned to the Deck "%"; confirm moving it to "%"',
      v_other_deck_name, v_deck_name;
  end if;

  -- Release the old Slot first so the one-assignment-per-copy index stays satisfied.
  if v_other_slot_id is not null then
    update public.deck_slots
    set state = 'planned', copy_id = null
    where id = v_other_slot_id;
  end if;

  -- Moving the copy writes the Movement from the old Location (another Deck or a shelf) to this
  -- Deck's Location. Updating the Slot afterwards keeps the assignment and location in sync.
  if v_copy_location_id <> v_deck_id then
    update public.card_copies
    set location_id = v_deck_id
    where id = target_copy_id;
  end if;

  update public.deck_slots
  set state = 'assigned', copy_id = target_copy_id
  where id = target_slot_id;
end;
$$;

comment on function public.deck_slot_assign_internal(uuid, uuid, boolean) is
  'Assigns one Card Copy to a planned Deck Slot, requiring confirmation to steal it from another Deck.';

revoke all on function public.deck_slot_assign_internal(uuid, uuid, boolean)
  from public, anon, authenticated;

-- ---------------------------------------------------------------- Candidates

create or replace function public.list_deck_copy_candidates(target_deck_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_items jsonb;
begin
  if not exists (select 1 from public.decks where id = target_deck_id) then
    raise exception 'Deck not found' using errcode = 'P0002';
  end if;

  select coalesce(
    jsonb_agg(
      candidate.item
      order by candidate.sort_name asc,
        candidate.released_at desc nulls last,
        candidate.created_at desc
    ),
    '[]'::jsonb
  )
  into v_items
  from (
    select
      lower(c.name) as sort_name,
      p.released_at,
      cc.created_at,
      jsonb_build_object(
        'id', cc.id,
        'cardId', c.id,
        'cardName', c.name,
        'finish', cc.finish,
        'condition', cc.condition,
        'language', cc.language,
        'isProxy', cc.is_proxy,
        'createdAt', cc.created_at,
        'printing', case
          when p.id is null then null
          else jsonb_build_object(
            'id', p.id,
            'setCode', p.set_code,
            'setName', p.set_name,
            'collectorNumber', p.collector_number
          )
        end,
        'location', jsonb_build_object(
          'id', l.id,
          'name', l.name,
          'parentId', l.parent_id
        ),
        'ownerName', owner.display_name,
        'custodianName', custodian.display_name,
        'assignedDeck', (
          select jsonb_build_object('id', d.id, 'name', dl.name, 'slotId', ds.id)
          from public.deck_slots ds
          join public.decks d on d.id = ds.deck_id
          join public.locations dl on dl.id = d.id
          where ds.copy_id = cc.id
          limit 1
        )
      ) as item
    from public.card_copies cc
    join public.cards c on c.id = cc.card_id
    left join public.printings p on p.id = cc.printing_id
    join public.locations l on l.id = cc.location_id
    join public.profiles owner on owner.id = cc.owner_id
    join public.profiles custodian on custodian.id = cc.custodian_id
    where cc.archived_at is null
      and cc.owner_id = auth.uid()
      and exists (
        select 1
        from public.deck_slots planned
        where planned.deck_id = target_deck_id
          and planned.card_id = cc.card_id
          and planned.state = 'planned'
      )
      and not exists (
        select 1
        from public.deck_slots own_slot
        where own_slot.deck_id = target_deck_id
          and own_slot.copy_id = cc.id
      )
    order by lower(c.name), p.released_at desc nulls last, cc.created_at desc
    limit 1000
  ) candidate;

  return v_items;
end;
$$;

comment on function public.list_deck_copy_candidates(uuid) is
  'Active Card Copies owned by the signed-in User that could fill this Deck''s planned Slots, including the Deck each copy currently belongs to.';

revoke all on function public.list_deck_copy_candidates(uuid) from public, anon;
grant execute on function public.list_deck_copy_candidates(uuid) to authenticated;

-- ---------------------------------------------------------------- Assign and unassign

create or replace function public.assign_deck_slot(
  target_slot_id uuid,
  target_copy_id uuid,
  confirm_conflict boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deck_id uuid;
begin
  select deck_id into v_deck_id
  from public.deck_slots
  where id = target_slot_id;

  if v_deck_id is null then
    raise exception 'Deck Slot not found' using errcode = 'P0002';
  end if;

  perform public.deck_slot_assign_internal(target_slot_id, target_copy_id, confirm_conflict);

  return public.deck_detail(v_deck_id);
end;
$$;

comment on function public.assign_deck_slot(uuid, uuid, boolean) is
  'Assigns one Card Copy to a Deck Slot; a copy in another Deck is only moved when confirmed.';

revoke all on function public.assign_deck_slot(uuid, uuid, boolean) from public, anon;
grant execute on function public.assign_deck_slot(uuid, uuid, boolean) to authenticated;

create or replace function public.assign_deck_slots(
  target_deck_id uuid,
  assignments jsonb,
  confirm_conflict boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry jsonb;
  v_slot_id uuid;
  v_copy_id uuid;
  v_slot_deck_id uuid;
  v_seen_slots uuid[] := array[]::uuid[];
  v_seen_copies uuid[] := array[]::uuid[];
begin
  if not exists (select 1 from public.decks where id = target_deck_id) then
    raise exception 'Deck not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.decks where id = target_deck_id and archived_at is not null
  ) then
    raise exception 'an archived Deck cannot be changed';
  end if;

  if assignments is null
    or jsonb_typeof(assignments) <> 'array'
    or jsonb_array_length(assignments) = 0
  then
    raise exception 'choose at least one Deck Slot and Card Copy to assign' using errcode = '22023';
  end if;

  for v_entry in select value from jsonb_array_elements(assignments) loop
    if jsonb_typeof(v_entry) <> 'object'
      or not (v_entry ? 'slotId')
      or not (v_entry ? 'copyId')
    then
      raise exception 'each assignment needs a slotId and copyId' using errcode = '22023';
    end if;

    v_slot_id := (v_entry ->> 'slotId')::uuid;
    v_copy_id := (v_entry ->> 'copyId')::uuid;

    select deck_id into v_slot_deck_id
    from public.deck_slots
    where id = v_slot_id;

    if v_slot_deck_id is null then
      raise exception 'Deck Slot not found' using errcode = 'P0002';
    end if;

    if v_slot_deck_id <> target_deck_id then
      raise exception 'every Deck Slot must belong to the Deck being assigned';
    end if;

    if v_slot_id = any(v_seen_slots) or v_copy_id = any(v_seen_copies) then
      raise exception 'a Deck Slot or Card Copy appears more than once in one assignment';
    end if;

    v_seen_slots := v_seen_slots || v_slot_id;
    v_seen_copies := v_seen_copies || v_copy_id;

    perform public.deck_slot_assign_internal(v_slot_id, v_copy_id, confirm_conflict);
  end loop;

  return public.deck_detail(target_deck_id);
end;
$$;

comment on function public.assign_deck_slots(uuid, jsonb, boolean) is
  'Assigns several Card Copies to planned Deck Slots atomically; cross-Deck moves require confirmation.';

revoke all on function public.assign_deck_slots(uuid, jsonb, boolean) from public, anon;
grant execute on function public.assign_deck_slots(uuid, jsonb, boolean) to authenticated;

create or replace function public.unassign_deck_slot(
  target_slot_id uuid,
  destination_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deck_id uuid;
  v_copy_id uuid;
  v_copy_location_id uuid;
begin
  select ds.deck_id, ds.copy_id, cc.location_id
  into v_deck_id, v_copy_id, v_copy_location_id
  from public.deck_slots ds
  left join public.card_copies cc on cc.id = ds.copy_id
  where ds.id = target_slot_id;

  if v_deck_id is null then
    raise exception 'Deck Slot not found' using errcode = 'P0002';
  end if;

  if v_copy_id is null then
    raise exception 'the Deck Slot has no assigned Card Copy';
  end if;

  if destination_id is not null then
    if not exists (select 1 from public.locations where id = destination_id) then
      raise exception 'Destination Location not found' using errcode = 'P0002';
    end if;

    -- Leaving the copy in its current Location (the Deck) is also valid; skip the no-op move.
    if v_copy_location_id <> destination_id then
      update public.card_copies
      set location_id = destination_id
      where id = v_copy_id;
    end if;
  end if;

  update public.deck_slots
  set state = 'planned', copy_id = null
  where id = target_slot_id;

  return public.deck_detail(v_deck_id);
end;
$$;

comment on function public.unassign_deck_slot(uuid, uuid) is
  'Releases a Deck Slot; the Card Copy stays where it is or moves to the chosen destination Location.';

revoke all on function public.unassign_deck_slot(uuid, uuid) from public, anon;
grant execute on function public.unassign_deck_slot(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- Deck detail with physical presence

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
  'One Deck with planned and physically present Slots, commanders, counts, overlap, and warnings.';

revoke all on function public.deck_detail(uuid) from public, anon;
grant execute on function public.deck_detail(uuid) to authenticated;
