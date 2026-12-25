-- Premium Coin packs (owner request, 25 December 2026): 50 Premium Coins for 0.99 € and 100 for
-- 1.50 €, consumable Google Play products (bought again and again). Like a pack, each purchase is
-- recorded once by its token and stays with its account; the Premium Coins are given in the career
-- by career-ops, once per purchase (GameState.coinPurchases), and the purchase is then consumed.

alter table public.play_purchases
  alter column pack drop not null,
  add column premium_coins integer check (premium_coins > 0),
  add constraint play_purchases_what check ((pack is null) <> (premium_coins is null));

create or replace function public.record_coin_purchase(p_user uuid, p_product text, p_coins integer, p_token text, p_order text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  if coalesce(p_coins, 0) <= 0 or coalesce(p_token, '') = '' then
    raise exception 'bad-request' using errcode = '22023';
  end if;
  insert into public.play_purchases (purchase_token, user_id, product_id, premium_coins, order_id)
  values (p_token, p_user, p_product, p_coins, p_order)
  on conflict (purchase_token) do nothing;
  select user_id into owner from public.play_purchases where purchase_token = p_token;
  if owner <> p_user then
    return 'other';
  end if;
  return 'recorded';
end;
$$;

revoke execute on function public.record_coin_purchase(uuid, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.record_coin_purchase(uuid, text, integer, text, text) to service_role;
