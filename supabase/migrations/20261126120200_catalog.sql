-- Scryfall catalog mirror: Cards, Printings, faces, and sync state (ADR 0003).
--
-- Catalog writes are reserved for the sync Edge Function (service role). Authenticated Users
-- only read these rows.

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  oracle_id uuid not null unique,
  name text not null check (length(btrim(name)) > 0),
  mana_cost text,
  mana_value numeric(7, 2) check (mana_value is null or mana_value >= 0),
  type_line text,
  oracle_text text,
  colors text[] not null default '{}' check (colors <@ array['W', 'U', 'B', 'R', 'G']::text[]),
  color_identity text[] not null default '{}'
    check (color_identity <@ array['W', 'U', 'B', 'R', 'G']::text[]),
  keywords text[] not null default '{}',
  legalities jsonb not null default '{}'::jsonb check (jsonb_typeof(legalities) = 'object'),
  game_changer boolean not null default false,
  layout text,
  power text,
  toughness text,
  power_numeric numeric(7, 2),
  toughness_numeric numeric(7, 2),
  loyalty text,
  defense text,
  search_vector tsvector generated always as (
    setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(type_line, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(oracle_text, '')), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.cards is
  'A Magic card as a game object, independent of Printing (GLOSSARY.md: Card).';

-- Multi-face Cards get one row per face so type line, oracle text, and power/toughness can be
-- searched per face. Printing art stays on printings.image_uris.
create table public.card_faces (
  card_id uuid not null references public.cards (id) on delete cascade,
  face_index smallint not null check (face_index >= 0),
  name text not null check (length(btrim(name)) > 0),
  mana_cost text,
  type_line text,
  oracle_text text,
  colors text[] not null default '{}' check (colors <@ array['W', 'U', 'B', 'R', 'G']::text[]),
  color_identity text[] not null default '{}'
    check (color_identity <@ array['W', 'U', 'B', 'R', 'G']::text[]),
  power text,
  toughness text,
  power_numeric numeric(7, 2),
  toughness_numeric numeric(7, 2),
  loyalty text,
  defense text,
  image_uris jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (card_id, face_index)
);

comment on table public.card_faces is
  'Per-face data for multi-face Cards so type, oracle text, and power/toughness can be searched face by face.';

create table public.printings (
  id uuid primary key default gen_random_uuid(),
  scryfall_id uuid not null unique,
  card_id uuid not null references public.cards (id) on delete restrict,
  set_code text not null check (set_code = lower(set_code) and length(set_code) > 0),
  set_name text,
  collector_number text not null check (length(btrim(collector_number)) > 0),
  language text not null default 'en' check (length(language) between 2 and 8),
  rarity text not null check (length(btrim(rarity)) > 0),
  finishes public.card_finish[] not null default array['nonfoil']::public.card_finish[]
    check (cardinality(finishes) > 0),
  released_at date,
  digital boolean not null default false,
  image_uris jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Composite key so card_copies can prove its Printing belongs to its Card.
  unique (id, card_id)
);

comment on table public.printings is
  'A specific release of a Card in a set and language (GLOSSARY.md: Printing).';

-- Singleton state for the daily Scryfall bulk sync.
create table public.catalog_sync_state (
  id boolean primary key default true check (id),
  status text not null default 'idle'
    check (status in ('idle', 'running', 'succeeded', 'failed')),
  started_at timestamptz,
  finished_at timestamptz,
  last_success_at timestamptz,
  source_updated_at timestamptz,
  error text,
  updated_at timestamptz not null default now()
);

insert into public.catalog_sync_state (id) values (true);

comment on table public.catalog_sync_state is
  'Singleton status for the daily Scryfall bulk sync. Edge Functions write it with the service role.';
