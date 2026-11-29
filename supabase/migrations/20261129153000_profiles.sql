-- NBA Edge — auth profiles: email, age/terms, signup trigger (project ref dzikozvlfrvsstkhzkzj)
-- Applied via Supabase GitHub integration on push to main; do not db push from agents.

begin;

-- Align legacy user_id primary key with auth-friendly id (cumulative schema from initial_schema).
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'user_id'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'id'
  ) then
    alter table public.profiles rename column user_id to id;
  end if;
end
$$;

alter table public.profiles
  add column if not exists email text,
  add column if not exists age_confirmed_at timestamptz,
  add column if not exists terms_accepted_at timestamptz;

update public.profiles p
set email = coalesce(nullif(trim(p.email), ''), u.email, '')
from auth.users u
where p.id = u.id
  and (p.email is null or trim(p.email) = '');

update public.profiles
set email = ''
where email is null;

alter table public.profiles
  alter column email set not null;

comment on table public.profiles is
  'Per-user profile: email mirror, age/terms acceptance, and optional UI prefs (my_bookie, settings).';

-- RLS policies may still reference user_id from the initial migration.
drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;

create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using (auth.uid() = id);

create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- No delete policy; profiles are not granted to anon (revoked from public in initial_schema).

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

commit;