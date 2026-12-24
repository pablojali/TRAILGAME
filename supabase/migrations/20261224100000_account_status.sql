-- Player account status (owner request, 24 December 2026): Regular player, Trail Founder, Trail
-- Supporter.
--
-- 1. profiles.founder: an account created while the beta's founder window is open is a Trail
--    Founder, free and for good. Every account that exists today is one (they played the beta).
-- 2. profiles.packs: the packs bought with real money ('reward-freedom' 1.99 €, 'trail-supporter'
--    5.99 €, which includes Reward Freedom). Written only by the server (service role) once a
--    Google Play purchase is verified; players read their own row as before.
-- 3. account_config.founder_open: the window. Open now; the owner closes it in Trail Studio when the
--    game launches (studio_set_founder_window). Only the service role (Trail Studio, the Edge
--    Functions) runs the Studio's functions.
-- The career-ops function copies founder and packs into the career (GameState.account) on every
-- operation; the client never sets them.

alter table public.profiles
  add column founder boolean not null default false,
  add column packs text[] not null default '{}'
    check (packs <@ array['reward-freedom', 'trail-supporter']::text[]);

create table public.account_config (
  id boolean primary key default true check (id),
  founder_open boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.account_config default values;

alter table public.account_config enable row level security;
revoke all on public.account_config from anon, authenticated;

-- The beta's players so far.
update public.profiles set founder = true;

-- New accounts: founders while the window is open. The client cannot insert profiles, but the
-- trigger also sets the value whatever an insert asks for.
create or replace function public.profiles_set_founder()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.founder := coalesce((select founder_open from public.account_config where id), false);
  return new;
end;
$$;

create trigger profiles_set_founder
before insert on public.profiles
for each row execute function public.profiles_set_founder();

-- Only the server changes founder and packs: a profile update by anyone else keeps them.
create or replace function public.profiles_keep_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.studio_is_service() and current_user not in ('postgres', 'service_role', 'supabase_admin') then
    new.founder := old.founder;
    new.packs := old.packs;
  end if;
  return new;
end;
$$;

create trigger profiles_keep_status
before update on public.profiles
for each row execute function public.profiles_keep_status();

revoke execute on function public.profiles_set_founder() from public, anon, authenticated;
revoke execute on function public.profiles_keep_status() from public, anon, authenticated;

-- Trail Studio: the window and how many players have each status.
create or replace function public.studio_founder_window()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.studio_analytics_check();
  return jsonb_build_object(
    'founderOpen', (select founder_open from public.account_config where id),
    'founders', (select count(*) from public.profiles where founder),
    'supporters', (select count(*) from public.profiles where 'trail-supporter' = any (packs)),
    'rewardFreedom', (select count(*) from public.profiles where 'reward-freedom' = any (packs) and not 'trail-supporter' = any (packs)),
    'accounts', (select count(*) from public.profiles)
  );
end;
$$;

create or replace function public.studio_set_founder_window(p_open boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.studio_analytics_check();
  if p_open is null then
    raise exception 'bad-request' using errcode = '22023';
  end if;
  update public.account_config set founder_open = p_open, updated_at = now() where id;
  return public.studio_founder_window();
end;
$$;

revoke execute on function public.studio_founder_window() from public, anon, authenticated;
revoke execute on function public.studio_set_founder_window(boolean) from public, anon, authenticated;
grant execute on function public.studio_founder_window() to service_role;
grant execute on function public.studio_set_founder_window(boolean) to service_role;

-- A runner's card (20261204100000_runner_card.sql) shows the player's status too: 'founder' and
-- 'supporter' (Trail Supporter), each true or absent.
create or replace function public.runner_card(p_name text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  found_career public.careers;
  found_profile public.profiles;
  npc public.ranking_npcs;
begin
  if auth.uid() is null then
    raise exception 'not-signed-in' using errcode = '42501';
  end if;
  select * into found_career from public.camp_career_of(p_name);
  if found_career.user_id is not null then
    select * into found_profile from public.profiles where id = found_career.user_id;
    return jsonb_build_object(
      'name', found_career.game_state -> 'athlete' ->> 'name',
      'country', found_career.game_state -> 'athlete' ->> 'country',
      'xp', case when jsonb_typeof(found_career.game_state -> 'athlete' -> 'xp') = 'number'
        then (found_career.game_state -> 'athlete' ->> 'xp')::numeric::integer else 0 end,
      'sex', found_career.game_state -> 'athlete' -> 'sex',
      'appearance', found_career.game_state -> 'athlete' -> 'appearance')
      || case when found_profile.founder then '{"founder":true}'::jsonb else '{}'::jsonb end
      || case when 'trail-supporter' = any (found_profile.packs) then '{"supporter":true}'::jsonb else '{}'::jsonb end;
  end if;
  select * into npc from public.ranking_npcs n where lower(btrim(n.name)) = lower(btrim(p_name)) limit 1;
  if found then
    return jsonb_build_object('name', npc.name, 'country', npc.country, 'xp', npc.xp, 'sex', npc.sex);
  end if;
  return null;
end;
$$;
revoke all on function public.runner_card(text) from public, anon;
grant execute on function public.runner_card(text) to authenticated;
