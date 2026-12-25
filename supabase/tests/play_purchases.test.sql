-- Checks for Google Play purchases (20261224120000_play_purchases.sql): a purchase recorded once,
-- its pack on the profile, a token kept to its account, and only the server records.
\set ON_ERROR_STOP on

insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000d1'), ('00000000-0000-0000-0000-0000000000d2');
insert into public.profiles (id) values ('00000000-0000-0000-0000-0000000000d1'), ('00000000-0000-0000-0000-0000000000d2');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect_error($$ select public.record_purchase('00000000-0000-0000-0000-0000000000d1', 'trail-supporter', 'trail_supporter', 'tok-1', null) $$, 'a player cannot record a purchase');
select pg_temp.expect_error($$ select count(*) from public.play_purchases $$, 'purchases are not readable');

select pg_temp.act_as('service');
select pg_temp.expect(public.record_purchase('00000000-0000-0000-0000-0000000000d1', 'trail-supporter', 'trail_supporter', 'tok-1', 'GPA.1') = 'recorded', 'a new purchase is recorded');
select pg_temp.expect(public.record_purchase('00000000-0000-0000-0000-0000000000d1', 'trail-supporter', 'trail_supporter', 'tok-1', 'GPA.1') = 'mine', 'the same purchase again changes nothing');
select pg_temp.expect(public.record_purchase('00000000-0000-0000-0000-0000000000d2', 'trail-supporter', 'trail_supporter', 'tok-1', 'GPA.1') = 'other', 'another account cannot use the token');
select pg_temp.expect(public.record_purchase('00000000-0000-0000-0000-0000000000d1', 'reward-freedom', 'reward_freedom', 'tok-2', null) = 'recorded', 'a second pack');
select pg_temp.expect_error($$ select public.record_purchase('00000000-0000-0000-0000-0000000000d1', 'gold', 'gold', 'tok-3', null) $$, 'an unknown pack is refused');
reset role;

select pg_temp.expect((select packs = '{reward-freedom,trail-supporter}' from public.profiles where id = '00000000-0000-0000-0000-0000000000d1'), 'both packs, once each');
select pg_temp.expect((select packs = '{}' from public.profiles where id = '00000000-0000-0000-0000-0000000000d2'), 'the other account got nothing');
select pg_temp.expect((select count(*) = 2 from public.play_purchases), 'two purchases kept');

-- Premium Coin packs (20261225090000_coin_purchases.sql).
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect_error($$ select public.record_coin_purchase('00000000-0000-0000-0000-0000000000d1', 'premium_coins_small', 50, 'coin-1', null) $$, 'a player cannot record a coin purchase');
select pg_temp.act_as('service');
select pg_temp.expect(public.record_coin_purchase('00000000-0000-0000-0000-0000000000d1', 'premium_coins_small', 50, 'coin-1', 'GPA.2') = 'recorded', 'a coin purchase is recorded');
select pg_temp.expect(public.record_coin_purchase('00000000-0000-0000-0000-0000000000d1', 'premium_coins_small', 50, 'coin-1', 'GPA.2') = 'recorded', 'again: still this player''s (the career gives the coins once)');
select pg_temp.expect(public.record_coin_purchase('00000000-0000-0000-0000-0000000000d2', 'premium_coins_small', 50, 'coin-1', 'GPA.2') = 'other', 'another account cannot use it');
select pg_temp.expect_error($$ select public.record_coin_purchase('00000000-0000-0000-0000-0000000000d1', 'premium_coins_small', 0, 'coin-2', null) $$, 'no coins is refused');
reset role;
select pg_temp.expect((select count(*) = 1 from public.play_purchases where premium_coins = 50), 'one coin purchase kept');
select pg_temp.expect((select packs = '{reward-freedom,trail-supporter}' from public.profiles where id = '00000000-0000-0000-0000-0000000000d1'), 'coins change no pack');
