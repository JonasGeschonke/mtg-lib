-- Catalog search performance.
--
-- The browser now owns the broad filtering, sorting, and facet work (see
-- src/app/core/catalog/catalog-index.ts) and only asks `search_catalog()` for the Card details
-- of a single page. This migration keeps that RPC fast and adds the pieces the browser index
-- needs:
--
--   * a stored `commander_legal` flag so the browser can select a plain boolean column instead
--     of pulling whole legalities objects;
--   * an `ids` filter so the details request touches only the visible page;
--   * the same `includeFacets` switch the browser uses to skip facet aggregation entirely;
--   * Colourless (`C`) colour-identity filtering, which the facet chips already offer.
--
-- The original contract is unchanged: all filtering happens against the mirrored catalog and no
-- Scryfall search endpoint is used (ADR 0003).
--
-- `scope` separates the two surfaces:
--   catalog    - every Card in the mirror. Collection filters are optional card-level ownership
--                constraints (owned/unowned) or copy-level filters.
--   collection - only Cards with at least one active Card Copy owned by the signed-in User.
--
-- Collection filters always apply to the caller's own Card Copies. Archived copies never count.

-- ---------------------------------------------------------------- Indexes

-- Commander legality is asked for on almost every search and the browser index selects it for
-- every Card, so keep it as a stored boolean rather than reaching into JSON on each row.
alter table public.cards
  add column commander_legal boolean
  generated always as (coalesce(legalities ->> 'commander', '') = 'legal') stored;

comment on column public.cards.commander_legal is
  'True when the Card is legal in Commander; stored for cheap filtering and browser indexing.';

create index cards_commander_legal_idx on public.cards (commander_legal);

-- ---------------------------------------------------------------- Search

create or replace function public.search_catalog(filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_scope text := coalesce(filters ->> 'scope', 'catalog');
  v_ids uuid[];
  v_query_text text;
  v_query tsquery;
  v_type_line text;
  v_colors text[];
  v_mana_min numeric;
  v_mana_max numeric;
  v_sets text[];
  v_rarities text[];
  v_commander_legal boolean;
  v_keywords text[];
  v_power_min numeric;
  v_power_max numeric;
  v_power_text text;
  v_toughness_min numeric;
  v_toughness_max numeric;
  v_toughness_text text;
  v_owned boolean;
  v_locations uuid[];
  v_finishes public.card_finish[];
  v_conditions public.card_condition[];
  v_languages text[];
  v_proxy boolean;
  v_sort text := coalesce(filters ->> 'sort', 'name');
  v_direction text;
  v_page integer := greatest(1, coalesce((filters ->> 'page')::integer, 1));
  v_page_size integer := least(100, greatest(1, coalesce((filters ->> 'pageSize')::integer, 25)));
  v_offset bigint;
  v_include_facets boolean := true;
  v_total bigint;
  v_items jsonb;
  v_facets jsonb := '{}'::jsonb;
begin
  if filters is null or jsonb_typeof(filters) <> 'object' then
    raise exception 'filters must be a JSON object' using errcode = '22023';
  end if;

  if v_scope not in ('catalog', 'collection') then
    v_scope := 'catalog';
  end if;

  if v_sort not in ('name', 'mana_value', 'color', 'rarity', 'release_date') then
    v_sort := 'name';
  end if;

  v_direction := coalesce(
    filters ->> 'direction',
    case when v_sort in ('rarity', 'release_date') then 'desc' else 'asc' end
  );
  if v_direction not in ('asc', 'desc') then
    v_direction := 'asc';
  end if;

  v_query_text := nullif(btrim(coalesce(filters ->> 'q', '')), '');
  if v_query_text is not null then
    v_query := websearch_to_tsquery('english', v_query_text);
  end if;

  v_type_line := nullif(btrim(coalesce(filters ->> 'typeLine', '')), '');
  v_power_text := nullif(btrim(coalesce(filters ->> 'powerText', '')), '');
  v_toughness_text := nullif(btrim(coalesce(filters ->> 'toughnessText', '')), '');

  v_mana_min := nullif(filters ->> 'manaValueMin', '')::numeric;
  v_mana_max := nullif(filters ->> 'manaValueMax', '')::numeric;
  v_power_min := nullif(filters ->> 'powerMin', '')::numeric;
  v_power_max := nullif(filters ->> 'powerMax', '')::numeric;
  v_toughness_min := nullif(filters ->> 'toughnessMin', '')::numeric;
  v_toughness_max := nullif(filters ->> 'toughnessMax', '')::numeric;

  v_commander_legal := case filters ->> 'commanderLegal'
    when 'true' then true
    when 'false' then false
    else null
  end;
  v_proxy := case filters ->> 'proxy'
    when 'true' then true
    when 'false' then false
    else null
  end;
  v_owned := case filters ->> 'owned'
    when 'true' then true
    when 'false' then false
    else null
  end;
  v_include_facets := case
    when filters ? 'includeFacets' then coalesce((filters ->> 'includeFacets')::boolean, true)
    else true
  end;

  if jsonb_typeof(filters -> 'ids') = 'array' then
    select array_agg(entry.value::uuid)
    into v_ids
    from jsonb_array_elements_text(filters -> 'ids') as entry(value);
  end if;

  if jsonb_typeof(filters -> 'colors') = 'array' then
    select array_agg(upper(entry.value))
    into v_colors
    from jsonb_array_elements_text(filters -> 'colors') as entry(value);
  end if;

  if jsonb_typeof(filters -> 'sets') = 'array' then
    select array_agg(lower(entry.value))
    into v_sets
    from jsonb_array_elements_text(filters -> 'sets') as entry(value);
  end if;

  if jsonb_typeof(filters -> 'rarities') = 'array' then
    select array_agg(lower(entry.value))
    into v_rarities
    from jsonb_array_elements_text(filters -> 'rarities') as entry(value);
  end if;

  if jsonb_typeof(filters -> 'keywords') = 'array' then
    select array_agg(entry.value)
    into v_keywords
    from jsonb_array_elements_text(filters -> 'keywords') as entry(value);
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

  if jsonb_typeof(filters -> 'locations') = 'array' then
    select array_agg(entry.value::uuid)
    into v_locations
    from jsonb_array_elements_text(filters -> 'locations') as entry(value);
  end if;

  v_offset := (v_page - 1)::bigint * v_page_size;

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
  matching_copies as materialized (
    select
      cc.card_id,
      cc.location_id,
      cc.finish,
      cc.condition,
      cc.language,
      cc.is_proxy
    from public.card_copies cc
    where cc.archived_at is null
      and cc.owner_id = auth.uid()
      and (
        v_locations is null
        or cc.location_id in (select id from location_scope)
      )
      and (v_finishes is null or cc.finish = any(v_finishes))
      and (v_conditions is null or cc.condition = any(v_conditions))
      and (v_languages is null or lower(cc.language) = any(v_languages))
      and (v_proxy is null or cc.is_proxy = v_proxy)
  ),
  filtered as materialized (
    select
      c.*,
      stats.rarity_rank,
      stats.latest_release
    from public.cards c
    left join lateral (
      select
        max(p.released_at) as latest_release,
        max(
          case p.rarity
            when 'mythic' then 4
            when 'rare' then 3
            when 'uncommon' then 2
            when 'common' then 1
            else 0
          end
        ) as rarity_rank
      from public.printings p
      where p.card_id = c.id
    ) stats on true
    where (v_ids is null or c.id = any(v_ids))
      and (
        v_query is null
        or c.search_vector @@ v_query
        or exists (
          select 1
          from public.card_faces cf
          where cf.card_id = c.id
            and to_tsvector(
              'english',
              coalesce(cf.name, '') || ' ' ||
              coalesce(cf.type_line, '') || ' ' ||
              coalesce(cf.oracle_text, '')
            ) @@ v_query
        )
      )
      and (
        v_type_line is null
        or position(lower(v_type_line) in lower(coalesce(c.type_line, ''))) > 0
        or exists (
          select 1
          from public.card_faces cf
          where cf.card_id = c.id
            and position(lower(v_type_line) in lower(coalesce(cf.type_line, ''))) > 0
        )
      )
      and (
        v_colors is null
        or (
          v_colors = array['C']::text[]
          and cardinality(c.color_identity) = 0
        )
        or (
          not ('C' = any(v_colors))
          and c.color_identity @> v_colors
        )
      )
      and (v_mana_min is null or c.mana_value >= v_mana_min)
      and (v_mana_max is null or c.mana_value <= v_mana_max)
      and (
        v_sets is null
        or exists (
          select 1 from public.printings p
          where p.card_id = c.id and p.set_code = any(v_sets)
        )
      )
      and (
        v_rarities is null
        or exists (
          select 1 from public.printings p
          where p.card_id = c.id and lower(p.rarity) = any(v_rarities)
        )
      )
      and (v_commander_legal is null or v_commander_legal = c.commander_legal)
      and (v_keywords is null or c.keywords && v_keywords)
      and (
        (v_power_min is null and v_power_max is null)
        or (
          c.power_numeric is not null
          and (v_power_min is null or c.power_numeric >= v_power_min)
          and (v_power_max is null or c.power_numeric <= v_power_max)
        )
        or exists (
          select 1 from public.card_faces cf
          where cf.card_id = c.id
            and cf.power_numeric is not null
            and (v_power_min is null or cf.power_numeric >= v_power_min)
            and (v_power_max is null or cf.power_numeric <= v_power_max)
        )
      )
      and (
        v_power_text is null
        or lower(c.power) = lower(v_power_text)
        or exists (
          select 1 from public.card_faces cf
          where cf.card_id = c.id and lower(cf.power) = lower(v_power_text)
        )
      )
      and (
        (v_toughness_min is null and v_toughness_max is null)
        or (
          c.toughness_numeric is not null
          and (v_toughness_min is null or c.toughness_numeric >= v_toughness_min)
          and (v_toughness_max is null or c.toughness_numeric <= v_toughness_max)
        )
        or exists (
          select 1 from public.card_faces cf
          where cf.card_id = c.id
            and cf.toughness_numeric is not null
            and (v_toughness_min is null or cf.toughness_numeric >= v_toughness_min)
            and (v_toughness_max is null or cf.toughness_numeric <= v_toughness_max)
        )
      )
      and (
        v_toughness_text is null
        or lower(c.toughness) = lower(v_toughness_text)
        or exists (
          select 1 from public.card_faces cf
          where cf.card_id = c.id and lower(cf.toughness) = lower(v_toughness_text)
        )
      )
      and (
        v_scope <> 'collection'
        or exists (select 1 from matching_copies mc where mc.card_id = c.id)
      )
      and (
        v_owned is null
        or v_owned = exists (select 1 from matching_copies mc where mc.card_id = c.id)
      )
  ),
  page as (
    select
      f.*,
      row_number() over (
        order by
          case when v_sort = 'name' and v_direction = 'asc' then lower(f.name) end asc nulls last,
          case when v_sort = 'name' and v_direction = 'desc' then lower(f.name) end desc nulls last,
          case when v_sort = 'mana_value' and v_direction = 'asc' then f.mana_value end asc nulls last,
          case when v_sort = 'mana_value' and v_direction = 'desc' then f.mana_value end desc nulls last,
          case when v_sort = 'color' and v_direction = 'asc' then array_to_string(f.color_identity, '') end asc nulls last,
          case when v_sort = 'color' and v_direction = 'desc' then array_to_string(f.color_identity, '') end desc nulls last,
          case when v_sort = 'rarity' and v_direction = 'asc' then f.rarity_rank end asc nulls last,
          case when v_sort = 'rarity' and v_direction = 'desc' then f.rarity_rank end desc nulls last,
          case when v_sort = 'release_date' and v_direction = 'asc' then f.latest_release end asc nulls last,
          case when v_sort = 'release_date' and v_direction = 'desc' then f.latest_release end desc nulls last,
          lower(f.name) asc,
          f.id asc
      ) as ord
    from filtered f
    order by ord
    limit v_page_size
    offset v_offset
  )
  select
    (select count(*) from filtered),
    coalesce(
      (
        select jsonb_agg(item order by page.ord)
        from page
        left join lateral (
          select p.*
          from public.printings p
          where p.card_id = page.id
          order by
            coalesce(v_sets is not null and p.set_code = any(v_sets), false) desc,
            p.released_at desc nulls last,
            p.set_code asc,
            p.collector_number asc
          limit 1
        ) p on true
        cross join lateral (
          select jsonb_build_object(
            'card', jsonb_build_object(
              'id', page.id,
              'oracleId', page.oracle_id,
              'name', page.name,
              'manaCost', page.mana_cost,
              'manaValue', page.mana_value,
              'typeLine', page.type_line,
              'oracleText', page.oracle_text,
              'colors', page.colors,
              'colorIdentity', page.color_identity,
              'keywords', page.keywords,
              'legalities', page.legalities,
              'gameChanger', page.game_changer,
              'layout', page.layout,
              'power', page.power,
              'toughness', page.toughness,
              'loyalty', page.loyalty,
              'defense', page.defense
            ),
            'printing', case
              when p.id is null then null
              else jsonb_build_object(
                'id', p.id,
                'scryfallId', p.scryfall_id,
                'setCode', p.set_code,
                'setName', p.set_name,
                'collectorNumber', p.collector_number,
                'language', p.language,
                'rarity', p.rarity,
                'finishes', p.finishes,
                'releasedAt', p.released_at,
                'digital', p.digital,
                'imageUris', coalesce(
                  p.image_uris,
                  (
                    select cf.image_uris
                    from public.card_faces cf
                    where cf.card_id = page.id and cf.image_uris is not null
                    order by cf.face_index
                    limit 1
                  )
                )
              )
            end,
            'faces', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object(
                    'faceIndex', cf.face_index,
                    'name', cf.name,
                    'manaCost', cf.mana_cost,
                    'typeLine', cf.type_line,
                    'oracleText', cf.oracle_text,
                    'colors', cf.colors,
                    'colorIdentity', cf.color_identity,
                    'power', cf.power,
                    'toughness', cf.toughness,
                    'loyalty', cf.loyalty,
                    'defense', cf.defense,
                    'imageUris', cf.image_uris
                  )
                  order by cf.face_index
                )
                from public.card_faces cf
                where cf.card_id = page.id
              ),
              '[]'::jsonb
            ),
            'ownedCopies', (
              select count(*)
              from public.card_copies cc
              where cc.card_id = page.id
                and cc.owner_id = auth.uid()
                and cc.archived_at is null
            ),
            'matchingCopies', (
              select count(*)
              from matching_copies mc
              where mc.card_id = page.id
            )
          ) as item
        ) built
      ),
      '[]'::jsonb
    ),
    case
      when v_include_facets then (
        select jsonb_build_object(
      'sets', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object('value', s.set_code, 'label', s.set_name, 'count', s.card_count)
            order by s.card_count desc, s.set_code
          )
          from (
            select
              p.set_code,
              min(p.set_name) as set_name,
              count(distinct f.id) as card_count
            from filtered f
            join public.printings p on p.card_id = f.id
            group by p.set_code
            order by card_count desc, p.set_code
            limit 30
          ) s
        ),
        '[]'::jsonb
      ),
      'rarities', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object('value', r.rarity, 'label', r.rarity, 'count', r.card_count)
            order by r.card_count desc, r.rarity
          )
          from (
            select p.rarity, count(distinct f.id) as card_count
            from filtered f
            join public.printings p on p.card_id = f.id
            group by p.rarity
          ) r
        ),
        '[]'::jsonb
      ),
      'colors', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object('value', color.value, 'label', color.value, 'count', color.card_count)
            order by color.value
          )
          from (
            select
              identity.color as value,
              count(*) as card_count
            from filtered f
            cross join lateral unnest(
              case
                when cardinality(f.color_identity) = 0 then array['C']::text[]
                else f.color_identity
              end
            ) as identity(color)
            group by identity.color
          ) color
        ),
        '[]'::jsonb
      ),
      'keywords', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object('value', k.keyword, 'label', k.keyword, 'count', k.card_count)
            order by k.card_count desc, k.keyword
          )
          from (
            select
              keyword.value as keyword,
              count(*) as card_count
            from filtered f
            cross join lateral unnest(f.keywords) as keyword(value)
            group by keyword.value
            order by card_count desc, keyword.value
            limit 30
          ) k
        ),
        '[]'::jsonb
      ),
      'finishes', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object('value', fc.finish, 'label', fc.finish, 'count', fc.card_count)
            order by fc.card_count desc, fc.finish
          )
          from (
            select mc.finish::text as finish, count(distinct f.id) as card_count
            from matching_copies mc
            join filtered f on f.id = mc.card_id
            where mc.finish is not null
            group by mc.finish
          ) fc
        ),
        '[]'::jsonb
      ),
      'conditions', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object('value', cd.condition, 'label', cd.condition, 'count', cd.card_count)
            order by cd.card_count desc, cd.condition
          )
          from (
            select mc.condition::text as condition, count(distinct f.id) as card_count
            from matching_copies mc
            join filtered f on f.id = mc.card_id
            where mc.condition is not null
            group by mc.condition
          ) cd
        ),
        '[]'::jsonb
      ),
      'languages', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object('value', lg.language, 'label', lg.language, 'count', lg.card_count)
            order by lg.card_count desc, lg.language
          )
          from (
            select lower(mc.language) as language, count(distinct f.id) as card_count
            from matching_copies mc
            join filtered f on f.id = mc.card_id
            where mc.language is not null
            group by lower(mc.language)
          ) lg
        ),
        '[]'::jsonb
      ),
      'locations', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object('value', lc.id, 'label', lc.name, 'count', lc.card_count)
            order by lc.card_count desc, lc.name
          )
          from (
            select
              l.id,
              l.name,
              count(distinct f.id) as card_count
            from matching_copies mc
            join filtered f on f.id = mc.card_id
            join public.locations l on l.id = mc.location_id
            group by l.id, l.name
            order by card_count desc, l.name
            limit 30
          ) lc
        ),
        '[]'::jsonb
      )
    )
      )
      else '{}'::jsonb
    end
  into v_total, v_items, v_facets;


  return jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'page', v_page,
    'pageSize', v_page_size,
    'facets', v_facets
  );
end;
$$;

comment on function public.search_catalog(jsonb) is
  'Paginated local catalog/Collection search with facets. scope=catalog searches every Card; scope=collection limits results to the signed-in User''s active Card Copies.';

revoke all on function public.search_catalog(jsonb) from public, anon;
grant execute on function public.search_catalog(jsonb) to authenticated, service_role;
