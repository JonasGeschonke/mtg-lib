-- Inventory: the Location tree, Card Copies, the append-only Movement log, and Loans.
--
-- A Card Copy always has exactly one Owner, one Custodian, and one current Location. Ownership
-- never changes through lending or deck use (ADR 0001, ADR 0005, ADR 0009).

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  parent_id uuid references public.locations (id) on delete restrict,
  location_type public.location_type,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.locations is
  'A physical place that holds Card Copies and child Locations; a Deck is a leaf Location (ADR 0002, ADR 0004).';

create table public.card_copies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete restrict,
  custodian_id uuid not null references public.profiles (id) on delete restrict,
  location_id uuid not null references public.locations (id) on delete restrict,
  card_id uuid not null references public.cards (id) on delete restrict,
  printing_id uuid,
  finish public.card_finish,
  condition public.card_condition,
  language text check (language is null or length(language) between 2 and 8),
  is_proxy boolean not null default false,
  purchase_price numeric(12, 2),
  purchase_currency text,
  notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint card_copies_printing_matches_card
    foreign key (printing_id, card_id)
    references public.printings (id, card_id)
    on delete restrict,
  constraint card_copies_finish_condition
    check (
      (is_proxy and finish is null and condition is null)
      or (not is_proxy and finish is not null and condition is not null)
    ),
  constraint card_copies_purchase_price
    check (purchase_price is null or purchase_price >= 0),
  constraint card_copies_purchase_currency
    check (purchase_currency is null or purchase_currency ~ '^[A-Z]{3}$'),
  constraint card_copies_price_currency_pair
    check ((purchase_price is null) = (purchase_currency is null))
);

comment on table public.card_copies is
  'One physical item in a Collection. Archived, never hard-deleted (ADR 0012).';

comment on column public.card_copies.purchase_currency is
  'ISO 4217 code paired with purchase_price; value is raw purchase data, not a valuation.';

-- Append-only audit trail. The trigger functions in the following migration create rows; clients
-- may only read this table. Location and display-name snapshots keep the history meaningful even
-- if an empty Location is later deleted or a profile name changes.
create table public.movements (
  id uuid primary key default gen_random_uuid(),
  copy_id uuid not null references public.card_copies (id) on delete restrict,
  movement_type public.movement_type not null,
  from_location_id uuid references public.locations (id) on delete set null,
  from_location_name text,
  to_location_id uuid references public.locations (id) on delete set null,
  to_location_name text,
  from_custodian_id uuid references public.profiles (id) on delete set null,
  from_custodian_name text,
  to_custodian_id uuid references public.profiles (id) on delete set null,
  to_custodian_name text,
  actor_id uuid references public.profiles (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

comment on table public.movements is
  'Append-only log of every Location and Custody change (ADR 0009). Rows are never updated or deleted; name snapshots retain context after a Location is removed.';

comment on column public.movements.from_location_name is
  'Location name at the time of the Movement, retained if the Location row is later deleted.';

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete restrict,
  custodian_id uuid not null references public.profiles (id) on delete restrict,
  state public.loan_state not null default 'active',
  loaned_at timestamptz not null default now(),
  returned_at timestamptz,
  note text,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint loans_distinct_users check (owner_id <> custodian_id),
  constraint loans_returned_at_state check (
    (state = 'active' and returned_at is null)
    or (state = 'returned' and returned_at is not null)
  )
);

comment on table public.loans is
  'A handover of Card Copies from their Owner to another User. Loans never chain (GLOSSARY.md); a return restores Custody in the same transaction.';

create table public.loan_items (
  loan_id uuid not null references public.loans (id) on delete restrict,
  copy_id uuid not null references public.card_copies (id) on delete restrict,
  returned_at timestamptz,
  primary key (loan_id, copy_id)
);

comment on table public.loan_items is
  'The Card Copies covered by one Loan. A partial unique index allows only one open Loan per copy.';

-- A copy can be on at most one open Loan at a time.
create unique index loan_items_one_open_loan_per_copy
  on public.loan_items (copy_id)
  where returned_at is null;
