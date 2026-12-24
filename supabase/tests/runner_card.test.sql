-- Checks for a runner's card (20261204100000_runner_card.sql, status from 20261224100000_account_status.sql): a player's name, country, XP and
-- avatar; an NPC's; nobody; and only for signed-in runners.
\set ON_ERROR_STOP on

insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000000b1', false), ('00000000-0000-0000-0000-0000000000b2', true);
insert into public.profiles (id) values ('00000000-0000-0000-0000-0000000000b1'), ('00000000-0000-0000-0000-0000000000b2');
insert into public.careers (user_id, game_state, schema_version) values
  ('00000000-0000-0000-0000-0000000000b1', '{"athlete":{"name":"Ana","country":"AR","xp":1234,"sex":"female","appearance":{"hair":"bun"}},"coins":50}', 2);

create temporary table npc as select name, sex from public.ranking_npcs limit 1;
grant select on npc to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select pg_temp.expect(public.runner_card(' ana ') = '{"name":"Ana","country":"AR","xp":1234,"sex":"female","appearance":{"hair":"bun"},"founder":true}'::jsonb,
  'a player''s card, by name in any case, with their status (a registered beta account: founder), and nothing else of the career');
select pg_temp.expect((select public.runner_card(n.name) ->> 'sex' = n.sex and (public.runner_card(n.name) -> 'appearance') is null from npc n),
  'an NPC: its sex, no appearance');
select pg_temp.expect(public.runner_card('Nobody At All') is null, 'nobody: null');
reset role;
update public.profiles set founder = false, packs = '{trail-supporter}' where id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select pg_temp.expect((public.runner_card('Ana') ->> 'supporter')::boolean and public.runner_card('Ana') -> 'founder' is null,
  'a Trail Supporter''s card (owner request, 24 December 2026)');
select pg_temp.act_as('anon');
select pg_temp.expect_error($$select public.runner_card('Ana')$$, 'anon cannot');
reset role;

do $$ begin raise notice 'ALL RUNNER CARD CHECKS PASSED'; end $$;
