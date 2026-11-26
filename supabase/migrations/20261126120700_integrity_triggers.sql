-- Integrity triggers.
--
-- These rules cannot be expressed as simple constraints: they span rows (leaf Decks, no cycles),
-- need to inspect the acting User (Movement actor), or must update related rows atomically
-- (archiving unassigns Deck Slots). Trigger functions are SECURITY DEFINER so they keep working
-- under RLS; they are not exposed as client-callable operations.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.set_updated_at() is
  'Generic updated_at trigger for tables that expose a last-modified timestamp.';

-- ---------------------------------------------------------------- Locations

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

  if exists (select 1 from public.decks where id = new.parent_id) then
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
  'Rejects self-parenting, cycles, and child Locations under a Deck.';

create trigger locations_validate_parent
before insert or update of parent_id on public.locations
for each row execute function public.locations_validate_parent();

create or replace function public.locations_before_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.decks where id = old.id) then
    raise exception 'a Deck is archived, not deleted';
  end if;

  if exists (select 1 from public.locations where parent_id = old.id) then
    raise exception 'a Location with child Locations cannot be deleted; move them first';
  end if;

  if exists (select 1 from public.card_copies where location_id = old.id) then
    raise exception 'a Location holding Card Copies cannot be deleted; move them first';
  end if;

  return old;
end;
$$;

comment on function public.locations_before_delete() is
  'Guided deletion: only an empty, non-Deck Location can be removed.';

create trigger locations_before_delete
before delete on public.locations
for each row execute function public.locations_before_delete();

-- ---------------------------------------------------------------- Decks

create or replace function public.decks_validate_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.locations where parent_id = new.id) then
    raise exception 'a Deck must be a leaf Location';
  end if;

  return new;
end;
$$;

comment on function public.decks_validate_insert() is
  'Ensures a new Deck Location has no child Locations.';

create trigger decks_validate_insert
before insert on public.decks
for each row execute function public.decks_validate_insert();

create or replace function public.deck_slots_validate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  copy_card_id uuid;
  copy_archived_at timestamptz;
begin
  if exists (select 1 from public.decks where id = new.deck_id and archived_at is not null)
    and not (new.state = 'planned' and new.copy_id is null)
  then
    raise exception 'an archived Deck cannot be changed';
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
  'Prevents assigning archived copies, mismatched Cards, or changes to archived Decks (except unassigning).';

create trigger deck_slots_validate
before insert or update on public.deck_slots
for each row execute function public.deck_slots_validate();

-- ---------------------------------------------------------------- Card Copies

create or replace function public.card_copies_validate_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  active_custodian_id uuid;
begin
  if new.owner_id <> old.owner_id then
    raise exception 'Card Copy ownership cannot change';
  end if;

  select l.custodian_id
  into active_custodian_id
  from public.loan_items li
  join public.loans l on l.id = li.loan_id
  where li.copy_id = new.id
    and li.returned_at is null
    and l.state = 'active'
  limit 1;

  if active_custodian_id is not null then
    if new.archived_at is not null and old.archived_at is null then
      raise exception 'a Card Copy on loan must be returned before it can be archived';
    end if;

    -- Custody moves between the Owner and the custodian as part of lending or returning. The
    -- Location may change with that custody move, but not while the custodian still holds it.
    if new.custodian_id <> old.custodian_id
      and new.custodian_id <> new.owner_id
      and new.custodian_id <> active_custodian_id
    then
      raise exception 'Card Copy custody can only change between its Owner and the active Loan custodian';
    end if;

    if new.location_id <> old.location_id
      and new.custodian_id = old.custodian_id
    then
      raise exception 'a Card Copy on loan cannot be moved until it is returned';
    end if;
  end if;

  if new.archived_at is not null and old.archived_at is null then
    -- Archiving unassigns planned/assigned slots but leaves the Deck Slots themselves in place.
    update public.deck_slots
    set state = 'planned', copy_id = null
    where copy_id = new.id
      and state = 'assigned';
  end if;

  return new;
end;
$$;

comment on function public.card_copies_validate_update() is
  'Keeps ownership immutable, blocks moving or archiving copies on loan, and unassigns Deck Slots on archive.';

create trigger card_copies_validate_update
before update on public.card_copies
for each row execute function public.card_copies_validate_update();

create or replace function public.record_movement(
  target_copy_id uuid,
  target_movement_type public.movement_type,
  from_location uuid,
  to_location uuid,
  from_custodian uuid,
  to_custodian uuid,
  acting_user uuid,
  movement_note text default null
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.movements (
    copy_id, movement_type,
    from_location_id, from_location_name,
    to_location_id, to_location_name,
    from_custodian_id, from_custodian_name,
    to_custodian_id, to_custodian_name,
    actor_id, note
  )
  values (
    target_copy_id, target_movement_type,
    from_location, (select name from public.locations where id = from_location),
    to_location, (select name from public.locations where id = to_location),
    from_custodian, (select display_name from public.profiles where id = from_custodian),
    to_custodian, (select display_name from public.profiles where id = to_custodian),
    acting_user, movement_note
  );
$$;

comment on function public.record_movement(uuid, public.movement_type, uuid, uuid, uuid, uuid, uuid, text) is
  'Writes one Movement with point-in-time Location and Custodian name snapshots.';

create or replace function public.card_copies_record_movement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  movement public.movement_type;
begin
  if tg_op = 'INSERT' then
    perform public.record_movement(
      new.id, 'created', null, new.location_id, null, new.custodian_id, actor
    );

    return new;
  end if;

  if new.archived_at is distinct from old.archived_at then
    movement := case when new.archived_at is null then 'restored' else 'archived' end;

    perform public.record_movement(
      new.id, movement,
      old.location_id, new.location_id,
      old.custodian_id, new.custodian_id,
      actor
    );
  end if;

  if new.location_id <> old.location_id or new.custodian_id <> old.custodian_id then
    if new.custodian_id = new.owner_id and old.custodian_id <> new.owner_id then
      movement := 'return';
    elsif old.custodian_id = old.owner_id and new.custodian_id <> new.owner_id then
      movement := 'loan';
    elsif new.location_id <> old.location_id then
      movement := 'location_change';
    else
      movement := 'custody_change';
    end if;

    perform public.record_movement(
      new.id, movement,
      old.location_id, new.location_id,
      old.custodian_id, new.custodian_id,
      actor
    );
  end if;

  return new;
end;
$$;

comment on function public.card_copies_record_movement() is
  'Writes the Movement for every Card Copy creation, move, custody change, archive, and restore.';

create trigger card_copies_record_movement
after insert or update on public.card_copies
for each row execute function public.card_copies_record_movement();

-- ---------------------------------------------------------------- Loans

create or replace function public.loan_items_validate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  loan_owner_id uuid;
  loan_state public.loan_state;
  copy_owner_id uuid;
  copy_custodian_id uuid;
  copy_archived_at timestamptz;
begin
  select owner_id, state
  into loan_owner_id, loan_state
  from public.loans
  where id = new.loan_id;

  select owner_id, custodian_id, archived_at
  into copy_owner_id, copy_custodian_id, copy_archived_at
  from public.card_copies
  where id = new.copy_id;

  if loan_state <> 'active' then
    raise exception 'Card Copies can only be added to an active Loan';
  end if;

  if copy_owner_id <> loan_owner_id then
    raise exception 'only the Owner of a Card Copy can lend it';
  end if;

  if copy_custodian_id <> loan_owner_id then
    raise exception 'a Card Copy must be with its Owner before it can be lent';
  end if;

  if copy_archived_at is not null then
    raise exception 'an archived Card Copy cannot be lent';
  end if;

  return new;
end;
$$;

comment on function public.loan_items_validate() is
  'Only the Owner can lend a copy that is currently with them, active, and not archived.';

create trigger loan_items_validate
before insert on public.loan_items
for each row execute function public.loan_items_validate();

-- ---------------------------------------------------------------- Append-only tables

create or replace function public.reject_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception '% rows are retained and cannot be deleted', tg_table_name;
end;
$$;

comment on function public.reject_delete() is
  'Table-level backstop for rows that must be retained even for a privileged caller.';

create trigger card_copies_reject_delete
before delete on public.card_copies
for each row execute function public.reject_delete();

create trigger decks_reject_delete
before delete on public.decks
for each row execute function public.reject_delete();

create trigger loans_reject_delete
before delete on public.loans
for each row execute function public.reject_delete();

create trigger loan_items_reject_delete
before delete on public.loan_items
for each row execute function public.reject_delete();

create trigger import_batches_reject_delete
before delete on public.import_batches
for each row execute function public.reject_delete();

create trigger import_rows_reject_delete
before delete on public.import_rows
for each row execute function public.reject_delete();

create or replace function public.reject_movement_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Movement history is append-only';
end;
$$;

comment on function public.reject_movement_mutation() is
  'Backstop that keeps Movement history immutable even for a privileged caller.';

create trigger movements_reject_update
before update on public.movements
for each row execute function public.reject_movement_mutation();

create trigger movements_reject_delete
before delete on public.movements
for each row execute function public.reject_movement_mutation();

-- ---------------------------------------------------------------- updated_at

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger instance_settings_set_updated_at
before update on public.instance_settings
for each row execute function public.set_updated_at();

create trigger cards_set_updated_at
before update on public.cards
for each row execute function public.set_updated_at();

create trigger card_faces_set_updated_at
before update on public.card_faces
for each row execute function public.set_updated_at();

create trigger printings_set_updated_at
before update on public.printings
for each row execute function public.set_updated_at();

create trigger catalog_sync_state_set_updated_at
before update on public.catalog_sync_state
for each row execute function public.set_updated_at();

create trigger locations_set_updated_at
before update on public.locations
for each row execute function public.set_updated_at();

create trigger card_copies_set_updated_at
before update on public.card_copies
for each row execute function public.set_updated_at();

create trigger decks_set_updated_at
before update on public.decks
for each row execute function public.set_updated_at();

create trigger deck_slots_set_updated_at
before update on public.deck_slots
for each row execute function public.set_updated_at();

create trigger loans_set_updated_at
before update on public.loans
for each row execute function public.set_updated_at();

create trigger import_batches_set_updated_at
before update on public.import_batches
for each row execute function public.set_updated_at();

create trigger import_rows_set_updated_at
before update on public.import_rows
for each row execute function public.set_updated_at();
