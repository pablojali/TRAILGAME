-- Analysis in Trail Studio (owner request, 14 December 2026): who plays, how often, for how long and
-- what happened in their careers (runner name, account, races with their seeds, Majors), with
-- accounts the owner leaves out of the figures (testers, the owner).
--
-- The game sends one row per session (each time the game is opened): its random id, the platform
-- (web or android), the build, and the active seconds (game shown and the player interacting in the
-- last 3 minutes). Players can turn it off in Settings (on their device). Nobody reads or writes the
-- tables directly: the game writes through analytics_track, Trail Studio reads through
-- studio_analytics* (administrators in major_admins only; the database checks it).

-- 1. Tables.
create table public.analytics_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  active_s integer not null default 0 check (active_s >= 0),
  platform text not null check (platform in ('web', 'android')),
  build text not null default '' check (length(build) <= 40)
);
create index analytics_sessions_user on public.analytics_sessions (user_id, started_at);
create index analytics_sessions_started on public.analytics_sessions (started_at);
alter table public.analytics_sessions enable row level security;
revoke all on public.analytics_sessions from public, anon, authenticated;

-- Accounts left out of every figure (and whose games stop sending sessions).
create table public.analytics_excluded (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.analytics_excluded enable row level security;
revoke all on public.analytics_excluded from public, anon, authenticated;

-- 2. The game: one call when it opens and about once a minute while it is played. Returns false
--    when the account is left out (the game stops sending). The active time only grows, and never
--    past the session's age (plus a minute of slack).
create function public.analytics_track(p_session uuid, p_active_s integer, p_platform text, p_build text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  row public.analytics_sessions;
begin
  if auth.uid() is null then
    raise exception 'not-signed-in' using errcode = '42501';
  end if;
  if p_session is null or p_platform not in ('web', 'android') then
    raise exception 'bad-session' using errcode = '22023';
  end if;
  if exists (select 1 from public.analytics_excluded where user_id = auth.uid()) then
    return false;
  end if;
  select * into row from public.analytics_sessions where id = p_session;
  if not found then
    insert into public.analytics_sessions (id, user_id, active_s, platform, build)
    values (p_session, auth.uid(), 0, p_platform, left(coalesce(p_build, ''), 40))
    on conflict (id) do nothing;
    return true;
  end if;
  if row.user_id <> auth.uid() then
    raise exception 'bad-session' using errcode = '22023';
  end if;
  -- At most one update every 20 seconds.
  if row.seen_at > now() - interval '20 seconds' then
    return true;
  end if;
  update public.analytics_sessions
  set seen_at = now(),
      active_s = greatest(active_s, least(greatest(coalesce(p_active_s, 0), 0), extract(epoch from now() - started_at)::integer + 60))
  where id = p_session;
  return true;
end;
$$;
revoke all on function public.analytics_track(uuid, integer, text, text) from public, anon;
grant execute on function public.analytics_track(uuid, integer, text, text) to authenticated;

-- 3. Trail Studio.
create function public.studio_analytics_check()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (select 1 from public.major_admins where user_id = auth.uid()) then
    raise exception 'not-admin' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.studio_analytics_check() from public, anon, authenticated;

-- Every figure of the Analysis page, without the accounts left out (days are UTC days).
-- Volatile: it builds two temporary tables for the transaction.
create function public.studio_analytics()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'utc')::date;
  result jsonb;
begin
  perform public.studio_analytics_check();

  create temp table if not exists pg_temp.an_players (user_id uuid primary key, career_id uuid, name text, country text, xp numeric,
    coins integer, email text, anonymous boolean, created_at timestamptz, updated_at timestamptz, excluded boolean) on commit drop;
  truncate pg_temp.an_players;
  insert into pg_temp.an_players
  select c.user_id, c.id, c.game_state -> 'athlete' ->> 'name', c.game_state -> 'athlete' ->> 'country',
         coalesce((c.game_state -> 'athlete' ->> 'xp')::numeric, 0), coalesce((c.game_state ->> 'coins')::numeric, 0)::integer,
         u.email, coalesce(u.is_anonymous, true), c.created_at, c.updated_at,
         exists (select 1 from public.analytics_excluded x where x.user_id = c.user_id)
  from public.careers c join auth.users u on u.id = c.user_id;

  -- Each player's active days: game operations and sessions.
  create temp table if not exists pg_temp.an_days (user_id uuid, day date, primary key (user_id, day)) on commit drop;
  truncate pg_temp.an_days;
  insert into pg_temp.an_days
  select distinct user_id, (created_at at time zone 'utc')::date from public.career_operations
  union
  select distinct user_id, (started_at at time zone 'utc')::date from public.analytics_sessions;
  delete from pg_temp.an_days d using pg_temp.an_players p where p.user_id = d.user_id and p.excluded;
  delete from pg_temp.an_days d where not exists (select 1 from pg_temp.an_players p where p.user_id = d.user_id);

  with
  players as (select * from pg_temp.an_players where not excluded),
  sessions as (select s.* from public.analytics_sessions s join players p on p.user_id = s.user_id),
  ops as (select o.* from public.career_operations o join players p on p.user_id = o.user_id),
  first_day as (select user_id, (created_at at time zone 'utc')::date as day from players),
  retention as (
    select
      count(*) filter (where f.day < today) as base_back,
      count(*) filter (where f.day < today and exists (select 1 from pg_temp.an_days d where d.user_id = f.user_id and d.day > f.day)) as back,
      count(*) filter (where f.day + 1 <= today) as base_1,
      count(*) filter (where f.day + 1 <= today and exists (select 1 from pg_temp.an_days d where d.user_id = f.user_id and d.day = f.day + 1)) as d1,
      count(*) filter (where f.day + 7 <= today) as base_7,
      count(*) filter (where f.day + 7 <= today and exists (select 1 from pg_temp.an_days d where d.user_id = f.user_id and d.day = f.day + 7)) as d7,
      count(*) filter (where f.day + 30 <= today) as base_30,
      count(*) filter (where f.day + 30 <= today and exists (select 1 from pg_temp.an_days d where d.user_id = f.user_id and d.day = f.day + 30)) as d30
    from first_day f
  ),
  played as (select active_s from sessions where active_s > 0),
  days as (select generate_series(today - 13, today, interval '1 day')::date as day),
  finished as (
    select e.race_id, e.entry_data -> 'result' as r
    from public.race_entries e join players p on p.career_id = e.career_id
    where e.status = 'finished' and e.entry_data ? 'result'
  )
  select jsonb_build_object(
    'updatedAt', now(),
    'totals', jsonb_build_object(
      'players', (select count(*) from players),
      'linked', (select count(*) from players where not anonymous),
      'newToday', (select count(*) from players where (created_at at time zone 'utc')::date = today),
      'new7', (select count(*) from players where created_at > now() - interval '7 days'),
      'visits', (select count(*) from sessions),
      'visitsToday', (select count(*) from sessions where (started_at at time zone 'utc')::date = today),
      'visits7', (select count(*) from sessions where started_at > now() - interval '7 days'),
      'activeToday', (select count(*) from pg_temp.an_days where day = today),
      'active7', (select count(distinct user_id) from pg_temp.an_days where day > today - 7),
      'playingNow', (select count(distinct p.user_id) from players p
        where exists (select 1 from sessions s where s.user_id = p.user_id and s.seen_at > now() - interval '5 minutes')
           or exists (select 1 from public.runner_presence r where r.user_id = p.user_id and r.seen_at > now() - interval '5 minutes')),
      'android', (select count(distinct user_id) from sessions where platform = 'android')
    ),
    'retention', (select to_jsonb(retention) from retention),
    'returnVisits7', (select count(*) from sessions s join first_day f on f.user_id = s.user_id
      where s.started_at > now() - interval '7 days' and (s.started_at at time zone 'utc')::date > f.day),
    'playTime', jsonb_build_object(
      'totalS', (select coalesce(sum(active_s), 0) from played),
      'sessions', (select count(*) from played),
      'medianS', (select coalesce(percentile_cont(0.5) within group (order by active_s), 0) from played),
      'players', (select count(distinct user_id) from sessions where active_s > 0),
      'buckets', jsonb_build_array(
        (select count(*) from played where active_s < 300),
        (select count(*) from played where active_s >= 300 and active_s < 900),
        (select count(*) from played where active_s >= 900 and active_s < 1800),
        (select count(*) from played where active_s >= 1800 and active_s < 3600),
        (select count(*) from played where active_s >= 3600))
    ),
    'days', (select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'visits', (select count(*) from sessions s where (s.started_at at time zone 'utc')::date = d.day),
        'players', (select count(*) from pg_temp.an_days a where a.day = d.day),
        'newPlayers', (select count(*) from players p where (p.created_at at time zone 'utc')::date = d.day),
        'trainings', (select count(*) from ops o where o.kind = 'train' and (o.created_at at time zone 'utc')::date = d.day),
        'races', (select count(*) from ops o where o.kind = 'race-start' and (o.created_at at time zone 'utc')::date = d.day)
      ) order by d.day) from days d),
    'actions', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (select kind, count(*) n from ops group by kind) k),
    'platforms', (select coalesce(jsonb_object_agg(platform, n), '{}'::jsonb) from (select platform, count(*) n from sessions group by platform) k),
    'races', (select coalesce(jsonb_agg(jsonb_build_object(
        'raceId', race_id, 'finished', n, 'avgPosition', avg_pos, 'avgField', avg_field, 'best', best,
        'wins', wins, 'avgTimeS', avg_time, 'injured', injured) order by race_id), '[]'::jsonb)
      from (select race_id, count(*) n,
              round(avg((r ->> 'position')::numeric), 1) avg_pos, round(avg((r ->> 'fieldSize')::numeric), 1) avg_field,
              min((r ->> 'position')::integer) best, count(*) filter (where (r ->> 'position') = '1') wins,
              round(avg((r ->> 'timeS')::numeric)) avg_time, count(*) filter (where (r ->> 'injured') = 'true') injured
            from finished group by race_id) x),
    'entries', jsonb_build_object(
      'pending', (select count(*) from public.race_entries e join players p on p.career_id = e.career_id where e.status = 'pending'),
      'finished', (select count(*) from finished)),
    'equipment', (select coalesce(jsonb_agg(jsonb_build_object('itemId', item_id, 'players', n) order by n desc, item_id), '[]'::jsonb)
      from (select o.item_id, count(*) n from public.owned_equipment o join players p on p.career_id = o.career_id group by o.item_id) x),
    'majors', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'name', e.name, 'status', e.status, 'startAt', e.scheduled_start_at,
        'registered', (select count(*) from public.major_registrations g join players p on p.user_id = g.user_id where g.event_id = e.id),
        'ready', (select count(*) from public.major_registrations g join players p on p.user_id = g.user_id where g.event_id = e.id and g.ready_at is not null),
        'withdrawn', (select count(*) from public.major_registrations g join players p on p.user_id = g.user_id where g.event_id = e.id and g.status = 'WITHDRAWN'),
        'finishers', (select count(*) from public.major_results r join public.major_participants m on m.id = r.participant_id
          join players p on p.user_id = m.user_id where r.event_id = e.id and m.kind = 'PLAYER'),
        'bestPosition', (select min(r.position) from public.major_results r join public.major_participants m on m.id = r.participant_id
          join players p on p.user_id = m.user_id where r.event_id = e.id and m.kind = 'PLAYER')
      ) order by e.scheduled_start_at desc), '[]'::jsonb)
      from (select * from public.major_events order by scheduled_start_at desc limit 12) e),
    'players', (select coalesce(jsonb_agg(x order by x.last_seen desc nulls last), '[]'::jsonb) from (
      select p.user_id as id, p.name, p.country, p.xp, p.coins, p.email, p.anonymous, p.excluded, p.created_at,
        greatest(p.updated_at,
          (select max(seen_at) from public.analytics_sessions s where s.user_id = p.user_id),
          (select seen_at from public.runner_presence r where r.user_id = p.user_id)) as last_seen,
        (select count(*) from public.analytics_sessions s where s.user_id = p.user_id) as visits,
        (select coalesce(sum(active_s), 0) from public.analytics_sessions s where s.user_id = p.user_id) as active_s,
        (select count(distinct (created_at at time zone 'utc')::date) from public.career_operations o where o.user_id = p.user_id) as days,
        (select count(*) from public.career_operations o where o.user_id = p.user_id and o.kind = 'train') as trainings,
        (select count(*) from public.race_entries e where e.career_id = p.career_id and e.status = 'finished') as races,
        (select platform from public.analytics_sessions s where s.user_id = p.user_id order by started_at desc limit 1) as platform
      from pg_temp.an_players p
      order by last_seen desc nulls last limit 300) x)
  ) into result;
  return result;
end;
$$;
revoke all on function public.studio_analytics() from public, anon;
grant execute on function public.studio_analytics() to authenticated;

-- One player in detail: the career's state, every race entry (the engine's inputs and result; the
-- seeds are raceId|entryId|enteredAt for the day's form and raceId|entryId|startedAt for the field),
-- their Majors, the latest actions and sessions.
create function public.studio_analytics_player(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  career public.careers;
begin
  perform public.studio_analytics_check();
  select * into career from public.careers where user_id = p_user;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'athlete', career.game_state -> 'athlete',
    'coins', career.game_state -> 'coins',
    'premiumCoins', career.game_state -> 'premiumCoins',
    'week', career.game_state -> 'week' -> 'number',
    'activeRace', career.game_state -> 'activeRace',
    'equipment', (select coalesce(jsonb_agg(item_id order by acquired_at), '[]'::jsonb) from public.owned_equipment where career_id = career.id),
    'entries', (select coalesce(jsonb_agg(jsonb_build_object('entryId', entry_id, 'raceId', race_id, 'status', status, 'createdAt', created_at,
        'entry', entry_data) order by created_at desc), '[]'::jsonb) from public.race_entries where career_id = career.id),
    'majors', (select coalesce(jsonb_agg(jsonb_build_object('event', e.name, 'startAt', e.scheduled_start_at, 'status', g.status,
        'category', c.name, 'raceId', c.race_id, 'level', g.level,
        'position', (select r.position from public.major_results r join public.major_participants m on m.id = r.participant_id
          where m.registration_id = g.id limit 1),
        'timeS', (select r.time_s from public.major_results r join public.major_participants m on m.id = r.participant_id
          where m.registration_id = g.id limit 1)) order by e.scheduled_start_at desc), '[]'::jsonb)
      from public.major_registrations g join public.major_events e on e.id = g.event_id
      left join public.major_categories c on c.id = g.category_id where g.user_id = p_user),
    'actions', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'at', created_at) order by created_at desc), '[]'::jsonb)
      from (select kind, created_at from public.career_operations where user_id = p_user order by created_at desc limit 100) o),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('startedAt', started_at, 'seenAt', seen_at, 'activeS', active_s,
        'platform', platform, 'build', build) order by started_at desc), '[]'::jsonb)
      from (select * from public.analytics_sessions where user_id = p_user order by started_at desc limit 30) s)
  );
end;
$$;
revoke all on function public.studio_analytics_player(uuid) from public, anon;
grant execute on function public.studio_analytics_player(uuid) to authenticated;

-- Leaving an account out of the figures, or counting it again.
create function public.studio_analytics_exclude(p_user uuid, p_out boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.studio_analytics_check();
  if p_out then
    insert into public.analytics_excluded (user_id) values (p_user) on conflict do nothing;
  else
    delete from public.analytics_excluded where user_id = p_user;
  end if;
  return p_out;
end;
$$;
revoke all on function public.studio_analytics_exclude(uuid, boolean) from public, anon;
grant execute on function public.studio_analytics_exclude(uuid, boolean) to authenticated;
