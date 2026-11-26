-- Users, profiles, and instance-level settings.
--
-- Supabase Auth owns credentials and account lifecycle. Public data about a User lives in
-- public.profiles, keyed by the auth.users id. The first Administrator is created by the
-- bootstrap command (service role); later role changes go through public.set_user_role().

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  role public.user_role not null default 'member',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'Public profile and instance role for an authenticated User. Credentials stay in auth.users.';

-- Keep a profile for every auth User. The bootstrap/admin Edge Functions use the service role
-- and can update the role afterwards.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'display_name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), '')
    )
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Administrators gate instance settings and account operations through RLS policies and the
-- set_user_role function below.
create or replace function public.is_administrator()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'administrator'
  );
$$;

comment on function public.is_administrator() is
  'True when the current JWT belongs to an Administrator. SECURITY DEFINER avoids recursive RLS.';

-- Singleton instance settings. The public base URL is stored here rather than baked into the
-- Angular build (ADR 0013); QR Labels are built from it (ADR 0006, ADR 0011).
create table public.instance_settings (
  id boolean primary key default true check (id),
  instance_name text not null default 'MTG Library' check (length(btrim(instance_name)) > 0),
  public_base_url text not null default 'http://localhost:4200'
    check (public_base_url ~ '^https?://[^[:space:]]+$'),
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.instance_settings (id) values (true);

comment on table public.instance_settings is
  'Singleton non-secret instance settings such as the instance name and public base URL for QR Labels.';
