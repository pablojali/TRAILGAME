-- Checks for the chat (20261203150000_chat.sql): a refuge's firepit (any visitor writes, the owner
-- hides, silences and puts the fire out), a Major's room (open from registration until a day after
-- the finish), the word filter, the rate limit, links, reports, and Trail Studio's review.
\set ON_ERROR_STOP on

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000a3'),
  ('00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000a5');
insert into public.profiles (id) select id from auth.users where id::text like '00000000-0000-0000-0000-0000000000a%';
insert into public.careers (user_id, game_state, schema_version) values
  ('00000000-0000-0000-0000-0000000000a1', '{"athlete":{"name":"Ana"}}', 2),
  ('00000000-0000-0000-0000-0000000000a2', '{"athlete":{"name":"Bo"}}', 2),
  ('00000000-0000-0000-0000-0000000000a3', '{"athlete":{"name":"Cy"}}', 2),
  ('00000000-0000-0000-0000-0000000000a4', '{"athlete":{"name":"Di"}}', 2);
-- a5 has no career. a4 is an administrator.
insert into public.major_admins (user_id) values ('00000000-0000-0000-0000-0000000000a4');

-- Lets the next message through the 3-second limit.
create function pg_temp.later() returns void language sql security definer as $$
  update public.chat_messages set created_at = created_at - interval '10 seconds'
$$;
grant execute on function pg_temp.later() to authenticated;

-- Bo at Ana's firepit.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect((public.chat_read('camp', 'ana') ->> 'state') = 'open', 'a refuge''s fire is lit');
select pg_temp.expect((public.chat_read('camp', 'Ana') ->> 'moderator') = 'false', 'a visitor does not moderate');
select pg_temp.expect((public.chat_read('camp', 'Ghost') ->> 'state') = 'none', 'no such runner: no room');
select pg_temp.expect(jsonb_array_length(public.chat_send('camp', 'Ana', '  Hola   Ana! ')) = 1, 'a visitor writes');
select pg_temp.expect((public.chat_read('camp', 'Ana') -> 'messages' -> 0 ->> 'body') = 'Hola Ana!', 'spaces tidied');
select pg_temp.expect((public.chat_read('camp', 'Ana') -> 'messages' -> 0 ->> 'mine') = 'true', 'one''s own message');
select pg_temp.expect_error($$select public.chat_send('camp', 'Ana', 'again')$$, 'too-fast');
select pg_temp.later();
select pg_temp.expect((public.chat_send('camp', 'Ana', 'Eres una PUTA, joder-mierda') -> 1 ->> 'body') = 'Eres una ****, *****-******', 'the word filter, any case, whole words');
select pg_temp.later();
select pg_temp.expect((public.chat_send('camp', 'Ana', 'computadora y disputa') -> 2 ->> 'body') = 'computadora y disputa', 'only whole words');
select pg_temp.later();
select pg_temp.expect_error($$select public.chat_send('camp', 'Ana', 'mira https://x.y')$$, 'no-links (http)');
select pg_temp.expect_error($$select public.chat_send('camp', 'Ana', 'entra en tramposo.com ya')$$, 'no-links (domain)');
select pg_temp.expect_error($$select public.chat_send('camp', 'Ana', '   ')$$, 'bad-message (empty)');
select pg_temp.expect_error($$select public.chat_send('camp', 'Ana', repeat('a', 201))$$, 'bad-message (too long)');
select pg_temp.expect_error($$select count(*) from public.chat_words$$, 'players cannot read the words');
select pg_temp.expect_error($$select public.chat_admin_reports()$$, 'nor Trail Studio''s review');

-- Ana, the owner: hides, silences, puts the fire out.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect((public.chat_read('camp', 'Ana') ->> 'moderator') = 'true', 'the owner moderates her firepit');
select pg_temp.expect(public.chat_hide((select (public.chat_read('camp', 'Ana') -> 'messages' -> 1 ->> 'id')::bigint)), 'the owner hides a message');
select pg_temp.expect(jsonb_array_length(public.chat_read('camp', 'Ana') -> 'messages') = 2, 'hidden from everyone');
select pg_temp.expect(public.chat_camp_mute('bo', true), 'the owner silences Bo');
select pg_temp.expect(public.chat_read('camp', 'Ana') -> 'silenced' = '["Bo"]'::jsonb, 'her silenced list');
select pg_temp.expect(not public.chat_camp_mute('Ana', true), 'not herself');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.later();
select pg_temp.expect((public.chat_read('camp', 'Ana') ->> 'muted') = 'true', 'Bo knows he is silenced');
select pg_temp.expect(public.chat_read('camp', 'Ana') -> 'silenced' is null, 'a visitor does not see the list');
select pg_temp.expect_error($$select public.chat_send('camp', 'Ana', 'hey')$$, 'muted');
select pg_temp.expect(jsonb_array_length(public.chat_send('camp', 'Bo', 'en mi fogata')) = 1, 'Bo still writes elsewhere');
select pg_temp.expect(public.chat_hide((select (public.chat_read('camp', 'Ana') -> 'messages' -> 0 ->> 'id')::bigint)), 'his own message, he may hide');
select pg_temp.expect_error($$select count(*) from public.chat_messages$$, 'players cannot read the messages table');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect(not public.chat_hide((select (public.chat_read('camp', 'Bo') -> 'messages' -> 0 ->> 'id')::bigint)), 'a visitor cannot hide others'' messages');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect(public.chat_camp_mute('Bo', false), 'Bo heard again');
select pg_temp.expect(not public.chat_camp_set_open(false), 'the fire put out');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect((public.chat_read('camp', 'Ana') ->> 'state') = 'closed', 'closed: read-only');
select pg_temp.expect_error($$select public.chat_send('camp', 'Ana', 'hola')$$, 'closed');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select public.chat_camp_set_open(true);
select pg_temp.expect((public.chat_read('camp', 'Ana') ->> 'state') = 'open', 'lit again');

-- No career: reads, cannot write.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select pg_temp.expect((public.chat_read('camp', 'Ana') ->> 'state') = 'open', 'no career reads');
select pg_temp.expect_error($$select public.chat_send('camp', 'Ana', 'hola')$$, 'no-career');
select pg_temp.act_as('anon');
select pg_temp.expect_error($$select public.chat_read('camp', 'Ana')$$, 'anon cannot read');

-- Reports: three hide it; Trail Studio keeps it, hides it, or bans its author.
reset role;
select pg_temp.later();
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.chat_send('camp', 'Ana', 'mensaje feo');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
create temporary table ugly as select (public.chat_read('camp', 'Ana') -> 'messages' -> -1 ->> 'id')::bigint id;
grant select on ugly to public;
select pg_temp.expect(public.chat_report((select id from ugly)), 'Bo reports it');
select public.chat_report((select id from ugly));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect(not public.chat_report((select id from ugly)), 'not one''s own message');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select public.chat_report((select id from ugly));
select pg_temp.expect((public.chat_read('camp', 'Ana') -> 'messages' -> -1 ->> 'body') = 'mensaje feo', 'two runners: still shown');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select public.chat_report((select id from ugly));
select pg_temp.expect((public.chat_read('camp', 'Ana') -> 'messages' -> -1 ->> 'body') <> 'mensaje feo', 'three runners: hidden until reviewed');
-- Trail Studio reaches the review with the project's secret key only (23 December 2026): not even an
-- admin's own session.
select pg_temp.expect_error($$select public.chat_admin_reports()$$, 'an admin''s session is not Trail Studio');
select pg_temp.act_as('service');
select pg_temp.expect(public.chat_admin_reports() -> 0 ->> 'reports' = '3' and public.chat_admin_reports() -> 0 ->> 'where' = 'Ana'
  and public.chat_admin_reports() -> 0 ->> 'name' = 'Cy', 'Trail Studio sees the report, where and who');
select pg_temp.expect(public.chat_admin_resolve((select id from ugly), 'keep'), 'kept');
select pg_temp.expect(jsonb_array_length(public.chat_admin_reports()) = 0, 'reviewed');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select pg_temp.expect((public.chat_read('camp', 'Ana') -> 'messages' -> -1 ->> 'body') = 'mensaje feo', 'shown again');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select public.chat_report((select id from ugly));
select pg_temp.act_as('service');
select pg_temp.expect(public.chat_admin_resolve((select id from ugly), 'ban'), 'hidden and its author banned');
select pg_temp.expect(public.chat_admin_bans() -> 0 ->> 'name' = 'Cy', 'the banned list');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect((public.chat_read('camp', 'Bo') ->> 'banned') = 'true', 'Cy knows');
select pg_temp.expect_error($$select public.chat_send('camp', 'Bo', 'hola')$$, 'banned everywhere');
select pg_temp.act_as('service');
select pg_temp.expect(public.chat_admin_unban('cy'), 'ban lifted');
select pg_temp.expect(public.chat_admin_set_words(array[' Feo ', 'feo', '', 'malo']) = 2, 'the words replaced');
select pg_temp.expect(public.chat_admin_words() = array['feo', 'malo'], 'the new list');
select pg_temp.expect_error($$select public.chat_admin_set_words(array['bad.word'])$$, 'only letters, digits, spaces, apostrophes, hyphens');
select pg_temp.expect_error($$select public.chat_admin_resolve(1, 'nuke')$$, 'bad-action');

-- A Major's room: open from registration until 24 hours after the finish.
reset role;
insert into public.major_events (id, name, race_id, scheduled_start_at)
values ('00000000-0000-0000-0000-00000000c0a1', 'Chat Major', 'RACE-002', now() + interval '2 days');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect((public.chat_read('major', '00000000-0000-0000-0000-00000000c0a1') ->> 'state') = 'none', 'a draft has no room');
reset role;
select public.major_publish('00000000-0000-0000-0000-00000000c0a1', null, now());
select public.major_advance(now());
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.later();
select pg_temp.expect((public.chat_read('major', '00000000-0000-0000-0000-00000000c0a1') ->> 'state') = 'open', 'open with registration');
select pg_temp.expect((public.chat_read('major', '00000000-0000-0000-0000-00000000c0a1') ->> 'moderator') = 'false', 'nobody moderates a Major in the game');
select pg_temp.expect(jsonb_array_length(public.chat_send('major', '00000000-0000-0000-0000-00000000c0a1', 'suerte a todos')) = 1, 'anyone writes');
select pg_temp.expect_error($$select public.chat_send('major', 'nope', 'x')$$, 'no-room');
reset role;
update public.major_events set status = 'LOCKED' where id = '00000000-0000-0000-0000-00000000c0a1';
update public.major_events set status = 'STARTING' where id = '00000000-0000-0000-0000-00000000c0a1';
update public.major_events set status = 'RUNNING' where id = '00000000-0000-0000-0000-00000000c0a1';
select pg_temp.expect(public.chat_room_open('major:00000000-0000-0000-0000-00000000c0a1', now()), 'open during the race');
update public.major_events set status = 'FINISHED' where id = '00000000-0000-0000-0000-00000000c0a1';
select pg_temp.expect(public.chat_room_open('major:00000000-0000-0000-0000-00000000c0a1', now() + interval '23 hours'), 'open the day after');
select pg_temp.expect(not public.chat_room_open('major:00000000-0000-0000-0000-00000000c0a1', now() + interval '25 hours'), 'read-only after 24 hours');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect(jsonb_array_length(public.chat_read('major', '00000000-0000-0000-0000-00000000c0a1') -> 'messages') = 1, 'its messages stay to read');
reset role;

do $$ begin raise notice 'ALL CHAT CHECKS PASSED'; end $$;
