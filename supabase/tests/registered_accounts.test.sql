-- Checks for registered accounts (20261224130000_registered_accounts.sql): founders must be
-- registered; a guest who registers while the window is open becomes one; account_of.
\set ON_ERROR_STOP on

insert into auth.users (id, is_anonymous, email) values
  ('00000000-0000-0000-0000-0000000000e1', false, 'ana@example.com'),
  ('00000000-0000-0000-0000-0000000000e2', true, null),
  ('00000000-0000-0000-0000-0000000000e3', true, null);
insert into public.profiles (id) values
  ('00000000-0000-0000-0000-0000000000e1'), ('00000000-0000-0000-0000-0000000000e2'), ('00000000-0000-0000-0000-0000000000e3');

select pg_temp.expect((select founder from public.profiles where id = '00000000-0000-0000-0000-0000000000e1'), 'a registered account in the beta is a founder');
select pg_temp.expect(not (select founder from public.profiles where id = '00000000-0000-0000-0000-0000000000e2'), 'a guest is not');

update auth.users set is_anonymous = false, email = 'bo@example.com' where id = '00000000-0000-0000-0000-0000000000e2';
select pg_temp.expect((select founder from public.profiles where id = '00000000-0000-0000-0000-0000000000e2'), 'a guest who registers in the beta becomes one');

select pg_temp.act_as('service');
select public.studio_set_founder_window(false);
select pg_temp.expect((public.account_of('00000000-0000-0000-0000-0000000000e2') ->> 'registered')::boolean, 'account_of says registered');
select pg_temp.expect(not (public.account_of('00000000-0000-0000-0000-0000000000e3') ->> 'registered')::boolean, 'account_of says guest');
reset role;

update auth.users set is_anonymous = false, email = 'cy@example.com' where id = '00000000-0000-0000-0000-0000000000e3';
select pg_temp.expect(not (select founder from public.profiles where id = '00000000-0000-0000-0000-0000000000e3'), 'registering after the launch does not make a founder');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.expect_error($$ select public.account_of('00000000-0000-0000-0000-0000000000e1') $$, 'a player cannot call account_of');
reset role;
