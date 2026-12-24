-- Google Play purchases (owner request, 24 December 2026): the packs Reward Freedom and Trail
-- Supporter, bought in the Android app. The career-ops function asks Google whether a purchase is
-- real and for this player, then calls record_purchase (service role only): the purchase is kept
-- once, by its token, and its pack is added to the profile (20261224100000_account_status.sql).
-- A token already recorded for another account is refused ('other').

create table public.play_purchases (
  purchase_token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id text not null,
  pack text not null check (pack in ('reward-freedom', 'trail-supporter')),
  order_id text,
  created_at timestamptz not null default now()
);

create index play_purchases_user_idx on public.play_purchases (user_id);

alter table public.play_purchases enable row level security;
revoke all on public.play_purchases from anon, authenticated;

create or replace function public.record_purchase(p_user uuid, p_pack text, p_product text, p_token text, p_order text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  if p_pack not in ('reward-freedom', 'trail-supporter') or coalesce(p_token, '') = '' then
    raise exception 'bad-request' using errcode = '22023';
  end if;
  insert into public.play_purchases (purchase_token, user_id, product_id, pack, order_id)
  values (p_token, p_user, p_product, p_pack, p_order)
  on conflict (purchase_token) do nothing;
  select user_id into owner from public.play_purchases where purchase_token = p_token;
  if owner <> p_user then
    return 'other';
  end if;
  update public.profiles
  set packs = array(select distinct unnest(packs || array[p_pack]) order by 1)
  where id = p_user and not (p_pack = any (packs));
  return case when found then 'recorded' else 'mine' end;
end;
$$;

revoke execute on function public.record_purchase(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_purchase(uuid, text, text, text, text) to service_role;
