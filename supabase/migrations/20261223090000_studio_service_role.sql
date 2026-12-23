-- Trail Studio reaches the database with the project's secret key only (owner request,
-- 23 December 2026): no email login in the Studio any more. Its server (Cloudflare Pages project
-- trailgame-studio, studio-server/supabase.ts) calls these functions with SUPABASE_SECRET_KEY in
-- the apikey header, which PostgREST runs as the service role.
--
-- 1. The admin checks accept the service role (the major_admins test stays for a signed-in admin,
--    but no signed-in user can call these functions any more, see 3).
-- 2. studio_service_check(): true for the service role; the Edge Function major-ops asks it to
--    recognise Trail Studio's key without keeping a copy of it.
-- 3. Only the service role may run the Studio's functions: anon and authenticated lose execute.

-- Whether this request runs as the service role (the secret key): the role in the request's claims,
-- which PostgREST sets from the key. Inside a SECURITY DEFINER function current_user is the owner,
-- so the claims are read, not current_user.
create or replace function public.studio_is_service()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
$$;

create or replace function public.studio_analytics_check()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.studio_is_service() then
    return;
  end if;
  if auth.uid() is null or not exists (select 1 from public.major_admins where user_id = auth.uid()) then
    raise exception 'not-admin' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.chat_admin_check()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.studio_is_service() then
    return;
  end if;
  if auth.uid() is null or not public.chat_is_admin(auth.uid()) then
    raise exception 'not-admin' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.studio_service_check()
returns boolean
language sql
stable
set search_path = public
as $$
  select public.studio_is_service()
$$;

-- 3. The secret key only.
revoke execute on function
  public.studio_is_service(),
  public.studio_service_check(),
  public.studio_analytics_check(),
  public.chat_admin_check(),
  public.studio_analytics(),
  public.studio_analytics_player(uuid),
  public.studio_analytics_exclude(uuid, boolean),
  public.chat_admin_reports(),
  public.chat_admin_resolve(bigint, text),
  public.chat_admin_bans(),
  public.chat_admin_unban(text),
  public.chat_admin_words(),
  public.chat_admin_set_words(text[])
from public, anon, authenticated;

grant execute on function
  public.studio_is_service(),
  public.studio_service_check(),
  public.studio_analytics_check(),
  public.chat_admin_check(),
  public.studio_analytics(),
  public.studio_analytics_player(uuid),
  public.studio_analytics_exclude(uuid, boolean),
  public.chat_admin_reports(),
  public.chat_admin_resolve(bigint, text),
  public.chat_admin_bans(),
  public.chat_admin_unban(text),
  public.chat_admin_words(),
  public.chat_admin_set_words(text[])
to service_role;
