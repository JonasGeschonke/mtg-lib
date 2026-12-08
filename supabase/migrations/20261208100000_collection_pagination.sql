-- Page-aware Collection listing.
--
-- list_collection_copies(filters jsonb) accepts `page` (default 1) and `pageSize` (default 500,
-- clamped to 1..1000) and returns the requested slice together with the full matching total.
-- Page 1 at the default page size returns the same rows as before, so callers that never ask for
-- pages are unaffected. The older `limit` parameter is still honoured as the page size so existing
-- Collection callers keep today's behaviour.
--
-- An invalid or missing page falls back to page 1. A page past the end returns an empty slice and
-- the full total; `truncated` reports whether rows exist after the returned page.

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
  v_page integer;
  v_page_size integer;
  v_offset bigint;
  v_total bigint;
  v_items jsonb;
begin
  if filters is null or jsonb_typeof(filters) <> 'object' then
    raise exception 'filters must be a JSON object' using errcode = '22023';
  end if;

  v_page := case
    when jsonb_typeof(filters -> 'page') = 'number'
      then least(2147483647, greatest(1, trunc((filters ->> 'page')::numeric)))::integer
    else 1
  end;
  v_page_size := least(
    1000,
    greatest(
      1,
      trunc(
        coalesce(
          case
            when jsonb_typeof(filters -> 'pageSize') = 'number'
              then (filters ->> 'pageSize')::numeric
          end,
          case
            when jsonb_typeof(filters -> 'limit') = 'number'
              then (filters ->> 'limit')::numeric
          end,
          500
        )
      )
    )
  )::integer;
  v_offset := (v_page - 1)::bigint * v_page_size;

  v_query := nullif(btrim(coalesce(filters ->> 'q', '')), '');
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
      cc.id,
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
    order by lower(c.name) asc, p.released_at desc nulls last, cc.created_at desc, cc.id asc
    limit v_page_size
    offset v_offset
  )
  select
    (select count(*) from matching),
    coalesce(
      (
        select jsonb_agg(
          item order by sort_name asc, released_at desc nulls last, created_at desc, id asc
        )
        from ordered
      ),
      '[]'::jsonb
    )
  into v_total, v_items;

  return jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'page', v_page,
    'pageSize', v_page_size,
    'truncated', v_total > v_offset + v_page_size
  );
end;
$$;

comment on function public.list_collection_copies(jsonb) is
  'Page-aware list of Card Copies owned by the signed-in User with their Card, Printing, Location, Owner, and Custodian; accepts page/pageSize (page size clamped to 1..1000), defaults to active copies, and supports text, Location subtree, Finish, Condition, language, Proxy, and archived filters.';

revoke all on function public.list_collection_copies(jsonb) from public, anon;
grant execute on function public.list_collection_copies(jsonb) to authenticated;
