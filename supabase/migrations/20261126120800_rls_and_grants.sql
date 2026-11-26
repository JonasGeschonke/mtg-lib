-- Row Level Security and client grants.
--
-- v1 is one trusted instance: every authenticated User can read shared data, any User can edit
-- Locations and Decks, only a Card Copy's Owner can edit it, and only an Administrator can change
-- instance settings or roles (ADR 0005). Catalog writes and privileged account operations use the
-- service role from Edge Functions and therefore bypass RLS.

-- ---------------------------------------------------------------- Roles

create or replace function public.set_user_role(
  target_user_id uuid,
  new_role public.user_role
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  remaining_administrators integer;
begin
  if not public.is_administrator() then
    raise exception 'administrator role required' using errcode = '42501';
  end if;

  if new_role = 'member'
    and exists (
      select 1 from public.profiles
      where id = target_user_id and role = 'administrator'
    )
  then
    select count(*) into remaining_administrators
    from public.profiles
    where role = 'administrator';

    if remaining_administrators <= 1 then
      raise exception 'cannot remove the last Administrator';
    end if;
  end if;

  update public.profiles
  set role = new_role
  where id = target_user_id;

  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
end;
$$;

comment on function public.set_user_role(uuid, public.user_role) is
  'Administrator-only account administration; protects the last Administrator from demotion.';

-- ---------------------------------------------------------------- Enable RLS

alter table public.profiles enable row level security;
alter table public.instance_settings enable row level security;
alter table public.cards enable row level security;
alter table public.card_faces enable row level security;
alter table public.printings enable row level security;
alter table public.catalog_sync_state enable row level security;
alter table public.locations enable row level security;
alter table public.card_copies enable row level security;
alter table public.movements enable row level security;
alter table public.loans enable row level security;
alter table public.loan_items enable row level security;
alter table public.formats enable row level security;
alter table public.decks enable row level security;
alter table public.deck_slots enable row level security;
alter table public.deck_commanders enable row level security;
alter table public.import_batches enable row level security;
alter table public.import_rows enable row level security;

-- ---------------------------------------------------------------- Profiles and settings

create policy "authenticated Users can read profiles"
on public.profiles for select
to authenticated
using (true);

create policy "Users can update their own profile"
on public.profiles for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy "Administrators can update profiles"
on public.profiles for update
to authenticated
using (public.is_administrator())
with check (public.is_administrator());

create policy "authenticated Users can read instance settings"
on public.instance_settings for select
to authenticated
using (true);

create policy "Administrators can update instance settings"
on public.instance_settings for update
to authenticated
using (public.is_administrator())
with check (public.is_administrator());

-- ---------------------------------------------------------------- Catalog

create policy "authenticated Users can read Cards"
on public.cards for select to authenticated using (true);

create policy "authenticated Users can read Card faces"
on public.card_faces for select to authenticated using (true);

create policy "authenticated Users can read Printings"
on public.printings for select to authenticated using (true);

create policy "authenticated Users can read catalog sync state"
on public.catalog_sync_state for select to authenticated using (true);

create policy "Administrators can update catalog sync state"
on public.catalog_sync_state for update
to authenticated
using (public.is_administrator())
with check (public.is_administrator());

-- ---------------------------------------------------------------- Locations and Collection

create policy "authenticated Users can read Locations"
on public.locations for select to authenticated using (true);

create policy "authenticated Users can create Locations"
on public.locations for insert to authenticated with check (true);

create policy "authenticated Users can update Locations"
on public.locations for update to authenticated using (true) with check (true);

create policy "authenticated Users can delete empty Locations"
on public.locations for delete to authenticated using (true);

create policy "authenticated Users can read Card Copies"
on public.card_copies for select to authenticated using (true);

create policy "Users can create their own Card Copies"
on public.card_copies for insert
to authenticated
with check (owner_id = auth.uid() and custodian_id = auth.uid());

create policy "Owners can update Card Copies"
on public.card_copies for update
to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

create policy "authenticated Users can read Movements"
on public.movements for select to authenticated using (true);

create policy "authenticated Users can read Loans"
on public.loans for select to authenticated using (true);

create policy "Owners can create Loans"
on public.loans for insert
to authenticated
with check (owner_id = auth.uid());

create policy "Loan parties can update Loans"
on public.loans for update
to authenticated
using (owner_id = auth.uid() or borrower_id = auth.uid())
with check (owner_id = auth.uid() or borrower_id = auth.uid());

create policy "authenticated Users can read Loan items"
on public.loan_items for select to authenticated using (true);

create policy "Owners can add Loan items"
on public.loan_items for insert
to authenticated
with check (
  exists (
    select 1 from public.loans
    where loans.id = loan_items.loan_id
      and loans.owner_id = auth.uid()
  )
);

create policy "Loan parties can update Loan items"
on public.loan_items for update
to authenticated
using (
  exists (
    select 1 from public.loans
    where loans.id = loan_items.loan_id
      and (loans.owner_id = auth.uid() or loans.borrower_id = auth.uid())
  )
)
with check (
  exists (
    select 1 from public.loans
    where loans.id = loan_items.loan_id
      and (loans.owner_id = auth.uid() or loans.borrower_id = auth.uid())
  )
);

-- ---------------------------------------------------------------- Decks

create policy "authenticated Users can read formats"
on public.formats for select to authenticated using (true);

create policy "authenticated Users can read Decks"
on public.decks for select to authenticated using (true);

create policy "authenticated Users can create Decks"
on public.decks for insert
to authenticated
with check (creator_id = auth.uid());

create policy "authenticated Users can update Decks"
on public.decks for update to authenticated using (true) with check (true);

create policy "authenticated Users can read Deck Slots"
on public.deck_slots for select to authenticated using (true);

create policy "authenticated Users can create Deck Slots"
on public.deck_slots for insert to authenticated with check (true);

create policy "authenticated Users can update Deck Slots"
on public.deck_slots for update to authenticated using (true) with check (true);

create policy "authenticated Users can remove Deck Slots"
on public.deck_slots for delete to authenticated using (true);

create policy "authenticated Users can read Commander designations"
on public.deck_commanders for select to authenticated using (true);

create policy "authenticated Users can create Commander designations"
on public.deck_commanders for insert to authenticated with check (true);

create policy "authenticated Users can update Commander designations"
on public.deck_commanders for update to authenticated using (true) with check (true);

create policy "authenticated Users can remove Commander designations"
on public.deck_commanders for delete to authenticated using (true);

-- ---------------------------------------------------------------- Imports

create policy "authenticated Users can read Import Batches"
on public.import_batches for select to authenticated using (true);

create policy "Users can create their own Import Batches"
on public.import_batches for insert
to authenticated
with check (creator_id = auth.uid());

create policy "Users can update their own Import Batches"
on public.import_batches for update
to authenticated
using (creator_id = auth.uid())
with check (creator_id = auth.uid());

create policy "authenticated Users can read Import Rows"
on public.import_rows for select to authenticated using (true);

create policy "Users can create rows in their own Import Batches"
on public.import_rows for insert
to authenticated
with check (
  exists (
    select 1 from public.import_batches
    where import_batches.id = import_rows.batch_id
      and import_batches.creator_id = auth.uid()
  )
);

create policy "Users can update rows in their own Import Batches"
on public.import_rows for update
to authenticated
using (
  exists (
    select 1 from public.import_batches
    where import_batches.id = import_rows.batch_id
      and import_batches.creator_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.import_batches
    where import_batches.id = import_rows.batch_id
      and import_batches.creator_id = auth.uid()
  )
);

-- ---------------------------------------------------------------- Client grants
--
-- Supabase grants broad table privileges by default. Revoke them explicitly so "no hard delete"
-- is enforced by privileges as well as by triggers, then grant the minimum the app needs.

revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to authenticated;

grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select, update on public.instance_settings to authenticated;

grant select on public.cards to authenticated;
grant select on public.card_faces to authenticated;
grant select on public.printings to authenticated;
grant select, update on public.catalog_sync_state to authenticated;

grant select, insert, update, delete on public.locations to authenticated;

grant select, insert, update on public.card_copies to authenticated;
grant select on public.movements to authenticated;

grant select, insert, update on public.loans to authenticated;
grant select, insert, update on public.loan_items to authenticated;

grant select on public.formats to authenticated;

grant select, insert, update on public.decks to authenticated;
grant select, insert, update, delete on public.deck_slots to authenticated;
grant select, insert, update, delete on public.deck_commanders to authenticated;

grant select, insert, update on public.import_batches to authenticated;
grant select, insert, update on public.import_rows to authenticated;

-- ---------------------------------------------------------------- Function grants

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.locations_validate_parent() from public, anon, authenticated;
revoke all on function public.locations_before_delete() from public, anon, authenticated;
revoke all on function public.decks_validate_insert() from public, anon, authenticated;
revoke all on function public.deck_slots_validate() from public, anon, authenticated;
revoke all on function public.card_copies_validate_update() from public, anon, authenticated;
revoke all on function public.card_copies_record_movement() from public, anon, authenticated;
revoke all on function public.loan_items_validate() from public, anon, authenticated;
revoke all on function public.reject_delete() from public, anon, authenticated;
revoke all on function public.reject_movement_mutation() from public, anon, authenticated;

grant execute on function public.is_administrator() to authenticated;
grant execute on function public.set_user_role(uuid, public.user_role) to authenticated;
