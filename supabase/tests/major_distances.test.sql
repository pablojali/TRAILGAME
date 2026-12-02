-- Checks for the Major distances (20261202120000_major_distances.sql): an event with up to three
-- distances, one category per distance and band, registering for a distance, changing distance
-- while registration is open (with the place left on the main list promoted), READY keeping the
-- distance, the lock per category, and each category's number of segments at the start.
\set ON_ERROR_STOP on

update public.major_config set participant_limit = 2,
  bands = '[{"name":"Banda 1","min":1,"max":8},{"name":"Banda 2","min":9,"max":null}]';

insert into auth.users (id)
select ('00000000-0000-0000-0000-0000000000' || lpad(to_hex(n), 2, '0'))::uuid from generate_series(1, 9) n;

create function pg_temp.u(n integer) returns uuid language sql as $$
  select ('00000000-0000-0000-0000-0000000000' || lpad(to_hex(n), 2, '0'))::uuid
$$;

-- An event named by its course only keeps one distance.
insert into public.major_events (id, name, race_id, scheduled_start_at)
values ('00000000-0000-0000-0000-00000000d000', 'Old style', 'RACE-002', now() + interval '2 days');
select pg_temp.expect((select race_ids = array['RACE-002'] from public.major_events where id = '00000000-0000-0000-0000-00000000d000'), 'one course: one distance');

-- Three distances: the course follows the first.
insert into public.major_events (id, name, race_id, race_ids, scheduled_start_at)
values ('00000000-0000-0000-0000-00000000d001', 'Major', 'RACE-001', array['RACE-002', 'RACE-005', 'RACE-009'], now() + interval '2 days');
select pg_temp.expect((select race_id = 'RACE-002' from public.major_events where id = '00000000-0000-0000-0000-00000000d001'), 'the course is the first distance');
select pg_temp.expect_error($$insert into public.major_events (name, race_id, race_ids, scheduled_start_at) values ('x', 'RACE-002', array['RACE-002', 'RACE-002'], now() + interval '2 days')$$, 'a distance appears once');
select pg_temp.expect_error($$insert into public.major_events (name, race_id, race_ids, scheduled_start_at) values ('x', 'RACE-002', array['RACE-001', 'RACE-002', 'RACE-003', 'RACE-004'], now() + interval '2 days')$$, 'at most three distances');

select public.major_publish('00000000-0000-0000-0000-00000000d001', null, now());
select pg_temp.expect((select count(*) = 6 from public.major_categories where event_id = '00000000-0000-0000-0000-00000000d001'), 'publishing makes distance × band categories');
select pg_temp.expect((select race_id = 'RACE-005' and name = 'Banda 1' from public.major_categories where event_id = '00000000-0000-0000-0000-00000000d001' and idx = 3), 'category 3 is distance 2, band 1');
select pg_temp.expect_error($$update public.major_events set race_ids = array['RACE-002'] where id = '00000000-0000-0000-0000-00000000d001'$$, 'a published event keeps its distances');
select public.major_advance(now());

create function pg_temp.reg(n integer, lvl integer, race text) returns public.major_registrations language sql as $$
  select public.major_register('00000000-0000-0000-0000-00000000d001', pg_temp.u(n), lvl, 'Runner ' || n, 'AR', now(), race)
$$;
create function pg_temp.cat(n integer) returns integer language sql as $$
  select c.idx from public.major_registrations r join public.major_categories c on c.id = r.category_id
  where r.event_id = '00000000-0000-0000-0000-00000000d001' and r.user_id = pg_temp.u(n)
$$;

select pg_temp.expect_error($$select pg_temp.reg(1, 3, 'RACE-001')$$, 'only the event''s distances');
select pg_temp.expect((select list = 'main' from pg_temp.reg(1, 3, 'RACE-005')), 'registered for the middle distance');
select pg_temp.expect(pg_temp.cat(1) = 3, 'in its band 1');
select pg_temp.expect((select list = 'main' from public.major_register('00000000-0000-0000-0000-00000000d001', pg_temp.u(2), 10, 'Runner 2', null, now())), 'no distance named: the first');
select pg_temp.expect(pg_temp.cat(2) = 2, 'distance 1, band 2');

-- Distance 3, band 1: two places, three runners.
select pg_temp.reg(3, 4, 'RACE-009');
select pg_temp.reg(4, 5, 'RACE-009');
select pg_temp.expect((select list = 'waitlist' from pg_temp.reg(5, 6, 'RACE-009')), 'a full distance puts the next one on its waiting list');

-- Runner 3 moves to the short distance: runner 5 takes the place left.
update public.major_registrations set plan = '{"style":"steady"}' where user_id = pg_temp.u(3);
select pg_temp.expect((select list = 'main' and plan = '{}'::jsonb from public.major_change_distance('00000000-0000-0000-0000-00000000d001', pg_temp.u(3), 'RACE-002', now())), 'changing distance: its main list, the plan cleared');
select pg_temp.expect(pg_temp.cat(3) = 1, 'distance 1, the same band');
select pg_temp.expect((select list = 'main' from public.major_registrations where user_id = pg_temp.u(5)), 'the first of the waiting list takes the place left');
select pg_temp.expect_error($$select public.major_change_distance('00000000-0000-0000-0000-00000000d001', pg_temp.u(3), 'RACE-004', now())$$, 'only to one of the event''s distances');
select pg_temp.expect_error($$select public.major_change_distance('00000000-0000-0000-0000-00000000d001', pg_temp.u(9), 'RACE-002', now())$$, 'only a registered player');

-- READY: the level moves the band, the distance stays.
-- (10 minutes before the start: READY is open.)
select pg_temp.expect_error($$select public.major_change_distance('00000000-0000-0000-0000-00000000d001', pg_temp.u(1), 'RACE-002', now() + interval '2 days' - interval '10 minutes')$$, 'no change once READY opens');
select public.major_set_ready('00000000-0000-0000-0000-00000000d001', pg_temp.u(1), '{}'::jsonb, now() + interval '2 days' - interval '10 minutes', 12);
select pg_temp.expect(pg_temp.cat(1) = 4, 'READY at level 12: band 2 of the same distance');

-- The lock fills every category; the start gives each its own segments.
select public.major_set_ready('00000000-0000-0000-0000-00000000d001', pg_temp.u(n), '{}'::jsonb, now() + interval '2 days' - interval '10 minutes') from generate_series(2, 5) n;
select pg_temp.expect(public.major_lock('00000000-0000-0000-0000-00000000d001', now() + interval '2 days' + interval '1 second') = 6, 'six categories locked');
select pg_temp.expect((select count(*) = 12 from public.major_participants where event_id = '00000000-0000-0000-0000-00000000d001'), 'every category has its grid');
select pg_temp.expect(public.major_start('00000000-0000-0000-0000-00000000d001', 2, '[]'::jsonb, now(),
  (select jsonb_object_agg(id::text, case when race_id = 'RACE-009' then 4 else 2 end) from public.major_categories where event_id = '00000000-0000-0000-0000-00000000d001')), 'started');
select pg_temp.expect((select bool_and(segments = case when race_id = 'RACE-009' then 4 else 2 end) from public.major_categories where event_id = '00000000-0000-0000-0000-00000000d001'), 'each category runs its own segments');

select pg_temp.act_as(pg_temp.u(1)::text);
select pg_temp.expect_error($$select public.major_change_distance('00000000-0000-0000-0000-00000000d001', auth.uid(), 'RACE-002', now())$$, 'a player cannot call it directly');
reset role;

do $$ begin raise notice 'ALL MAJOR DISTANCE CHECKS PASSED'; end $$;
