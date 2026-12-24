-- Registered accounts only (owner, 24 December 2026): a Trail Founder must have signed in with Play
-- Games or an email, not play as an anonymous guest; buying a pack needs one too (a guest's
-- purchase would be lost with the phone). Changes 20261224100000_account_status.sql:
--
-- 1. An account is a founder when it is registered while the founder window is open: at its
--    profile's creation if it is registered already, or when a guest registers (auth.users stops
--    being anonymous) while the window is open.
-- 2. Guests made founders by the first migration are not any more (they become founders if they
--    register while the window is open).
-- 3. account_of(user): the status the career-ops function copies into the career, with whether the
--    account is registered (service role only).

create or replace function public.profiles_set_founder()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.founder := coalesce((select founder_open from public.account_config where id), false)
    and exists (select 1 from auth.users u where u.id = new.id and not coalesce(u.is_anonymous, false));
  return new;
end;
$$;

create or replace function public.auth_user_registered()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce((select founder_open from public.account_config where id), false) then
    update public.profiles set founder = true where id = new.id and not founder;
  end if;
  return new;
end;
$$;

revoke execute on function public.auth_user_registered() from public, anon, authenticated;

create trigger auth_user_registered
after update of is_anonymous on auth.users
for each row
when (old.is_anonymous is distinct from new.is_anonymous and not coalesce(new.is_anonymous, false))
execute function public.auth_user_registered();

update public.profiles p set founder = false
where founder and exists (select 1 from auth.users u where u.id = p.id and coalesce(u.is_anonymous, false));

create or replace function public.account_of(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'founder', p.founder,
    'packs', to_jsonb(p.packs),
    'registered', exists (select 1 from auth.users u where u.id = p.id and not coalesce(u.is_anonymous, false)))
  from public.profiles p
  where p.id = p_user
$$;

revoke execute on function public.account_of(uuid) from public, anon, authenticated;
grant execute on function public.account_of(uuid) to service_role;
