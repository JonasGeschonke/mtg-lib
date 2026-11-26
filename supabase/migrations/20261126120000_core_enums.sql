-- Core enum types for the v1 schema.
--
-- Enums keep invalid state out of the database. Values are intentionally narrow for v1;
-- adding a value later is a forward-only migration.

create type public.card_finish as enum ('nonfoil', 'foil', 'etched');

-- Condition grades use the MTG industry shorthand from GLOSSARY.md.
create type public.card_condition as enum ('NM', 'LP', 'MP', 'HP', 'DMG');

-- A Location may carry an optional classification. A Deck location can use 'deck'.
create type public.location_type as enum ('case', 'binder', 'box', 'deck', 'other');

-- v1 only ships Commander; other formats can be added without reshaping decks.
create type public.deck_format as enum ('commander');

-- A Deck Slot is either a plan or assigned to a specific Card Copy.
create type public.slot_state as enum ('planned', 'assigned');

-- Movement rows describe why a Card Copy's Location or Custodian changed.
create type public.movement_type as enum (
  'created',
  'location_change',
  'custody_change',
  'loan',
  'return',
  'archived',
  'restored'
);

create type public.loan_state as enum ('active', 'returned');

-- Administrators are Users; membership is recorded on their profile.
create type public.user_role as enum ('administrator', 'member');

create type public.import_status as enum ('pending', 'reviewing', 'applied', 'failed');

create type public.import_row_status as enum ('pending', 'imported', 'skipped', 'unresolved', 'error');
