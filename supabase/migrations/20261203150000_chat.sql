-- Chat (owner request, 3 December 2026): a public chat at every refuge's firepit, run by the
-- refuge's owner, and a big chat for each Sunday Major, open from registration until a day after
-- the finish (also during the race).
--
-- Owner decisions (3 December 2026):
-- * Firepit: any visitor reads and writes. The owner hides messages, silences visitors and can put
--   the fire out (close the chat).
-- * Major: one room per event: open from registration opening, during the race and 24 hours after
--   the finish; then read-only.
-- * Moderation from the start: a word filter (words edited in Trail Studio, replaced by ***), a rate
--   limit (200 characters, one message every 3 seconds, no links) and reports (reviewed in Trail
--   Studio, where the administrator hides a message or bans its author from every chat). A message
--   reported by three runners is hidden until reviewed.
--
-- Rooms: 'camp:<owner user id>' and 'major:<event id>'. The game names a refuge by its runner's
-- name and a Major by its id. Everything goes through the functions below; nobody reads the tables.

-- 1. Tables.
create table public.chat_messages (
  id bigint generated always as identity primary key,
  room text not null check (room ~ '^(camp|major):[0-9a-f-]{36}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The author's runner name when they wrote it.
  name text not null check (char_length(name) between 1 and 60),
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now(),
  -- Hidden by the refuge's owner, the author, an administrator or three reports.
  hidden_at timestamptz,
  hidden_by text check (hidden_by in ('owner', 'author', 'admin', 'reports')),
  constraint chat_messages_hidden check ((hidden_at is null) = (hidden_by is null))
);
create index chat_messages_room on public.chat_messages (room, id desc);
create index chat_messages_user on public.chat_messages (user_id, created_at desc);

-- A refuge's fire put out by its owner (no row: lit).
create table public.chat_camp_closed (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  closed_at timestamptz not null default now()
);

-- Runners an owner silenced at their firepit.
create table public.chat_camp_mutes (
  owner_id uuid not null references auth.users (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, user_id)
);

-- Runners an administrator banned from every chat.
create table public.chat_bans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- The word filter (Trail Studio): lower case, letters, digits, spaces, apostrophes and hyphens.
create table public.chat_words (
  word text primary key check (word = lower(word) and word ~ '^[[:alnum:]][[:alnum:] ''-]{0,38}[[:alnum:]]$')
);

create table public.chat_reports (
  message_id bigint not null references public.chat_messages (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- Reviewed in Trail Studio.
  resolved_at timestamptz,
  primary key (message_id, reporter_id)
);

alter table public.chat_messages enable row level security;
alter table public.chat_camp_closed enable row level security;
alter table public.chat_camp_mutes enable row level security;
alter table public.chat_bans enable row level security;
alter table public.chat_words enable row level security;
alter table public.chat_reports enable row level security;
revoke all on public.chat_messages, public.chat_camp_closed, public.chat_camp_mutes, public.chat_bans, public.chat_words, public.chat_reports
  from anon, authenticated;

-- A first list of words; the owner edits it in Trail Studio.
insert into public.chat_words (word) values
  ('fuck'), ('fucking'), ('shit'), ('bitch'), ('cunt'), ('asshole'), ('bastard'), ('whore'), ('slut'), ('nigger'), ('faggot'), ('retard'),
  ('puta'), ('puto'), ('mierda'), ('gilipollas'), ('cabrón'), ('cabron'), ('pendejo'), ('pendeja'), ('maricón'), ('maricon'), ('coño'), ('joder'),
  ('hijo de puta'), ('boludo'), ('pelotudo'), ('culiao'), ('verga'), ('zorra'), ('imbécil'), ('imbecil'),
  ('merde'), ('putain'), ('connard'), ('salope'), ('enculé'),
  ('cazzo'), ('stronzo'), ('vaffanculo'), ('troia'),
  ('scheiße'), ('scheisse'), ('arschloch'), ('fotze'), ('hurensohn');

-- 2. Helpers (not callable by players).
create function public.chat_is_admin(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.major_admins where user_id = p_user)
$$;

-- The caller's runner name, or null without a career.
create function public.chat_name_of(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nullif(btrim(c.game_state -> 'athlete' ->> 'name'), '') from public.careers c where c.user_id = p_user
$$;

-- The room of a refuge (by its runner's name) or of a Major (by its id), or null if there is none.
create function public.chat_room_of(p_kind text, p_key text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  owner_uid uuid;
begin
  if p_kind = 'camp' then
    select c.user_id into owner_uid from public.camp_career_of(p_key) c;
    return case when owner_uid is null then null else 'camp:' || owner_uid end;
  elsif p_kind = 'major' and p_key ~ '^[0-9a-f-]{36}$' then
    return (select 'major:' || e.id from public.major_events e
            where e.id = p_key::uuid and e.status not in ('DRAFT', 'SCHEDULED', 'CANCELLED'));
  end if;
  return null;
end;
$$;

-- Whether a room takes messages now: a refuge while its fire is lit; a Major from registration
-- until 24 hours after the finish (its last change is the finish: a finished event never changes).
create function public.chat_room_open(p_room text, p_now timestamptz)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  ev public.major_events;
begin
  if p_room like 'camp:%' then
    return not exists (select 1 from public.chat_camp_closed where owner_id = substr(p_room, 6)::uuid);
  end if;
  select * into ev from public.major_events where id = substr(p_room, 7)::uuid;
  return found and (ev.status in ('REGISTRATION_OPEN', 'LOCKED', 'STARTING', 'RUNNING')
    or (ev.status = 'FINISHED' and p_now < ev.updated_at + interval '24 hours'));
end;
$$;

-- The word filter: each listed word (whole words, any case) becomes asterisks.
create function public.chat_filter(p_text text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  w text;
  result text := p_text;
begin
  for w in select word from public.chat_words loop
    result := regexp_replace(result, '\m' || regexp_replace(w, '([-''])', '\\\1', 'g') || '\M', repeat('*', char_length(w)), 'gi');
  end loop;
  return result;
end;
$$;

-- What a room shows: its last 50 visible messages.
create function public.chat_messages_of(p_room text, p_me uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'body', m.body, 'at', m.created_at, 'mine', m.user_id = p_me) order by m.id), '[]'::jsonb)
  from (select * from public.chat_messages where room = p_room and hidden_at is null order by id desc limit 50) m
$$;

revoke all on function public.chat_is_admin(uuid), public.chat_name_of(uuid), public.chat_room_of(text, text),
  public.chat_room_open(text, timestamptz), public.chat_filter(text), public.chat_messages_of(text, uuid) from public, anon, authenticated;

-- 3. Reading a room (the game asks every few seconds while it is shown):
--    { state: open | closed | none, moderator, muted, banned, messages: [{id, name, body, at, mine}],
--      silenced: [names] (the owner's own refuge only) }.
--    closed: the fire is out, or the Major's chat is not open (yet, or any more): read-only.
--    none: no such refuge or Major (no messages).
create function public.chat_read(p_kind text, p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  room text;
  owner boolean;
begin
  if me is null then raise exception 'not-signed-in' using errcode = '42501'; end if;
  room := public.chat_room_of(p_kind, p_key);
  if room is null then
    return jsonb_build_object('state', 'none', 'moderator', false, 'muted', false, 'banned', false, 'messages', '[]'::jsonb);
  end if;
  owner := room = 'camp:' || me;
  return jsonb_build_object(
    'state', case when public.chat_room_open(room, now()) then 'open' else 'closed' end,
    'moderator', owner,
    'muted', room like 'camp:%' and exists (select 1 from public.chat_camp_mutes where owner_id = substr(room, 6)::uuid and user_id = me),
    'banned', exists (select 1 from public.chat_bans where user_id = me),
    'messages', public.chat_messages_of(room, me)
  ) || case when owner then jsonb_build_object('silenced', coalesce((
        select jsonb_agg(n order by n) from (
          select coalesce(public.chat_name_of(m.user_id), '?') n from public.chat_camp_mutes m where m.owner_id = me) s), '[]'::jsonb))
      else '{}'::jsonb end;
end;
$$;

-- 4. Writing. Errors: no-career, no-room, closed, banned, muted, bad-message, no-links, too-fast.
create function public.chat_send(p_kind text, p_key text, p_text text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_name text;
  room text;
  text_clean text := btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g'));
begin
  if me is null then raise exception 'not-signed-in' using errcode = '42501'; end if;
  my_name := public.chat_name_of(me);
  if my_name is null then raise exception 'no-career' using errcode = '22023'; end if;
  room := public.chat_room_of(p_kind, p_key);
  if room is null then raise exception 'no-room' using errcode = '22023'; end if;
  if not public.chat_room_open(room, now()) then raise exception 'closed' using errcode = '22023'; end if;
  if exists (select 1 from public.chat_bans where user_id = me) then raise exception 'banned' using errcode = '22023'; end if;
  if room like 'camp:%' and exists (select 1 from public.chat_camp_mutes where owner_id = substr(room, 6)::uuid and user_id = me) then
    raise exception 'muted' using errcode = '22023';
  end if;
  if char_length(text_clean) not between 1 and 200 then raise exception 'bad-message' using errcode = '22023'; end if;
  if text_clean ~* '(https?://|www\.|\m[[:alnum:]-]+\.(com|net|org|io|gg|me|ly|co|xyz|app|tv|es|ar|mx|fr|it|de)\M)' then
    raise exception 'no-links' using errcode = '22023';
  end if;
  if exists (select 1 from public.chat_messages where user_id = me and created_at > now() - interval '3 seconds') then
    raise exception 'too-fast' using errcode = '22023';
  end if;
  insert into public.chat_messages (room, user_id, name, body) values (room, me, left(my_name, 60), public.chat_filter(text_clean));
  return public.chat_messages_of(room, me);
end;
$$;

-- 5. Hiding a message: its author, or the owner of the refuge it was written in. Answers whether
--    one was hidden.
create function public.chat_hide(p_id bigint)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  msg public.chat_messages;
begin
  if me is null then raise exception 'not-signed-in' using errcode = '42501'; end if;
  select * into msg from public.chat_messages where id = p_id and hidden_at is null for update;
  if not found then return false; end if;
  if msg.user_id = me then
    update public.chat_messages set hidden_at = now(), hidden_by = 'author' where id = p_id;
  elsif msg.room = 'camp:' || me then
    update public.chat_messages set hidden_at = now(), hidden_by = 'owner' where id = p_id;
  else
    return false;
  end if;
  return true;
end;
$$;

-- 6. Reporting a message (once per runner; three reports hide it until reviewed).
create function public.chat_report(p_id bigint)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not-signed-in' using errcode = '42501'; end if;
  if not exists (select 1 from public.chat_messages where id = p_id and user_id <> me) then return false; end if;
  insert into public.chat_reports (message_id, reporter_id) values (p_id, me) on conflict do nothing;
  update public.chat_messages set hidden_at = now(), hidden_by = 'reports'
  where id = p_id and hidden_at is null
    and (select count(*) from public.chat_reports where message_id = p_id and resolved_at is null) >= 3;
  return true;
end;
$$;

-- 7. The owner's firepit: lit or out, and silencing a runner (by name) there.
create function public.chat_camp_set_open(p_open boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not-signed-in' using errcode = '42501'; end if;
  if p_open then
    delete from public.chat_camp_closed where owner_id = me;
  else
    insert into public.chat_camp_closed (owner_id) values (me) on conflict do nothing;
  end if;
  return p_open;
end;
$$;

create function public.chat_camp_mute(p_name text, p_mute boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  target uuid;
begin
  if me is null then raise exception 'not-signed-in' using errcode = '42501'; end if;
  select c.user_id into target from public.camp_career_of(p_name) c;
  if target is null or target = me then return false; end if;
  if p_mute then
    insert into public.chat_camp_mutes (owner_id, user_id) values (me, target) on conflict do nothing;
  else
    delete from public.chat_camp_mutes where owner_id = me and user_id = target;
  end if;
  return true;
end;
$$;

revoke all on function public.chat_read(text, text), public.chat_send(text, text, text), public.chat_hide(bigint), public.chat_report(bigint),
  public.chat_camp_set_open(boolean), public.chat_camp_mute(text, boolean) from public, anon;
grant execute on function public.chat_read(text, text), public.chat_send(text, text, text), public.chat_hide(bigint), public.chat_report(bigint),
  public.chat_camp_set_open(boolean), public.chat_camp_mute(text, boolean) to authenticated;

-- 8. Trail Studio (administrators in major_admins only): reported messages, bans and the words.
create function public.chat_admin_check()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.chat_is_admin(auth.uid()) then raise exception 'not-admin' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.chat_admin_check() from public, anon, authenticated;

-- Messages with reports not yet reviewed, newest report first: where, who, what, how many reports.
create function public.chat_admin_reports()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.chat_admin_check();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'room', m.room, 'where', case
        when m.room like 'camp:%' then coalesce(public.chat_name_of(substr(m.room, 6)::uuid), '?')
        else coalesce((select e.name from public.major_events e where e.id = substr(m.room, 7)::uuid), '?') end,
      'name', m.name, 'body', m.body, 'at', m.created_at, 'reports', r.n, 'hidden', m.hidden_by,
      'banned', exists (select 1 from public.chat_bans b where b.user_id = m.user_id)) order by r.last desc)
    from public.chat_messages m
    join (select message_id, count(*) n, max(created_at) last from public.chat_reports where resolved_at is null group by message_id) r on r.message_id = m.id
  ), '[]'::jsonb);
end;
$$;

-- Reviewing a reported message: keep (shown again if reports hid it), hide, or hide and ban its
-- author from every chat. The reports are marked reviewed.
create function public.chat_admin_resolve(p_id bigint, p_action text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  msg public.chat_messages;
begin
  perform public.chat_admin_check();
  if p_action not in ('keep', 'hide', 'ban') then raise exception 'bad-action' using errcode = '22023'; end if;
  select * into msg from public.chat_messages where id = p_id for update;
  if not found then return false; end if;
  if p_action = 'keep' then
    update public.chat_messages set hidden_at = null, hidden_by = null where id = p_id and hidden_by = 'reports';
  else
    update public.chat_messages set hidden_at = coalesce(hidden_at, now()), hidden_by = 'admin' where id = p_id;
  end if;
  if p_action = 'ban' then
    insert into public.chat_bans (user_id) values (msg.user_id) on conflict do nothing;
  end if;
  update public.chat_reports set resolved_at = now() where message_id = p_id and resolved_at is null;
  return true;
end;
$$;

-- Banned runners, and lifting a ban (by runner name).
create function public.chat_admin_bans()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.chat_admin_check();
  return coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(public.chat_name_of(b.user_id), '?'), 'at', b.created_at) order by b.created_at desc)
    from public.chat_bans b), '[]'::jsonb);
end;
$$;

create function public.chat_admin_unban(p_name text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid;
begin
  perform public.chat_admin_check();
  select c.user_id into target from public.camp_career_of(p_name) c;
  delete from public.chat_bans where user_id = target;
  return found;
end;
$$;

-- The word filter: the list, and replacing it (lower case, trimmed, duplicates and blanks dropped).
create function public.chat_admin_words()
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.chat_admin_check();
  return coalesce((select array_agg(word order by word) from public.chat_words), '{}');
end;
$$;

create function public.chat_admin_set_words(p_words text[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.chat_admin_check();
  delete from public.chat_words;
  insert into public.chat_words (word)
  select distinct lower(btrim(w)) from unnest(p_words) w where btrim(coalesce(w, '')) <> '';
  return (select count(*) from public.chat_words);
end;
$$;

revoke all on function public.chat_admin_reports(), public.chat_admin_resolve(bigint, text), public.chat_admin_bans(), public.chat_admin_unban(text),
  public.chat_admin_words(), public.chat_admin_set_words(text[]) from public, anon;
grant execute on function public.chat_admin_reports(), public.chat_admin_resolve(bigint, text), public.chat_admin_bans(), public.chat_admin_unban(text),
  public.chat_admin_words(), public.chat_admin_set_words(text[]) to authenticated;
