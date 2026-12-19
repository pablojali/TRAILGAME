-- Signing in with Google Play Games (owner decision, 19 December 2026). Each Play Games player
-- belongs to one account and each account holds at most one player. Only the play-games Edge
-- Function (service role) reads or writes it: the player id comes from Google, never from the app.

create table public.play_games_players (
  player_id text primary key check (length(player_id) between 1 and 128),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.play_games_players enable row level security;
revoke all on public.play_games_players from public, anon, authenticated;

-- Ties the player to the user unless it already belongs to an account. owner: the account the
-- player belongs to now (null when this user already holds another player); created: tied now.
create function public.play_games_claim(p_player text, p_user uuid)
returns table (owner uuid, created boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  select pg.user_id into v_owner from public.play_games_players pg where pg.player_id = p_player;
  if v_owner is not null then
    return query select v_owner, false;
    return;
  end if;
  if exists (select 1 from public.play_games_players pg where pg.user_id = p_user) then
    return query select null::uuid, false;
    return;
  end if;
  insert into public.play_games_players (player_id, user_id) values (p_player, p_user)
  on conflict do nothing;
  select pg.user_id into v_owner from public.play_games_players pg where pg.player_id = p_player;
  return query select v_owner, coalesce(v_owner = p_user, false);
end;
$$;
revoke all on function public.play_games_claim(text, uuid) from public, anon, authenticated;
grant execute on function public.play_games_claim(text, uuid) to service_role;
