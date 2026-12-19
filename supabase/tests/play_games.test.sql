-- Checks for signing in with Play Games (20261219120000_play_games.sql): a player belongs to one
-- account, an account holds one player, and only the server can tie them.
\set ON_ERROR_STOP on

insert into auth.users (id, is_anonymous, email) values
  ('00000000-0000-0000-0000-0000000000c1', true, null),
  ('00000000-0000-0000-0000-0000000000c2', true, null);

-- Players cannot read, tie or call it themselves.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.expect_error($$ select * from public.play_games_players $$, 'a player cannot read the table');
select pg_temp.expect_error($$ select * from public.play_games_claim('g1', '00000000-0000-0000-0000-0000000000c1') $$, 'a player cannot claim');
select pg_temp.act_as('anon');
select pg_temp.expect_error($$ select * from public.play_games_claim('g1', '00000000-0000-0000-0000-0000000000c1') $$, 'anon cannot claim');

-- The server.
select pg_temp.act_as('service');
select pg_temp.expect((select owner = '00000000-0000-0000-0000-0000000000c1' and created from public.play_games_claim('g1', '00000000-0000-0000-0000-0000000000c1')), 'a new player is tied to the caller');
select pg_temp.expect((select owner = '00000000-0000-0000-0000-0000000000c1' and not created from public.play_games_claim('g1', '00000000-0000-0000-0000-0000000000c1')), 'the same player again: same account');
select pg_temp.expect((select owner = '00000000-0000-0000-0000-0000000000c1' and not created from public.play_games_claim('g1', '00000000-0000-0000-0000-0000000000c2')), 'from another device: the account that holds the player');
select pg_temp.expect((select owner is null and not created from public.play_games_claim('g2', '00000000-0000-0000-0000-0000000000c1')), 'an account holds one player');
select pg_temp.expect((select owner = '00000000-0000-0000-0000-0000000000c2' and created from public.play_games_claim('g2', '00000000-0000-0000-0000-0000000000c2')), 'another player, another account');

-- Deleting an account frees its player.
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000c1';
select pg_temp.expect((select count(*) = 1 from public.play_games_players), 'a deleted account frees its player');
