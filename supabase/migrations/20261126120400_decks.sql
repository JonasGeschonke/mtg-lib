-- Decks: a Deck is a leaf Location with planned/assigned slots and Commander designations
-- (ADR 0002). Decks are archived rather than deleted (ADR 0005, ADR 0012).

create table public.formats (
  code public.deck_format primary key,
  name text not null unique check (length(btrim(name)) > 0),
  sort_order smallint not null default 0
);

insert into public.formats (code, name, sort_order)
values ('commander', 'Commander', 0);

comment on table public.formats is
  'Supported Deck formats. Code is the deck_format enum so a Deck format cannot fall out of sync.';

create table public.decks (
  id uuid primary key references public.locations (id) on delete restrict,
  format public.deck_format not null default 'commander'
    references public.formats (code) on delete restrict,
  creator_id uuid not null references public.profiles (id) on delete restrict,
  notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.decks is
  'Deck metadata for a Location row. The Location id is the Deck id, so a copy assigned to a Deck points at that Location.';

create table public.deck_slots (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references public.decks (id) on delete restrict,
  card_id uuid not null references public.cards (id) on delete restrict,
  state public.slot_state not null default 'planned',
  copy_id uuid references public.card_copies (id) on delete restrict,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint deck_slots_state_copy check (
    (state = 'planned' and copy_id is null)
    or (state = 'assigned' and copy_id is not null)
  )
);

comment on table public.deck_slots is
  'A planned Card in a Deck, optionally assigned to one specific Card Copy. Assignment must move the copy to the Deck Location and record a Movement; that transaction belongs to the deck-assignment flow.';

-- One physical Card Copy can be assigned to at most one Deck Slot across all Decks.
create unique index deck_slots_one_assignment_per_copy
  on public.deck_slots (copy_id)
  where copy_id is not null;

-- A Commander Deck has one Commander, or two through Partner / Background. Position distinguishes
-- the pair without imposing the pairing rules in the schema.
create table public.deck_commanders (
  deck_id uuid not null references public.decks (id) on delete restrict,
  card_id uuid not null references public.cards (id) on delete restrict,
  position smallint not null check (position between 1 and 2),
  primary key (deck_id, position),
  unique (deck_id, card_id)
);

comment on table public.deck_commanders is
  'Commander designations for a Deck: one Card, or two through Partner / Background, by position.';
