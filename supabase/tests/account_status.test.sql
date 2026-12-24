-- Checks for the account status (20261224100000_account_status.sql): founders while the window is
-- open, packs written only by the server, and Trail Studio's window.
\set ON_ERROR_STOP on

insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000000c1', false);
insert into public.profiles (id) values ('00000000-0000-0000-0000-0000000000c1');
select pg_temp.expect((select founder from public.profiles where id = '00000000-0000-0000-0000-0000000000c1'), 'an account from the beta is a founder');

-- A player reads their own status but cannot change it, nor read or change the window.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.expect((select founder and packs = '{}' from public.profiles), 'the player reads their status');
select pg_temp.expect_error($$ update public.profiles set packs = '{trail-supporter}' $$, 'a player cannot give themselves a pack');
select pg_temp.expect_error($$ select * from public.account_config $$, 'the window is not readable');
select pg_temp.expect_error($$ select public.studio_set_founder_window(false) $$, 'a player cannot close the window');
select pg_temp.expect_error($$ select public.studio_founder_window() $$, 'a player cannot read the Studio''s counts');

-- Trail Studio closes the window at the launch.
select pg_temp.act_as('service');
select pg_temp.expect((public.studio_founder_window() ->> 'founderOpen')::boolean, 'the window starts open');
select pg_temp.expect((public.studio_set_founder_window(false) ->> 'founderOpen')::boolean = false, 'the Studio closes it');
reset role;

insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000000c2', false);
insert into public.profiles (id, founder) values ('00000000-0000-0000-0000-0000000000c2', true);
select pg_temp.expect(not (select founder from public.profiles where id = '00000000-0000-0000-0000-0000000000c2'), 'an account after the launch is a regular player, whatever the insert asks');
select pg_temp.expect((select founder from public.profiles where id = '00000000-0000-0000-0000-0000000000c1'), 'a founder stays one');

-- The server records a verified purchase.
select pg_temp.act_as('service');
update public.profiles set packs = '{trail-supporter}' where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.expect((public.studio_founder_window() ->> 'supporters')::int = 1, 'the Studio counts the supporter');
select pg_temp.expect_error($$ update public.profiles set packs = '{gold}' where id = '00000000-0000-0000-0000-0000000000c2' $$, 'an unknown pack is refused');
reset role;
