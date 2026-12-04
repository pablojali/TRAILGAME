-- A runner's card (owner request, 4 December 2026): tapping a name in the chat shows who it is,
-- their avatar's face, country flag, name, level and XP, and a button to visit their Base Camp.
-- { name, country, xp, sex?, appearance? }: the avatar (sex and appearance: body, hair, clothes)
-- for a player; an NPC of the rankings has its sex only. Null when nobody has that name.
create function public.runner_card(p_name text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  found_career public.careers;
  npc public.ranking_npcs;
begin
  if auth.uid() is null then
    raise exception 'not-signed-in' using errcode = '42501';
  end if;
  select * into found_career from public.camp_career_of(p_name);
  if found_career.user_id is not null then
    return jsonb_build_object(
      'name', found_career.game_state -> 'athlete' ->> 'name',
      'country', found_career.game_state -> 'athlete' ->> 'country',
      'xp', case when jsonb_typeof(found_career.game_state -> 'athlete' -> 'xp') = 'number'
        then (found_career.game_state -> 'athlete' ->> 'xp')::numeric::integer else 0 end,
      'sex', found_career.game_state -> 'athlete' -> 'sex',
      'appearance', found_career.game_state -> 'athlete' -> 'appearance');
  end if;
  select * into npc from public.ranking_npcs n where lower(btrim(n.name)) = lower(btrim(p_name)) limit 1;
  if found then
    return jsonb_build_object('name', npc.name, 'country', npc.country, 'xp', npc.xp, 'sex', npc.sex);
  end if;
  return null;
end;
$$;
revoke all on function public.runner_card(text) from public, anon;
grant execute on function public.runner_card(text) to authenticated;
