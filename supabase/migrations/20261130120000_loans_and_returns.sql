-- Loans and returns between Users (GLOSSARY.md, ADR 0001, ADR 0005, ADR 0009).
--
-- Lending records a handover from a Card Copy's Owner to another User. Custody moves to the
-- borrower and the copy moves to a chosen destination Location; ownership never changes. Either
-- party can record the return, which restores the Owner as Custodian and moves the copy to a
-- chosen destination. Every write still goes through the Card Copy triggers, so the ordinary
-- Movement log records one loan or return Movement per copy.
--
-- The database has allowed Loans since the first inventory migration, but until now only raw row
-- writes existed. These functions make the handover and return atomic and validate both parties.

-- ---------------------------------------------------------------- Movements link to a Loan

alter table public.movements
  add column loan_id uuid references public.loans (id) on delete set null;

comment on column public.movements.loan_id is
  'The Loan this Movement belongs to, for the Loan detail history. Null for unrelated Movements.';

create index movements_loan_id_idx
  on public.movements (loan_id, created_at desc);

-- Recreation of the append-only guard with the new column. Deleted Locations and profiles may
-- still clear their foreign-key references; Loan rows are retained, so loan_id never changes.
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
    and new.loan_id is not distinct from old.loan_id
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

-- ---------------------------------------------------------------- Movement writer with Loan

create or replace function public.record_movement(
  target_copy_id uuid,
  target_movement_type public.movement_type,
  from_location uuid,
  to_location uuid,
  from_custodian uuid,
  to_custodian uuid,
  acting_user uuid,
  movement_note text default null,
  target_loan_id uuid default null
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.movements (
    copy_id, movement_type, loan_id,
    from_location_id, from_location_name,
    to_location_id, to_location_name,
    from_custodian_id, from_custodian_name,
    to_custodian_id, to_custodian_name,
    actor_id, note
  )
  values (
    target_copy_id, target_movement_type, target_loan_id,
    from_location, (select name from public.locations where id = from_location),
    to_location, (select name from public.locations where id = to_location),
    from_custodian, (select display_name from public.profiles where id = from_custodian),
    to_custodian, (select display_name from public.profiles where id = to_custodian),
    acting_user, movement_note
  );
$$;

comment on function public.record_movement(uuid, public.movement_type, uuid, uuid, uuid, uuid, uuid, text, uuid) is
  'Writes one Movement with point-in-time Location and Custodian name snapshots and an optional Loan link.';

revoke all on function public.record_movement(uuid, public.movement_type, uuid, uuid, uuid, uuid, uuid, text, uuid)
  from public, anon, authenticated;

drop function public.record_movement(uuid, public.movement_type, uuid, uuid, uuid, uuid, uuid, text);

create or replace function public.card_copies_record_movement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  movement public.movement_type;
  related_loan_id uuid;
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

    -- The Loan functions move the Card Copy before they close the Loan or its item, so the
    -- active Loan is still visible here and the Movement can be linked to it.
    if movement in ('loan', 'return') then
      select l.id
      into related_loan_id
      from public.loan_items li
      join public.loans l on l.id = li.loan_id
      where li.copy_id = new.id
        and l.state = 'active'
      order by l.loaned_at desc
      limit 1;
    end if;

    perform public.record_movement(
      new.id, movement,
      old.location_id, new.location_id,
      old.custodian_id, new.custodian_id,
      actor, null, related_loan_id
    );
  end if;

  return new;
end;
$$;

comment on function public.card_copies_record_movement() is
  'Writes the Movement for every Card Copy creation, move, custody change, archive, and restore, linking loan and return Movements to their Loan.';

revoke all on function public.card_copies_record_movement() from public, anon, authenticated;

-- ---------------------------------------------------------------- Loan reads

create or replace function public.list_loans(filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_state public.loan_state;
  v_role text;
  v_query text;
  v_limit integer;
  v_total bigint;
  v_items jsonb;
begin
  if filters is null or jsonb_typeof(filters) <> 'object' then
    raise exception 'filters must be a JSON object' using errcode = '22023';
  end if;

  v_query := nullif(btrim(coalesce(filters ->> 'q', '')), '');
  v_limit := least(1000, greatest(1, coalesce((filters ->> 'limit')::integer, 500)));
  v_role := coalesce(filters ->> 'role', 'all');

  if v_role not in ('all', 'lent', 'borrowed') then
    raise exception 'role must be all, lent, or borrowed' using errcode = '22023';
  end if;

  v_state := case coalesce(filters ->> 'state', 'active')
    when 'active' then 'active'::public.loan_state
    when 'returned' then 'returned'::public.loan_state
    when 'all' then null
    else null
  end;

  if coalesce(filters ->> 'state', 'active') not in ('active', 'returned', 'all') then
    raise exception 'state must be active, returned, or all' using errcode = '22023';
  end if;

  with matching as materialized (
    select l.*
    from public.loans l
    join public.profiles owner on owner.id = l.owner_id
    join public.profiles custodian on custodian.id = l.custodian_id
    where (v_state is null or l.state = v_state)
      and (
        v_role = 'all'
        or (v_role = 'lent' and l.owner_id = auth.uid())
        or (v_role = 'borrowed' and l.custodian_id = auth.uid())
      )
      and (
        v_query is null
        or coalesce(owner.display_name, '') ilike '%' || v_query || '%'
        or coalesce(custodian.display_name, '') ilike '%' || v_query || '%'
        or exists (
          select 1
          from public.loan_items li
          join public.card_copies cc on cc.id = li.copy_id
          join public.cards c on c.id = cc.card_id
          where li.loan_id = l.id
            and c.name ilike '%' || v_query || '%'
        )
      )
  ),
  ordered as (
    select
      l.loaned_at,
      jsonb_build_object(
        'id', l.id,
        'state', l.state,
        'loanedAt', l.loaned_at,
        'returnedAt', l.returned_at,
        'note', l.note,
        'owner', jsonb_build_object('id', owner.id, 'displayName', owner.display_name),
        'custodian', jsonb_build_object('id', custodian.id, 'displayName', custodian.display_name),
        'itemCount', (
          select count(*) from public.loan_items li where li.loan_id = l.id
        ),
        'outstandingCount', (
          select count(*)
          from public.loan_items li
          where li.loan_id = l.id and li.returned_at is null
        ),
        'items', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'copyId', cc.id,
                'cardName', c.name,
                'setCode', p.set_code,
                'collectorNumber', p.collector_number,
                'returnedAt', li.returned_at
              )
              order by lower(c.name), cc.created_at
            )
            from public.loan_items li
            join public.card_copies cc on cc.id = li.copy_id
            join public.cards c on c.id = cc.card_id
            left join public.printings p on p.id = cc.printing_id
            where li.loan_id = l.id
          ),
          '[]'::jsonb
        )
      ) as item
    from matching l
    join public.profiles owner on owner.id = l.owner_id
    join public.profiles custodian on custodian.id = l.custodian_id
    order by l.loaned_at desc
    limit v_limit
  )
  select
    (select count(*) from matching),
    coalesce((select jsonb_agg(item order by loaned_at desc) from ordered), '[]'::jsonb)
  into v_total, v_items;

  return jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'truncated', v_total > v_limit
  );
end;
$$;

comment on function public.list_loans(jsonb) is
  'Loans with their parties, item counts, and Card summaries; filters by state, the caller''s role, and text.';

revoke all on function public.list_loans(jsonb) from public, anon;
grant execute on function public.list_loans(jsonb) to authenticated;

create or replace function public.loan_detail(target_loan_id uuid)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_detail jsonb;
begin
  if not exists (select 1 from public.loans where id = target_loan_id) then
    return null;
  end if;

  select jsonb_build_object(
    'id', l.id,
    'state', l.state,
    'loanedAt', l.loaned_at,
    'returnedAt', l.returned_at,
    'note', l.note,
    'createdAt', l.created_at,
    'owner', jsonb_build_object('id', owner.id, 'displayName', owner.display_name),
    'custodian', jsonb_build_object('id', custodian.id, 'displayName', custodian.display_name),
    'createdBy', case
      when creator.id is null then null
      else jsonb_build_object('id', creator.id, 'displayName', creator.display_name)
    end,
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'copyId', cc.id,
            'returnedAt', li.returned_at,
            'card', jsonb_build_object('id', c.id, 'name', c.name, 'typeLine', c.type_line),
            'printing', case
              when p.id is null then null
              else jsonb_build_object(
                'id', p.id,
                'setCode', p.set_code,
                'setName', p.set_name,
                'collectorNumber', p.collector_number,
                'rarity', p.rarity,
                'language', p.language
              )
            end,
            'finish', cc.finish,
            'condition', cc.condition,
            'isProxy', cc.is_proxy,
            'location', jsonb_build_object('id', loc.id, 'name', loc.name),
            'custodian', jsonb_build_object(
              'id', current_custodian.id,
              'displayName', current_custodian.display_name
            )
          )
          order by lower(c.name), cc.created_at
        )
        from public.loan_items li
        join public.card_copies cc on cc.id = li.copy_id
        join public.cards c on c.id = cc.card_id
        left join public.printings p on p.id = cc.printing_id
        join public.locations loc on loc.id = cc.location_id
        join public.profiles current_custodian on current_custodian.id = cc.custodian_id
        where li.loan_id = l.id
      ),
      '[]'::jsonb
    ),
    'movements', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', m.id,
            'copyId', m.copy_id,
            'cardName', c.name,
            'movementType', m.movement_type,
            'fromLocationName', m.from_location_name,
            'toLocationName', m.to_location_name,
            'fromCustodianName', m.from_custodian_name,
            'toCustodianName', m.to_custodian_name,
            'actorName', actor.display_name,
            'note', m.note,
            'createdAt', m.created_at
          )
          order by m.created_at desc, m.id
        )
        from public.movements m
        join public.card_copies cc on cc.id = m.copy_id
        join public.cards c on c.id = cc.card_id
        left join public.profiles actor on actor.id = m.actor_id
        where m.loan_id = l.id
      ),
      '[]'::jsonb
    )
  )
  into v_detail
  from public.loans l
  join public.profiles owner on owner.id = l.owner_id
  join public.profiles custodian on custodian.id = l.custodian_id
  left join public.profiles creator on creator.id = l.created_by
  where l.id = target_loan_id;

  return v_detail;
end;
$$;

comment on function public.loan_detail(uuid) is
  'One Loan with its parties, Card Copies, current Locations, and linked Movements.';

revoke all on function public.loan_detail(uuid) from public, anon;
grant execute on function public.loan_detail(uuid) to authenticated;

-- ---------------------------------------------------------------- Lend

create or replace function public.create_loan(
  target_borrower_id uuid,
  target_copy_ids uuid[],
  destination_id uuid,
  note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id uuid := auth.uid();
  v_loan_id uuid;
  v_copy_count integer;
begin
  if v_owner_id is null then
    raise exception 'sign in before recording a Loan' using errcode = '42501';
  end if;

  if target_borrower_id is null or target_borrower_id = v_owner_id then
    raise exception 'choose another User as the borrower';
  end if;

  if not exists (select 1 from public.profiles where id = target_borrower_id) then
    raise exception 'Borrower not found' using errcode = 'P0002';
  end if;

  if destination_id is null
    or not exists (select 1 from public.locations where id = destination_id)
  then
    raise exception 'Destination Location not found' using errcode = 'P0002';
  end if;

  if target_copy_ids is null or cardinality(target_copy_ids) = 0 then
    raise exception 'choose at least one Card Copy to lend' using errcode = '22023';
  end if;

  select count(*) into v_copy_count
  from unnest(target_copy_ids) as chosen(copy_id);

  if v_copy_count <> (select count(distinct copy_id) from unnest(target_copy_ids) as chosen(copy_id)) then
    raise exception 'a Card Copy cannot appear twice in one Loan' using errcode = '22023';
  end if;

  select count(*) into v_copy_count
  from public.card_copies cc
  where cc.id = any(target_copy_ids)
    and cc.owner_id = v_owner_id
    and cc.custodian_id = v_owner_id
    and cc.archived_at is null;

  if v_copy_count <> cardinality(target_copy_ids) then
    raise exception 'only active Card Copies owned by you and currently with you can be lent';
  end if;

  if exists (
    select 1
    from public.loan_items li
    join public.loans l on l.id = li.loan_id
    where li.copy_id = any(target_copy_ids)
      and li.returned_at is null
      and l.state = 'active'
  ) then
    raise exception 'a Card Copy can only be on one active Loan at a time';
  end if;

  insert into public.loans (owner_id, custodian_id, note, created_by)
  values (v_owner_id, target_borrower_id, note, v_owner_id)
  returning id into v_loan_id;

  insert into public.loan_items (loan_id, copy_id)
  select v_loan_id, chosen.copy_id
  from unnest(target_copy_ids) as chosen(copy_id);

  -- The Movement trigger records one loan Movement per Card Copy and links it to this Loan.
  update public.card_copies
  set custodian_id = target_borrower_id,
      location_id = destination_id
  where id = any(target_copy_ids);

  return public.loan_detail(v_loan_id);
end;
$$;

comment on function public.create_loan(uuid, uuid[], uuid, text) is
  'Owner-only handover of active Card Copies to another User; moves Custody and Location and records a Loan Movement for each copy.';

revoke all on function public.create_loan(uuid, uuid[], uuid, text) from public, anon;
grant execute on function public.create_loan(uuid, uuid[], uuid, text) to authenticated;

-- ---------------------------------------------------------------- Return

create or replace function public.return_loan_items(
  target_loan_id uuid,
  target_copy_ids uuid[] default null,
  destination_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan public.loans;
  v_ids uuid[];
  v_selected integer;
begin
  select * into v_loan
  from public.loans
  where id = target_loan_id;

  if not found then
    raise exception 'Loan not found' using errcode = 'P0002';
  end if;

  if auth.uid() is null
    or auth.uid() not in (v_loan.owner_id, v_loan.custodian_id)
  then
    raise exception 'only the Owner or the borrower can record this return' using errcode = '42501';
  end if;

  if v_loan.state <> 'active' then
    raise exception 'this Loan has already been returned';
  end if;

  if destination_id is null
    or not exists (select 1 from public.locations where id = destination_id)
  then
    raise exception 'Destination Location not found' using errcode = 'P0002';
  end if;

  if target_copy_ids is null or cardinality(target_copy_ids) = 0 then
    select array_agg(li.copy_id)
    into v_ids
    from public.loan_items li
    where li.loan_id = target_loan_id
      and li.returned_at is null;
  else
    select array_agg(distinct chosen.copy_id)
    into v_ids
    from unnest(target_copy_ids) as chosen(copy_id);

    if cardinality(v_ids) <> cardinality(target_copy_ids) then
      raise exception 'a Card Copy cannot appear twice in one return' using errcode = '22023';
    end if;
  end if;

  if v_ids is null or cardinality(v_ids) = 0 then
    raise exception 'this Loan has no outstanding Card Copies';
  end if;

  select count(*) into v_selected
  from public.loan_items li
  where li.loan_id = target_loan_id
    and li.copy_id = any(v_ids)
    and li.returned_at is null;

  if v_selected <> cardinality(v_ids) then
    raise exception 'every returned Card Copy must be outstanding on this Loan';
  end if;

  -- Move the copies before closing the Loan items so the Movement trigger can link the returns.
  update public.card_copies
  set custodian_id = v_loan.owner_id,
      location_id = destination_id
  where id = any(v_ids);

  update public.loan_items
  set returned_at = now()
  where loan_id = target_loan_id
    and copy_id = any(v_ids)
    and returned_at is null;

  if not exists (
    select 1
    from public.loan_items
    where loan_id = target_loan_id
      and returned_at is null
  ) then
    update public.loans
    set state = 'returned',
        returned_at = now()
    where id = target_loan_id;
  end if;

  return public.loan_detail(target_loan_id);
end;
$$;

comment on function public.return_loan_items(uuid, uuid[], uuid) is
  'Either party records the return of outstanding Card Copies to a chosen Location; Custody reverts to the Owner and the Loan closes when nothing is left outstanding.';

revoke all on function public.return_loan_items(uuid, uuid[], uuid) from public, anon;
grant execute on function public.return_loan_items(uuid, uuid[], uuid) to authenticated;

-- ---------------------------------------------------------------- Loanable Copies

create or replace function public.list_loanable_copies()
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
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
        'location', jsonb_build_object('id', l.id, 'name', l.name, 'parentId', l.parent_id)
      )
      order by lower(c.name), p.released_at desc nulls last, cc.created_at desc
    ),
    '[]'::jsonb
  )
  from public.card_copies cc
  join public.cards c on c.id = cc.card_id
  left join public.printings p on p.id = cc.printing_id
  join public.locations l on l.id = cc.location_id
  where cc.owner_id = auth.uid()
    and cc.custodian_id = auth.uid()
    and cc.archived_at is null
    and not exists (
      select 1
      from public.loan_items li
      join public.loans loan on loan.id = li.loan_id
      where li.copy_id = cc.id
        and li.returned_at is null
        and loan.state = 'active'
    );
$$;

comment on function public.list_loanable_copies() is
  'Active Card Copies owned by the signed-in User and currently with them, excluding copies already on Loan.';

revoke all on function public.list_loanable_copies() from public, anon;
grant execute on function public.list_loanable_copies() to authenticated;
