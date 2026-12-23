-- Checks for the Analysis page (20261214120000_analytics.sql): sessions from the game, the active
-- time's limits, accounts left out, and Trail Studio's reads (administrators only).
\set ON_ERROR_STOP on

insert into auth.users (id, is_anonymous, email) values
  ('00000000-0000-0000-0000-0000000000b1', false, 'ana@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', true, null),
  ('00000000-0000-0000-0000-0000000000b3', true, null);
insert into public.profiles (id) select id from auth.users where id::text like '00000000-0000-0000-0000-0000000000b%';
insert into public.careers (user_id, game_state, schema_version, created_at) values
  ('00000000-0000-0000-0000-0000000000b1', '{"athlete":{"name":"Ana","xp":120},"coins":40}', 2, now() - interval '3 days'),
  ('00000000-0000-0000-0000-0000000000b2', '{"athlete":{"name":"Bo","xp":0},"coins":25}', 2, now());
insert into public.major_admins (user_id) values ('00000000-0000-0000-0000-0000000000b3');
insert into public.race_entries (career_id, entry_id, race_id, status, entry_data)
select id, 'entry-1', 'RACE-001', 'finished',
  '{"raceId":"RACE-001","enteredAt":1,"result":{"position":3,"fieldSize":30,"timeS":1400,"injured":false,"startedAt":2}}'
from public.careers where user_id = '00000000-0000-0000-0000-0000000000b1';
insert into public.career_operations (operation_id, user_id, kind, response, created_at) values
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000000b1', 'train', '{}', now() - interval '3 days'),
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000000b1', 'train', '{}', now() - interval '2 days'),
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000000b1', 'race-start', '{}', now());

-- Moves every session back in time (as if played earlier).
create function pg_temp.earlier(seconds integer) returns void language sql security definer as $$
  update public.analytics_sessions set started_at = started_at - make_interval(secs => seconds), seen_at = seen_at - make_interval(secs => seconds)
$$;
grant execute on function pg_temp.earlier(integer) to authenticated;

-- The game.
select pg_temp.act_as('anon');
select pg_temp.expect_error($$ select public.analytics_track('10000000-0000-0000-0000-000000000001', 0, 'web', 'abc') $$, 'a visitor without a session sends nothing');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.expect_error($$ select count(*) from public.analytics_sessions $$, 'the table is not readable');
select pg_temp.expect_error($$ select public.analytics_track('10000000-0000-0000-0000-000000000001', 0, 'ios', 'abc') $$, 'an unknown platform is refused');
select pg_temp.expect(public.analytics_track('10000000-0000-0000-0000-000000000001', 0, 'android', 'abc'), 'a session starts');
select pg_temp.earlier(600);
select pg_temp.expect(public.analytics_track('10000000-0000-0000-0000-000000000001', 99999, 'android', 'abc'), 'a session goes on');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select pg_temp.expect_error($$ select public.analytics_track('10000000-0000-0000-0000-000000000001', 10, 'web', 'abc') $$, 'another player''s session is refused');
select pg_temp.expect(public.analytics_track('10000000-0000-0000-0000-000000000002', 0, 'web', 'abc'), 'Bo plays on the web');
select pg_temp.expect_error($$ select public.studio_analytics() $$, 'a player cannot read the analysis');
select pg_temp.expect_error($$ select public.studio_analytics_exclude('00000000-0000-0000-0000-0000000000b1', true) $$, 'a player cannot leave anyone out');

-- Trail Studio: the project's secret key only (23 December 2026), not even an admin's session.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');
select pg_temp.expect_error($$ select public.studio_analytics() $$, 'an admin''s session is not Trail Studio');
select pg_temp.act_as('anon');
select pg_temp.expect_error($$ select public.studio_analytics() $$, 'nor a visitor');
select pg_temp.act_as('service');
create temp table a as select public.studio_analytics() as v;
select pg_temp.expect((select (v -> 'totals' ->> 'players')::int from a) = 2, 'two players');
select pg_temp.expect((select (v -> 'totals' ->> 'linked')::int from a) = 1, 'one linked account');
select pg_temp.expect((select (v -> 'totals' ->> 'visits')::int from a) = 2, 'two visits');
select pg_temp.expect((select (v -> 'playTime' ->> 'totalS')::int from a) between 600 and 700, 'the active time stops at the session''s age');
select pg_temp.expect((select (v -> 'retention' ->> 'back')::int from a) = 1, 'Ana came back on a later day');
select pg_temp.expect((select (v -> 'retention' ->> 'd1')::int from a) = 1, 'Ana came back the next day');
select pg_temp.expect((select v -> 'races' -> 0 ->> 'best' from a) = '3', 'the races'' best position');
select pg_temp.expect((select jsonb_array_length(v -> 'days') from a) = 14, 'fourteen days');
select pg_temp.expect((select v -> 'players' -> 0 ->> 'email' from a) is not null or (select v -> 'players' -> 1 ->> 'email' from a) is not null, 'the linked account''s email');
select pg_temp.expect((select public.studio_analytics_player('00000000-0000-0000-0000-0000000000b1') -> 'entries' -> 0 ->> 'raceId') = 'RACE-001', 'a player''s races');
select pg_temp.expect(public.studio_analytics_player('00000000-0000-0000-0000-0000000000b3') is null, 'no career, no detail');

select pg_temp.expect(public.studio_analytics_exclude('00000000-0000-0000-0000-0000000000b1', true), 'Ana is left out');
drop table a;
create temp table a as select public.studio_analytics() as v;
select pg_temp.expect((select (v -> 'totals' ->> 'players')::int from a) = 1, 'Ana is out of the figures');
select pg_temp.expect((select (v -> 'totals' ->> 'visits')::int from a) = 1, 'and so are her visits');
select pg_temp.expect((select jsonb_array_length(v -> 'players') from a) = 2, 'she stays in the list');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.expect(public.analytics_track('10000000-0000-0000-0000-000000000003', 0, 'web', 'abc') = false, 'her game stops sending');
select pg_temp.act_as('service');
select pg_temp.expect(public.studio_analytics_exclude('00000000-0000-0000-0000-0000000000b1', false) = false, 'Ana counts again');
do $$ begin raise notice 'ALL ANALYTICS CHECKS PASSED'; end $$;
