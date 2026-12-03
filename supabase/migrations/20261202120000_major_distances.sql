-- Sunday Major: up to three distances per event (owner request, 2 December 2026: "agregar
-- distancias al evento, 3 distancias, y que se pueda elegir; hay quienes se especializan en
-- distancias cortas").
--
-- Owner decisions (2 December 2026):
-- * Distance × band: every distance has the event's level bands; each pair is its own category
--   (its own grid of `participant_limit` runners and its own classification).
-- * Rewards follow the distance's own race (the course's prizes and points, Major multiplier).
-- * A registered player may change distance while registration is open (until READY opens); the
--   new distance's main list if it has room, else its waiting list. The plan is cleared (the
--   segments differ).
--
-- `major_events.race_ids` holds the distances in order (1 to 3 catalog races); `race_id` stays the
-- first one, so every reader of the single course keeps working. Each category carries its race.

-- 1. The event's distances.
create or replace function public.major_race_ids_valid(ids text[])
returns boolean
language sql
immutable
as $$
  select ids is not null
    and cardinality(ids) between 1 and 3
    and array_position(ids, null) is null
    and (select bool_and(id ~ '^[A-Z]+-[0-9]{3}$') from unnest(ids) id)
    and (select count(distinct id) from unnest(ids) id) = cardinality(ids)
$$;

alter table public.major_events add column race_ids text[];
-- The backfill touches finished and published events, which the guard (and updated_at) would refuse
-- or stamp: both triggers are off for this one statement.
alter table public.major_events disable trigger major_events_guard;
alter table public.major_events disable trigger major_events_set_updated_at;
update public.major_events set race_ids = array[race_id];
alter table public.major_events enable trigger major_events_guard;
alter table public.major_events enable trigger major_events_set_updated_at;
alter table public.major_events alter column race_ids set not null;
alter table public.major_events add constraint major_events_race_ids check (public.major_race_ids_valid(race_ids) and race_ids[1] = race_id);

-- An insert or update that names only `race_id` (one distance) keeps working; `race_id` always
-- follows the first distance.
create or replace function public.major_events_distances()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.race_ids is null or cardinality(new.race_ids) = 0 then new.race_ids := array[new.race_id]; end if;
  elsif new.race_id is distinct from old.race_id and new.race_ids is not distinct from old.race_ids then
    new.race_ids := array[new.race_id];
  end if;
  new.race_id := new.race_ids[1];
  return new;
end;
$$;

create trigger major_events_distances
before insert or update on public.major_events
for each row execute function public.major_events_distances();

-- A published event's distances never change, like its course.
create or replace function public.major_events_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status in ('FINISHED', 'CANCELLED') then
    raise exception 'major event % is % and cannot change', old.id, old.status;
  end if;
  if new.status <> old.status and not public.major_status_allowed(old.status, new.status) then
    raise exception 'major event %: % → % is not allowed', old.id, old.status, new.status;
  end if;
  if old.status <> 'DRAFT' and (
    new.name, new.description, new.race_id, new.race_ids, new.scheduled_start_at, new.registration_open_at, new.ready_open_at,
    new.decision_window_s, new.running_s, new.participant_limit, new.bands_snapshot, new.config_snapshot, new.published_at
  ) is distinct from (
    old.name, old.description, old.race_id, old.race_ids, old.scheduled_start_at, old.registration_open_at, old.ready_open_at,
    old.decision_window_s, old.running_s, old.participant_limit, old.bands_snapshot, old.config_snapshot, old.published_at
  ) then
    raise exception 'major event % is published: only its status can change', old.id;
  end if;
  if old.status in ('RUNNING') and (new.banner_path, new.clips) is distinct from (old.banner_path, old.clips) then
    raise exception 'major event % is running: its media cannot change', old.id;
  end if;
  return new;
end;
$$;

-- 2. Every category runs one distance: distance × band, up to 3 × 12.
alter table public.major_categories add column race_id text;
update public.major_categories c set race_id = e.race_id from public.major_events e where e.id = c.event_id;
alter table public.major_categories alter column race_id set not null;
alter table public.major_categories drop constraint major_categories_idx_check;
alter table public.major_categories add constraint major_categories_idx_check check (idx between 1 and 36);

-- 3. Publishing: one category per distance and band (distance 1's bands first, then distance 2's…).
create or replace function public.major_publish(p_event uuid, p_actor uuid, p_now timestamptz)
returns public.major_events
language plpgsql
security definer
set search_path = public
as $$
declare
  ev public.major_events;
  cfg public.major_config;
  band jsonb;
  d integer;
  i integer;
  n integer;
begin
  select * into ev from public.major_events where id = p_event for update;
  if not found then raise exception 'major event % not found', p_event; end if;
  if ev.status <> 'DRAFT' then raise exception 'major event % is not a draft', p_event; end if;
  select * into cfg from public.major_config where id;
  if ev.scheduled_start_at - make_interval(mins => cfg.ready_minutes) <= p_now then
    raise exception 'major event % starts too soon to be published', p_event;
  end if;
  update public.major_events set
    status = 'SCHEDULED',
    published_at = p_now,
    -- Registration opens N days before the start, or now if that is already past.
    registration_open_at = greatest(p_now, scheduled_start_at - make_interval(days => cfg.registration_open_days)),
    ready_open_at = scheduled_start_at - make_interval(mins => cfg.ready_minutes),
    decision_window_s = cfg.decision_window_s,
    running_s = cfg.running_s,
    participant_limit = cfg.participant_limit,
    bands_snapshot = cfg.bands,
    config_snapshot = jsonb_build_object(
      'startTimeUtc', cfg.start_time_utc, 'registrationOpenDays', cfg.registration_open_days,
      'readyMinutes', cfg.ready_minutes, 'decisionWindowS', cfg.decision_window_s,
      'runningS', cfg.running_s, 'participantLimit', cfg.participant_limit)
  where id = p_event
  returning * into ev;
  n := jsonb_array_length(cfg.bands);
  for d in 1 .. cardinality(ev.race_ids) loop
    for i in 0 .. n - 1 loop
      band := cfg.bands -> i;
      insert into public.major_categories (event_id, idx, name, min_level, max_level, race_id)
      values (p_event, (d - 1) * n + i + 1, band ->> 'name', (band ->> 'min')::integer, (band ->> 'max')::integer, ev.race_ids[d]);
    end loop;
  end loop;
  insert into public.major_log (event_id, actor, kind, detail) values (p_event, p_actor, 'published', jsonb_build_object('distances', to_jsonb(ev.race_ids)));
  return ev;
end;
$$;

-- 4. Registering for a distance (the first one when none is named): the band follows the level.
drop function public.major_register(uuid, uuid, integer, text, text, timestamptz);

create function public.major_register(
  p_event uuid, p_user uuid, p_level integer, p_name text, p_country text, p_now timestamptz, p_race text default null
)
returns public.major_registrations
language plpgsql
security definer
set search_path = public
as $$
declare
  ev public.major_events;
  cat public.major_categories;
  reg public.major_registrations;
  race text;
  taken integer;
begin
  select * into ev from public.major_events where id = p_event for update;
  if not found then raise exception 'major event % not found', p_event; end if;
  if ev.status <> 'REGISTRATION_OPEN' or p_now < ev.registration_open_at or p_now >= ev.ready_open_at then
    raise exception 'major event % registration is closed', p_event;
  end if;
  race := coalesce(p_race, ev.race_id);
  if not race = any (ev.race_ids) then raise exception 'major event % has no distance %', p_event, race; end if;
  select * into cat from public.major_categories
  where event_id = p_event and race_id = race and p_level >= min_level and (max_level is null or p_level <= max_level);
  if not found then raise exception 'major event % has no category for level %', p_event, p_level; end if;
  select * into reg from public.major_registrations where event_id = p_event and user_id = p_user for update;
  if found and reg.status <> 'WITHDRAWN' then raise exception 'major event % already registered', p_event; end if;
  select count(*) into taken from public.major_registrations
  where category_id = cat.id and list = 'main' and status <> 'WITHDRAWN';
  if reg.id is null then
    insert into public.major_registrations (event_id, category_id, user_id, level, runner_name, country, list, registered_at)
    values (p_event, cat.id, p_user, p_level, btrim(p_name), p_country,
            case when taken < ev.participant_limit then 'main' else 'waitlist' end, p_now)
    returning * into reg;
  else
    -- Registering again after withdrawing: a new place in the queue (the level is frozen anew).
    update public.major_registrations set category_id = cat.id, level = p_level, runner_name = btrim(p_name), country = p_country,
      list = case when taken < ev.participant_limit then 'main' else 'waitlist' end,
      status = 'REGISTERED', registered_at = p_now, ready_at = null, withdrawn_at = null, runner_snapshot = null, plan = '{}'::jsonb
    where id = reg.id
    returning * into reg;
  end if;
  insert into public.major_log (event_id, actor, kind, detail)
  values (p_event, p_user, 'registered', jsonb_build_object('category', cat.idx, 'race', race, 'list', reg.list, 'level', p_level));
  return reg;
end;
$$;

-- 5. Changing distance while registration is open: the same band in the other distance, its main
-- list if it has room (else its waiting list, at the back), and the plan cleared. The place left
-- on the old main list goes to the first of its waiting list.
create or replace function public.major_change_distance(p_event uuid, p_user uuid, p_race text, p_now timestamptz)
returns public.major_registrations
language plpgsql
security definer
set search_path = public
as $$
declare
  ev public.major_events;
  reg public.major_registrations;
  cat public.major_categories;
  taken integer;
  was_main boolean;
  old_category uuid;
begin
  select * into ev from public.major_events where id = p_event for update;
  if not found then raise exception 'major event % not found', p_event; end if;
  if ev.status <> 'REGISTRATION_OPEN' or p_now < ev.registration_open_at or p_now >= ev.ready_open_at then
    raise exception 'major event % registration is closed', p_event;
  end if;
  if not p_race = any (ev.race_ids) then raise exception 'major event % has no distance %', p_event, p_race; end if;
  select * into reg from public.major_registrations
  where event_id = p_event and user_id = p_user and status in ('REGISTERED', 'READY')
  for update;
  if not found then raise exception 'major event % not registered', p_event; end if;
  select * into cat from public.major_categories
  where event_id = p_event and race_id = p_race and reg.level >= min_level and (max_level is null or reg.level <= max_level);
  if not found then raise exception 'major event % has no category for level %', p_event, reg.level; end if;
  if cat.id = reg.category_id then return reg; end if;
  was_main := reg.list = 'main';
  old_category := reg.category_id;
  select count(*) into taken from public.major_registrations
  where category_id = cat.id and list = 'main' and status <> 'WITHDRAWN';
  update public.major_registrations set category_id = cat.id,
    list = case when taken < ev.participant_limit then 'main' else 'waitlist' end,
    registered_at = p_now, plan = '{}'::jsonb
  where id = reg.id
  returning * into reg;
  if was_main then
    update public.major_registrations set list = 'main'
    where id = (select id from public.major_registrations
                where category_id = old_category and list = 'waitlist' and status <> 'WITHDRAWN'
                order by registered_at, id limit 1);
  end if;
  insert into public.major_log (event_id, actor, kind, detail)
  values (p_event, p_user, 'distance-changed', jsonb_build_object('race', p_race, 'category', cat.idx, 'list', reg.list));
  return reg;
end;
$$;

-- 6. READY takes the level again: the band follows it, in the player's own distance.
create or replace function public.major_set_ready(p_event uuid, p_user uuid, p_snapshot jsonb, p_now timestamptz, p_level integer default null)
returns public.major_registrations
language plpgsql
security definer
set search_path = public
as $$
declare
  ev public.major_events;
  reg public.major_registrations;
  cat public.major_categories;
  race text;
  taken integer;
begin
  select * into ev from public.major_events where id = p_event for update;
  if not found then raise exception 'major event % not found', p_event; end if;
  if ev.status <> 'REGISTRATION_OPEN' or p_now < ev.ready_open_at or p_now >= ev.scheduled_start_at then
    raise exception 'major event % ready window is closed', p_event;
  end if;
  select * into reg from public.major_registrations
  where event_id = p_event and user_id = p_user and status in ('REGISTERED', 'READY')
  for update;
  if not found then raise exception 'major event % not registered', p_event; end if;
  if p_level is not null then
    select c.race_id into race from public.major_categories c where c.id = reg.category_id;
    select * into cat from public.major_categories
    where event_id = p_event and race_id = race and p_level >= min_level and (max_level is null or p_level <= max_level);
    if not found then raise exception 'major event % has no category for level %', p_event, p_level; end if;
    if cat.id <> reg.category_id then
      -- A new category: a place on its main list if there is room (others than this player).
      select count(*) into taken from public.major_registrations
      where category_id = cat.id and list = 'main' and status <> 'WITHDRAWN' and id <> reg.id;
      update public.major_registrations
      set category_id = cat.id, list = case when taken < ev.participant_limit then 'main' else 'waitlist' end
      where id = reg.id;
      insert into public.major_log (event_id, actor, kind, detail)
      values (p_event, p_user, 'category-changed', jsonb_build_object('level', p_level, 'category', cat.idx));
    end if;
    update public.major_registrations set level = p_level where id = reg.id;
  end if;
  update public.major_registrations set status = 'READY', ready_at = p_now, runner_snapshot = p_snapshot
  where id = reg.id
  returning * into reg;
  return reg;
end;
$$;

-- 7. The start: each category runs its own distance's number of segments.
drop function public.major_start(uuid, integer, jsonb, timestamptz);

create function public.major_start(p_event uuid, p_segments integer, p_states jsonb, p_now timestamptz, p_category_segments jsonb default '{}'::jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  ev public.major_events;
begin
  update public.major_events set status = 'STARTING' where id = p_event and status = 'LOCKED' returning * into ev;
  if not found then return false; end if;
  update public.major_participants p set state = s.value -> 'state'
  from jsonb_array_elements(p_states) s
  where p.id = (s.value ->> 'id')::uuid and p.event_id = p_event;
  update public.major_categories set phase = 'RUNNING', segment = 0,
    segments = coalesce((p_category_segments ->> id::text)::integer, p_segments),
    phase_started_at = ev.scheduled_start_at,
    phase_ends_at = ev.scheduled_start_at + make_interval(secs => ev.running_s),
    version = version + 1
  where event_id = p_event;
  update public.major_events set status = 'RUNNING' where id = p_event;
  insert into public.major_log (event_id, kind, detail) values (p_event, 'started', jsonb_build_object('at', p_now));
  return true;
end;
$$;

revoke all on function public.major_register(uuid, uuid, integer, text, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.major_change_distance(uuid, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.major_start(uuid, integer, jsonb, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.major_events_distances() from public, anon, authenticated;
grant execute on function public.major_register(uuid, uuid, integer, text, text, timestamptz, text) to service_role;
grant execute on function public.major_change_distance(uuid, uuid, text, timestamptz) to service_role;
grant execute on function public.major_start(uuid, integer, jsonb, timestamptz, jsonb) to service_role;
