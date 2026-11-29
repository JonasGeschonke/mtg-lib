-- Location tree reads, moves, and guided deletion (ADR 0004, ADR 0012).
--
-- A Location may hold Card Copies and child Locations; a Deck is always a leaf. Moving a
-- Location reparents its whole subtree, while moving contents or a subtree's copies updates every
-- affected Card Copy so the existing Movement trigger writes one Movement per copy. Deletion is
-- only allowed once the Location is empty; the guided delete moves its contents and child
-- Locations to a chosen destination first.

-- ---------------------------------------------------------------- Retained Movement references
--
-- Deleting a now-empty Location lets the foreign keys clear its Movement references. The
-- append-only trigger must allow exactly that bookkeeping update while still rejecting every
-- content change. Name snapshots keep the history readable after the id is cleared.

create or replace function public.reject_movement_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE'
    and new.id = old.id
    and new.copy_id = old.copy_id
    and new.movement_type = old.movement_type
    and new.from_location_name is not distinct from old.from_location_name
    and new.to_location_name is not distinct from old.to_location_name
    and new.from_custodian_name is not distinct from old.from_custodian_name
    and new.to_custodian_name is not distinct from old.to_custodian_name
    and new.actor_id is not distinct from old.actor_id
    and new.note is not distinct from old.note
    and new.created_at = old.created_at
    and (
      new.from_location_id is not distinct from old.from_location_id
      or (old.from_location_id is not null and new.from_location_id is null)
    )
    and (
      new.to_location_id is not distinct from old.to_location_id
      or (old.to_location_id is not null and new.to_location_id is null)
    )
    and (
      new.from_custodian_id is not distinct from old.from_custodian_id
      or (old.from_custodian_id is not null and new.from_custodian_id is null)
    )
    and (
      new.to_custodian_id is not distinct from old.to_custodian_id
      or (old.to_custodian_id is not null and new.to_custodian_id is null)
    )
  then
    return new;
  end if;

  raise exception 'Movement history is append-only';
end;
$$;

comment on function public.reject_movement_mutation() is
  'Rejects all Movement changes except the foreign-key cleanup that clears a deleted Location or profile id while keeping its name snapshot.';

-- ---------------------------------------------------------------- Deck leaf rule
--
-- The original schema only treats rows in public.decks as Decks. A Location classified with the
-- 'deck' Location Type is also a leaf so the tree cannot grow under either representation.

create or replace function public.locations_validate_parent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'a Location cannot be its own parent';
  end if;

  if exists (
    select 1
    from public.locations
    where id = new.parent_id
      and location_type = 'deck'
  ) or exists (select 1 from public.decks where id = new.parent_id) then
    raise exception 'a Deck is a leaf Location and cannot contain child Locations';
  end if;

  if exists (
    with recursive ancestors as (
      select id, parent_id
      from public.locations
      where id = new.parent_id
      union all
      select l.id, l.parent_id
      from public.locations l
      join ancestors a on l.id = a.parent_id
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'the Location hierarchy cannot contain a cycle';
  end if;

  return new;
end;
$$;

comment on function public.locations_validate_parent() is
  'Rejects self-parenting, cycles, and child Locations under a Deck or a Location typed as a deck.';

create or replace function public.locations_validate_deck_leaf()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.location_type = 'deck'
    and exists (select 1 from public.locations where parent_id = new.id)
  then
    raise exception 'a Deck is a leaf Location and cannot contain child Locations';
  end if;

  return new;
end;
$$;

comment on function public.locations_validate_deck_leaf() is
  'Stops a Location with child Locations from being classified as a deck.';

create trigger locations_validate_deck_leaf
before insert or update of location_type on public.locations
for each row execute function public.locations_validate_deck_leaf();

-- ---------------------------------------------------------------- Tree helpers

create or replace function public.location_subtree(root_id uuid)
returns setof uuid
language sql
stable
set search_path = public
as $$
  with recursive subtree as (
    select id
    from public.locations
    where id = root_id
    union all
    select child.id
    from public.locations child
    join subtree parent on child.parent_id = parent.id
  )
  select id from subtree;
$$;

comment on function public.location_subtree(uuid) is
  'Every Location id in a Location''s subtree, including the Location itself.';

revoke all on function public.location_subtree(uuid) from public, anon;
grant execute on function public.location_subtree(uuid) to authenticated;

-- ---------------------------------------------------------------- Reads

create or replace function public.list_locations()
returns jsonb
language sql
stable
set search_path = public
as $$
  with recursive subtree_members as (
    select l.id as root_id, l.id as node_id
    from public.locations l
    union all
    select members.root_id, child.id
    from public.locations child
    join subtree_members members on child.parent_id = members.node_id
  ),
  rollup as (
    select
      members.root_id,
      count(cc.id) as subtree_copies,
      count(cc.id) filter (where cc.archived_at is null) as active_subtree_copies,
      count(distinct members.node_id) - 1 as descendant_locations
    from subtree_members members
    left join public.card_copies cc on cc.location_id = members.node_id
    group by members.root_id
  ),
  direct as (
    select
      cc.location_id,
      count(*) as direct_copies,
      count(*) filter (where cc.archived_at is null) as active_direct_copies
    from public.card_copies cc
    group by cc.location_id
  ),
  children as (
    select l.parent_id, count(*) as child_count
    from public.locations l
    where l.parent_id is not null
    group by l.parent_id
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'name', l.name,
        'parentId', l.parent_id,
        'locationType', l.location_type,
        'isDeck', exists (select 1 from public.decks d where d.id = l.id),
        'directCopies', coalesce(d.direct_copies, 0),
        'activeDirectCopies', coalesce(d.active_direct_copies, 0),
        'subtreeCopies', coalesce(r.subtree_copies, 0),
        'activeSubtreeCopies', coalesce(r.active_subtree_copies, 0),
        'childCount', coalesce(c.child_count, 0),
        'descendantLocationCount', coalesce(r.descendant_locations, 0)
      )
      order by lower(l.name), l.id
    ),
    '[]'::jsonb
  )
  from public.locations l
  left join rollup r on r.root_id = l.id
  left join direct d on d.location_id = l.id
  left join children c on c.parent_id = l.id;
$$;

comment on function public.list_locations() is
  'The whole Location tree with direct and subtree Card Copy counts for navigation and roll-ups.';

revoke all on function public.list_locations() from public, anon;
grant execute on function public.list_locations() to authenticated;

create or replace function public.location_detail(target_id uuid)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_detail jsonb;
begin
  if not exists (select 1 from public.locations where id = target_id) then
    return null;
  end if;

  with recursive subtree_members as (
    select l.id as root_id, l.id as node_id, 0 as depth
    from public.locations l
    union all
    select members.root_id, child.id, members.depth + 1
    from public.locations child
    join subtree_members members on child.parent_id = members.node_id
  ),
  rollup as (
    select
      members.root_id,
      count(cc.id) as subtree_copies,
      count(cc.id) filter (where cc.archived_at is null) as active_subtree_copies
    from subtree_members members
    left join public.card_copies cc on cc.location_id = members.node_id
    group by members.root_id
  ),
  breadcrumbs as (
    select l.id, l.name, 0 as depth
    from public.locations l
    where l.id = target_id
    union all
    select parent.id, parent.name, crumb.depth + 1
    from public.locations parent
    join breadcrumbs crumb on parent.id = (
      select l.parent_id from public.locations l where l.id = crumb.id
    )
  )
  select jsonb_build_object(
    'location', jsonb_build_object(
      'id', l.id,
      'name', l.name,
      'parentId', l.parent_id,
      'locationType', l.location_type,
      'isDeck', exists (select 1 from public.decks d where d.id = l.id),
      'createdAt', l.created_at,
      'updatedAt', l.updated_at
    ),
    'breadcrumbs', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('id', id, 'name', name)
          order by depth desc
        )
        from breadcrumbs
      ),
      '[]'::jsonb
    ),
    'counts', jsonb_build_object(
      'directCopies', (
        select count(*) from public.card_copies cc where cc.location_id = target_id
      ),
      'activeDirectCopies', (
        select count(*)
        from public.card_copies cc
        where cc.location_id = target_id and cc.archived_at is null
      ),
      'subtreeCopies', coalesce((select r.subtree_copies from rollup r where r.root_id = target_id), 0),
      'activeSubtreeCopies', coalesce(
        (select r.active_subtree_copies from rollup r where r.root_id = target_id),
        0
      ),
      'childLocations', (
        select count(*) from public.locations child where child.parent_id = target_id
      ),
      'descendantLocations', (
        select count(*) from subtree_members where root_id = target_id and depth > 0
      )
    ),
    'children', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', child.id,
            'name', child.name,
            'parentId', child.parent_id,
            'locationType', child.location_type,
            'isDeck', exists (select 1 from public.decks d where d.id = child.id),
            'directCopies', (
              select count(*) from public.card_copies cc where cc.location_id = child.id
            ),
            'activeDirectCopies', (
              select count(*)
              from public.card_copies cc
              where cc.location_id = child.id and cc.archived_at is null
            ),
            'subtreeCopies', coalesce(
              (select r.subtree_copies from rollup r where r.root_id = child.id),
              0
            ),
            'activeSubtreeCopies', coalesce(
              (select r.active_subtree_copies from rollup r where r.root_id = child.id),
              0
            ),
            'childCount', (
              select count(*) from public.locations grandchild where grandchild.parent_id = child.id
            ),
            'descendantLocationCount', (
              select count(*) - 1
              from public.location_subtree(child.id)
            )
          )
          order by lower(child.name), child.id
        )
        from public.locations child
        where child.parent_id = target_id
      ),
      '[]'::jsonb
    ),
    'descendants', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', descendant.id,
            'name', descendant.name,
            'parentId', descendant.parent_id,
            'locationType', descendant.location_type,
            'isDeck', exists (select 1 from public.decks d where d.id = descendant.id),
            'depth', members.depth,
            'directCopies', (
              select count(*) from public.card_copies cc where cc.location_id = descendant.id
            ),
            'activeDirectCopies', (
              select count(*)
              from public.card_copies cc
              where cc.location_id = descendant.id and cc.archived_at is null
            ),
            'subtreeCopies', coalesce(
              (select r.subtree_copies from rollup r where r.root_id = descendant.id),
              0
            ),
            'activeSubtreeCopies', coalesce(
              (select r.active_subtree_copies from rollup r where r.root_id = descendant.id),
              0
            ),
            'childCount', (
              select count(*)
              from public.locations grandchild
              where grandchild.parent_id = descendant.id
            ),
            'descendantLocationCount', (
              select count(*) - 1 from public.location_subtree(descendant.id)
            )
          )
          order by members.depth, lower(descendant.name), descendant.id
        )
        from subtree_members members
        join public.locations descendant on descendant.id = members.node_id
        where members.root_id = target_id and members.depth > 0
      ),
      '[]'::jsonb
    ),
    'contents', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', cc.id,
            'cardName', c.name,
            'setCode', p.set_code,
            'collectorNumber', p.collector_number,
            'finish', cc.finish,
            'condition', cc.condition,
            'isProxy', cc.is_proxy,
            'archivedAt', cc.archived_at,
            'ownerName', owner.display_name,
            'custodianName', custodian.display_name
          )
          order by lower(c.name), cc.created_at
        )
        from public.card_copies cc
        join public.cards c on c.id = cc.card_id
        left join public.printings p on p.id = cc.printing_id
        join public.profiles owner on owner.id = cc.owner_id
        join public.profiles custodian on custodian.id = cc.custodian_id
        where cc.location_id = target_id
      ),
      '[]'::jsonb
    )
  )
  into v_detail
  from public.locations l
  where l.id = target_id;

  return v_detail;
end;
$$;

comment on function public.location_detail(uuid) is
  'One Location with breadcrumbs, direct contents, child Locations, descendant Locations, and subtree counts.';

revoke all on function public.location_detail(uuid) from public, anon;
grant execute on function public.location_detail(uuid) to authenticated;

-- ---------------------------------------------------------------- Moves

create or replace function public.move_location(target_id uuid, new_parent_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
begin
  if not exists (select 1 from public.locations where id = target_id) then
    raise exception 'Location not found' using errcode = 'P0002';
  end if;

  if new_parent_id is not null
    and not exists (select 1 from public.locations where id = new_parent_id)
  then
    raise exception 'Destination Location not found' using errcode = 'P0002';
  end if;

  -- The validation trigger rejects cycles, Decks as parents, and self-parenting.
  update public.locations
  set parent_id = new_parent_id
  where id = target_id;

  return public.location_detail(target_id);
end;
$$;

comment on function public.move_location(uuid, uuid) is
  'Reparents a Location and its whole subtree; contained Card Copies keep their current Location.';

revoke all on function public.move_location(uuid, uuid) from public, anon;
grant execute on function public.move_location(uuid, uuid) to authenticated;

create or replace function public.move_subtree_copies(target_id uuid, destination_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_moved integer;
begin
  if not exists (select 1 from public.locations where id = target_id) then
    raise exception 'Location not found' using errcode = 'P0002';
  end if;

  if not exists (select 1 from public.locations where id = destination_id) then
    raise exception 'Destination Location not found' using errcode = 'P0002';
  end if;

  if destination_id in (select public.location_subtree(target_id)) then
    raise exception 'Card Copies cannot be moved inside the same Location subtree';
  end if;

  update public.card_copies
  set location_id = destination_id
  where location_id in (select public.location_subtree(target_id));

  get diagnostics v_moved = row_count;

  return jsonb_build_object('movedCopies', v_moved);
end;
$$;

comment on function public.move_subtree_copies(uuid, uuid) is
  'Moves every Card Copy in a Location subtree to the destination; the Movement trigger logs one Movement per copy.';

revoke all on function public.move_subtree_copies(uuid, uuid) from public, anon;
grant execute on function public.move_subtree_copies(uuid, uuid) to authenticated;

create or replace function public.bulk_move_copies(target_copy_ids uuid[], destination_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_moved integer;
begin
  if target_copy_ids is null or cardinality(target_copy_ids) = 0 then
    return jsonb_build_object('movedCopies', 0);
  end if;

  if not exists (select 1 from public.locations where id = destination_id) then
    raise exception 'Destination Location not found' using errcode = 'P0002';
  end if;

  -- RLS still limits this to Card Copies the caller may update.
  update public.card_copies
  set location_id = destination_id
  where id = any(target_copy_ids)
    and location_id <> destination_id;

  get diagnostics v_moved = row_count;

  return jsonb_build_object('movedCopies', v_moved);
end;
$$;

comment on function public.bulk_move_copies(uuid[], uuid) is
  'Moves the selected Card Copies to one destination and logs a Movement for each moved copy.';

revoke all on function public.bulk_move_copies(uuid[], uuid) from public, anon;
grant execute on function public.bulk_move_copies(uuid[], uuid) to authenticated;

create or replace function public.move_location_contents(target_id uuid, destination_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_moved_copies integer;
  v_moved_children integer;
begin
  if not exists (select 1 from public.locations where id = target_id) then
    raise exception 'Location not found' using errcode = 'P0002';
  end if;

  if not exists (select 1 from public.locations where id = destination_id) then
    raise exception 'Destination Location not found' using errcode = 'P0002';
  end if;

  if destination_id = target_id
    or destination_id in (select public.location_subtree(target_id))
  then
    raise exception 'Contents cannot be moved into the same Location subtree';
  end if;

  update public.card_copies
  set location_id = destination_id
  where location_id = target_id;

  get diagnostics v_moved_copies = row_count;

  update public.locations
  set parent_id = destination_id
  where parent_id = target_id;

  get diagnostics v_moved_children = row_count;

  return jsonb_build_object(
    'movedCopies', v_moved_copies,
    'movedChildLocations', v_moved_children
  );
end;
$$;

comment on function public.move_location_contents(uuid, uuid) is
  'Moves a Location''s direct Card Copies and child Locations to a destination, leaving the source empty.';

revoke all on function public.move_location_contents(uuid, uuid) from public, anon;
grant execute on function public.move_location_contents(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- Guided delete

create or replace function public.delete_location(target_id uuid, destination_id uuid default null)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_has_copies boolean;
  v_has_children boolean;
begin
  if not exists (select 1 from public.locations where id = target_id) then
    raise exception 'Location not found' using errcode = 'P0002';
  end if;

  select exists (select 1 from public.card_copies where location_id = target_id),
         exists (select 1 from public.locations where parent_id = target_id)
  into v_has_copies, v_has_children;

  if (v_has_copies or v_has_children) and destination_id is null then
    raise exception 'a non-empty Location cannot be deleted; choose a destination for its contents first';
  end if;

  if v_has_copies or v_has_children then
    perform public.move_location_contents(target_id, destination_id);
  end if;

  -- The Location delete trigger is the final backstop for Decks and non-empty Locations.
  delete from public.locations where id = target_id;

  return jsonb_build_object('deleted', true);
end;
$$;

comment on function public.delete_location(uuid, uuid) is
  'Guided Location deletion: move direct Card Copies and child Locations to the destination, then delete the now-empty Location.';

revoke all on function public.delete_location(uuid, uuid) from public, anon;
grant execute on function public.delete_location(uuid, uuid) to authenticated;
