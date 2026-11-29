-- Archive and restore Card Copies (ADR 0012).
--
-- Archiving keeps the Card Copy row and its Movement history, unassigns its Deck Slots, and hides
-- it from the active Collection list and counts. The archive/restore state change itself is an
-- Owner update of card_copies.archived_at; the existing integrity and Movement triggers already
-- enforce owner-only access through RLS, block archiving a copy on loan, and append archived and
-- restored Movements.
--
-- The Collection list defaults to active copies. Passing {"archived": true} shows archived copies
-- instead so they can be found and restored.

create or replace function public.archive_card_copy(target_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_owner_id uuid;
  v_archived_at timestamptz;
begin
  select owner_id, archived_at
  into v_owner_id, v_archived_at
  from public.card_copies
  where id = target_id;

  if not found then
    raise exception 'Card Copy not found' using errcode = 'P0002';
  end if;

  if v_owner_id <> auth.uid() then
    raise exception 'Only the Owner can archive this Card Copy' using errcode = '42501';
  end if;

  if v_archived_at is null then
    update public.card_copies
    set archived_at = now()
    where id = target_id;
  end if;

  return public.card_copy_detail(target_id);
end;
$$;

comment on function public.archive_card_copy(uuid) is
  'Owner-only archive of one Card Copy with a database timestamp; the triggers unassign Deck Slots, block loans, and append the archived Movement.';

revoke all on function public.archive_card_copy(uuid) from public, anon;
grant execute on function public.archive_card_copy(uuid) to authenticated;

create or replace function public.restore_card_copy(target_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_owner_id uuid;
  v_archived_at timestamptz;
begin
  select owner_id, archived_at
  into v_owner_id, v_archived_at
  from public.card_copies
  where id = target_id;

  if not found then
    raise exception 'Card Copy not found' using errcode = 'P0002';
  end if;

  if v_owner_id <> auth.uid() then
    raise exception 'Only the Owner can restore this Card Copy' using errcode = '42501';
  end if;

  if v_archived_at is not null then
    update public.card_copies
    set archived_at = null
    where id = target_id;
  end if;

  return public.card_copy_detail(target_id);
end;
$$;

comment on function public.restore_card_copy(uuid) is
  'Owner-only restore of one archived Card Copy; the trigger appends the restored Movement and Movement history is retained.';

revoke all on function public.restore_card_copy(uuid) from public, anon;
grant execute on function public.restore_card_copy(uuid) to authenticated;

create or replace function public.list_collection_copies(filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_query text;
  v_locations uuid[];
  v_finishes public.card_finish[];
  v_conditions public.card_condition[];
  v_languages text[];
  v_proxy boolean;
  v_archived boolean;
  v_limit integer;
  v_total bigint;
  v_items jsonb;
begin
  if filters is null or jsonb_typeof(filters) <> 'object' then
    raise exception 'filters must be a JSON object' using errcode = '22023';
  end if;

  v_query := nullif(btrim(coalesce(filters ->> 'q', '')), '');
  v_limit := least(1000, greatest(1, coalesce((filters ->> 'limit')::integer, 500)));
  v_proxy := case filters ->> 'proxy'
    when 'true' then true
    when 'false' then false
    else null
  end;
  v_archived := case filters ->> 'archived'
    when 'true' then true
    when 'false' then false
    else null
  end;

  if jsonb_typeof(filters -> 'locations') = 'array' then
    select array_agg(entry.value::uuid)
    into v_locations
    from jsonb_array_elements_text(filters -> 'locations') as entry(value);
  end if;

  if jsonb_typeof(filters -> 'finishes') = 'array' then
    select array_agg(lower(entry.value)::public.card_finish)
    into v_finishes
    from jsonb_array_elements_text(filters -> 'finishes') as entry(value);
  end if;

  if jsonb_typeof(filters -> 'conditions') = 'array' then
    select array_agg(entry.value::public.card_condition)
    into v_conditions
    from jsonb_array_elements_text(filters -> 'conditions') as entry(value);
  end if;

  if jsonb_typeof(filters -> 'languages') = 'array' then
    select array_agg(lower(entry.value))
    into v_languages
    from jsonb_array_elements_text(filters -> 'languages') as entry(value);
  end if;

  with recursive location_scope as (
    select l.id
    from public.locations l
    where v_locations is not null
      and l.id = any(v_locations)
    union
    select child.id
    from public.locations child
    join location_scope parent on child.parent_id = parent.id
  ),
  matching as materialized (
    select cc.*
    from public.card_copies cc
    where cc.owner_id = auth.uid()
      and (cc.archived_at is not null) = coalesce(v_archived, false)
      and (v_locations is null or cc.location_id in (select id from location_scope))
      and (v_finishes is null or cc.finish = any(v_finishes))
      and (v_conditions is null or cc.condition = any(v_conditions))
      and (v_languages is null or lower(cc.language) = any(v_languages))
      and (v_proxy is null or cc.is_proxy = v_proxy)
      and (
        v_query is null
        or exists (
          select 1
          from public.cards c
          where c.id = cc.card_id
            and (
              c.name ilike '%' || v_query || '%'
              or coalesce(c.type_line, '') ilike '%' || v_query || '%'
              or coalesce(c.oracle_text, '') ilike '%' || v_query || '%'
            )
        )
        or exists (
          select 1
          from public.printings p
          where p.id = cc.printing_id
            and (
              coalesce(p.set_name, '') ilike '%' || v_query || '%'
              or p.set_code ilike '%' || v_query || '%'
            )
        )
      )
  ),
  ordered as (
    select
      lower(c.name) as sort_name,
      p.released_at,
      cc.created_at,
      jsonb_build_object(
        'id', cc.id,
        'finish', cc.finish,
        'condition', cc.condition,
        'language', cc.language,
        'isProxy', cc.is_proxy,
        'purchasePrice', cc.purchase_price,
        'purchaseCurrency', cc.purchase_currency,
        'notes', cc.notes,
        'createdAt', cc.created_at,
        'archivedAt', cc.archived_at,
        'card', jsonb_build_object(
          'id', c.id,
          'oracleId', c.oracle_id,
          'name', c.name,
          'manaCost', c.mana_cost,
          'manaValue', c.mana_value,
          'typeLine', c.type_line,
          'oracleText', c.oracle_text,
          'colors', c.colors,
          'colorIdentity', c.color_identity,
          'keywords', c.keywords
        ),
        'printing', case
          when p.id is null then null
          else jsonb_build_object(
            'id', p.id,
            'setCode', p.set_code,
            'setName', p.set_name,
            'collectorNumber', p.collector_number,
            'language', p.language,
            'rarity', p.rarity,
            'finishes', p.finishes,
            'releasedAt', p.released_at,
            'imageUris', coalesce(
              p.image_uris,
              (
                select cf.image_uris
                from public.card_faces cf
                where cf.card_id = c.id and cf.image_uris is not null
                order by cf.face_index
                limit 1
              )
            )
          )
        end,
        'location', jsonb_build_object(
          'id', l.id,
          'name', l.name,
          'parentId', l.parent_id
        ),
        'owner', jsonb_build_object(
          'id', owner.id,
          'displayName', owner.display_name
        ),
        'custodian', jsonb_build_object(
          'id', custodian.id,
          'displayName', custodian.display_name
        )
      ) as item
    from matching cc
    join public.cards c on c.id = cc.card_id
    left join public.printings p on p.id = cc.printing_id
    join public.locations l on l.id = cc.location_id
    join public.profiles owner on owner.id = cc.owner_id
    join public.profiles custodian on custodian.id = cc.custodian_id
    order by lower(c.name) asc, p.released_at desc nulls last, cc.created_at desc
    limit v_limit
  )
  select
    (select count(*) from matching),
    coalesce(
      (
        select jsonb_agg(item order by sort_name asc, released_at desc nulls last, created_at desc)
        from ordered
      ),
      '[]'::jsonb
    )
  into v_total, v_items;

  return jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'truncated', v_total > v_limit
  );
end;
$$;

comment on function public.list_collection_copies(jsonb) is
  'Card Copies owned by the signed-in User with their Card, Printing, Location, Owner, and Custodian; defaults to active copies and supports text, Location subtree, Finish, Condition, language, Proxy, and archived filters.';

revoke all on function public.list_collection_copies(jsonb) from public, anon;
grant execute on function public.list_collection_copies(jsonb) to authenticated;
