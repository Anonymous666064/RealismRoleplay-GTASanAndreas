-- =====================================================================
-- Realism Roleplay: online mode backend (Supabase / Postgres)
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again: it only creates what is missing and replaces functions.
-- BEFORE YOU RUN IT: change the admin password on the very last line of this file.
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------- tables ----------
create table if not exists public.rr_admins (
  uid uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.rr_admins add column if not exists until timestamptz;   -- null = never expires

-- the admin page password (only its hash is stored)
create table if not exists public.rr_settings (
  key text primary key,
  value text not null
);
create table if not exists public.rr_unlock_fails (
  id bigserial primary key,
  at timestamptz not null default now()
);

create table if not exists public.rr_profiles (
  uid uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 24),
  created_at timestamptz not null default now()
);

create table if not exists public.rr_servers (
  id text primary key check (id ~ '^[a-z0-9-]{3,32}$'),
  name text not null check (char_length(name) between 3 and 40),
  visibility text not null default 'public' check (visibility in ('public', 'code', 'private')),
  code_hash text,
  owner uuid references auth.users(id) on delete cascade,
  official boolean not null default false,
  max_players int not null default 40 check (max_players between 2 and 40),
  status text not null default 'online' check (status in ('online', 'shutdown')),
  time_mode text not null default 'cycle' check (time_mode in ('cycle', 'locked')),
  time_minutes int not null default 720 check (time_minutes between 0 and 1439),
  created_at timestamptz not null default now()
);
-- secret part of each server's live channel name; only players who joined get it
alter table public.rr_servers add column if not exists channel_key text not null default md5(random()::text || clock_timestamp()::text);

create table if not exists public.rr_members (
  server_id text not null references public.rr_servers(id) on delete cascade,
  uid uuid not null references auth.users(id) on delete cascade,
  name text not null,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (server_id, uid)
);

create table if not exists public.rr_bans (
  id bigserial primary key,
  uid uuid not null references auth.users(id) on delete cascade,
  server_id text references public.rr_servers(id) on delete cascade, -- null = every server
  kind text not null check (kind in ('ban', 'timeout')),
  reason text,
  until timestamptz,                                                  -- null = permanent
  by_uid uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.rr_actions (
  id bigserial primary key,
  server_id text,            -- null = every server
  target uuid,               -- null = everyone on that server
  kind text not null check (kind in ('kick', 'ban', 'timeout', 'warn', 'jail', 'freeze', 'unfreeze', 'announce', 'time', 'shutdown')),
  payload jsonb not null default '{}'::jsonb,
  by_uid uuid,
  created_at timestamptz not null default now()
);
create index if not exists rr_actions_recent on public.rr_actions (created_at desc);

-- ---------- the 4 official servers ----------
insert into public.rr_servers (id, name, official) values
  ('ls-1', 'Los Santos #1', true),
  ('ls-2', 'Los Santos #2', true),
  ('sf-1', 'San Fierro #1', true),
  ('lv-1', 'Las Venturas #1', true)
on conflict (id) do nothing;

-- ---------- helpers ----------
-- chat messages (v7.6)
create table if not exists public.rr_chat (
  id bigserial primary key,
  scope text not null check (scope in ('server', 'global')),
  server_id text,
  server_name text,
  uid uuid not null,
  name text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists rr_chat_recent_idx on public.rr_chat (created_at desc);

create or replace function public.rr_is_admin() returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from rr_admins where uid = auth.uid() and (until is null or until > now()));
$$;

create or replace function public.rr_can_moderate(p_server text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select rr_is_admin() or exists (select 1 from rr_servers where id = p_server and owner = auth.uid());
$$;

create or replace function public.rr_online_count(p_server text) returns int
language sql stable security definer set search_path = public, extensions as $$
  select count(*)::int from rr_members where server_id = p_server and last_seen > now() - interval '45 seconds';
$$;

-- ---------- row level security ----------
alter table public.rr_admins  enable row level security;
alter table public.rr_profiles enable row level security;
alter table public.rr_servers enable row level security;
alter table public.rr_members enable row level security;
alter table public.rr_bans    enable row level security;
alter table public.rr_actions enable row level security;
alter table public.rr_settings enable row level security;
alter table public.rr_unlock_fails enable row level security;

drop policy if exists rr_admins_self on public.rr_admins;
create policy rr_admins_self on public.rr_admins for select using (uid = auth.uid());

drop policy if exists rr_profiles_read on public.rr_profiles;
create policy rr_profiles_read on public.rr_profiles for select using (true);

-- public and code servers are listed for everyone; private ones only for their owner and admins
drop policy if exists rr_servers_read on public.rr_servers;
create policy rr_servers_read on public.rr_servers for select
  using (visibility <> 'private' or owner = auth.uid() or public.rr_is_admin());
-- nobody reads the join code hash directly
revoke select on public.rr_servers from anon, authenticated;
grant select (id, name, visibility, owner, official, max_players, status, time_mode, time_minutes, created_at) on public.rr_servers to anon, authenticated;

drop policy if exists rr_members_read on public.rr_members;
create policy rr_members_read on public.rr_members for select using (uid = auth.uid() or public.rr_can_moderate(server_id));

drop policy if exists rr_bans_read on public.rr_bans;
create policy rr_bans_read on public.rr_bans for select using (uid = auth.uid() or public.rr_is_admin());

-- a player sees the actions meant for them or for everyone; admins see all
drop policy if exists rr_actions_read on public.rr_actions;
create policy rr_actions_read on public.rr_actions for select
  using (target is null or target = auth.uid() or public.rr_is_admin());
-- (no insert/update/delete policies: every change goes through the functions below)

-- ---------- player functions ----------
create or replace function public.rr_set_name(p_name text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  p_name := btrim(regexp_replace(p_name, '[^A-Za-z0-9 _.-]', '', 'g'));
  if char_length(p_name) < 2 or char_length(p_name) > 24 then raise exception 'Name must be 2 to 24 letters or numbers.'; end if;
  insert into rr_profiles (uid, name) values (auth.uid(), p_name)
  on conflict (uid) do update set name = excluded.name;
end $$;

create or replace function public.rr_servers_list() returns table (
  id text, name text, visibility text, official boolean, max_players int, status text, online int, mine boolean)
language sql stable security definer set search_path = public, extensions as $$
  select s.id, s.name, s.visibility, s.official, s.max_players, s.status, rr_online_count(s.id), s.owner = auth.uid()
  from rr_servers s
  where s.visibility <> 'private' or s.owner = auth.uid() or rr_is_admin()
  order by s.official desc, s.created_at;
$$;

create or replace function public.rr_join(p_server text, p_code text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s rr_servers; b rr_bans; nm text; n int;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into s from rr_servers where id = lower(btrim(p_server));
  if not found then raise exception 'That server does not exist.'; end if;
  if s.status <> 'online' then raise exception 'That server is shut down right now.'; end if;
  select * into b from rr_bans where uid = auth.uid() and (server_id is null or server_id = s.id)
    and (until is null or until > now()) order by until desc nulls first limit 1;
  if found then
    if b.kind = 'ban' and b.until is null then raise exception 'You are banned%.', coalesce(': ' || b.reason, ''); end if;
    raise exception 'You can join again at % UTC%.', to_char(b.until at time zone 'utc', 'YYYY-MM-DD HH24:MI'), coalesce(' (' || b.reason || ')', '');
  end if;
  if s.visibility in ('code', 'private') and s.owner is distinct from auth.uid() and not rr_is_admin() then
    if p_code is null or s.code_hash is null or s.code_hash <> crypt(btrim(p_code), s.code_hash) then raise exception 'Wrong join code.'; end if;
  end if;
  n := rr_online_count(s.id);
  if n >= s.max_players and not exists (select 1 from rr_members where server_id = s.id and uid = auth.uid() and last_seen > now() - interval '45 seconds') then
    raise exception 'That server is full (% of %).', n, s.max_players;
  end if;
  select name into nm from rr_profiles where uid = auth.uid();
  if nm is null then raise exception 'Pick a player name first.'; end if;
  delete from rr_members where uid = auth.uid() and server_id <> s.id;
  insert into rr_members (server_id, uid, name) values (s.id, auth.uid(), nm)
  on conflict (server_id, uid) do update set last_seen = now(), name = excluded.name;
  return jsonb_build_object('id', s.id, 'name', s.name, 'max_players', s.max_players, 'time_mode', s.time_mode, 'time_minutes', s.time_minutes, 'player_name', nm, 'channel', 'rr:' || s.id || ':' || s.channel_key);
end $$;

-- every ~15 s while playing; returns 'ok', or why you have to leave
create or replace function public.rr_heartbeat(p_server text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s rr_servers;
begin
  update rr_members set last_seen = now() where server_id = p_server and uid = auth.uid();
  if not found then return jsonb_build_object('state', 'removed'); end if;
  select * into s from rr_servers where id = p_server;
  if not found or s.status <> 'online' then return jsonb_build_object('state', 'shutdown'); end if;
  return jsonb_build_object('state', 'ok', 'time_mode', s.time_mode, 'time_minutes', s.time_minutes, 'online', rr_online_count(p_server), 'channel', 'rr:' || s.id || ':' || s.channel_key);
end $$;

create or replace function public.rr_leave(p_server text) returns void
language sql security definer set search_path = public, extensions as $$
  delete from rr_members where server_id = p_server and uid = auth.uid();
$$;

-- a player's own private or join-code server (one each)
create or replace function public.rr_create_server(p_name text, p_visibility text, p_code text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare sid text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_visibility not in ('code', 'private', 'public') then raise exception 'Bad server type.'; end if;
  if p_visibility <> 'public' and (p_code is null or char_length(btrim(p_code)) < 4) then raise exception 'The join code needs at least 4 characters.'; end if;
  if exists (select 1 from rr_servers where owner = auth.uid() and not official) and not rr_is_admin() then raise exception 'You already have a server. Delete it first.'; end if;
  sid := 'p-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);
  insert into rr_servers (id, name, visibility, code_hash, owner)
  values (sid, left(btrim(p_name), 40), p_visibility, case when p_visibility = 'public' then null else crypt(btrim(p_code), gen_salt('bf')) end, auth.uid());
  return sid;
end $$;

create or replace function public.rr_delete_server(p_server text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from rr_servers where id = p_server and not official and (owner = auth.uid() or rr_is_admin());
  if not found then raise exception 'You can only delete your own server.'; end if;
end $$;

-- ---------- admin functions (owner/admin only) ----------
-- kinds: kick, ban, timeout (p_minutes), warn, jail (p_minutes), freeze, unfreeze, announce (p_text), time (p_minutes = minute of day, -1 = normal cycle), shutdown, start
create or replace function public.rr_admin(p_kind text, p_server text default null, p_target uuid default null,
  p_text text default null, p_minutes int default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare until_t timestamptz;
begin
  if p_server is null then
    if not rr_is_admin() then raise exception 'Only the game owner can do that on every server.'; end if;
  elsif not rr_can_moderate(p_server) then raise exception 'You do not manage that server.'; end if;
  if p_kind in ('kick', 'ban', 'timeout', 'warn', 'jail', 'freeze', 'unfreeze') and p_target is null then raise exception 'Pick a player.'; end if;

  if p_kind in ('kick', 'ban', 'timeout') then
    if p_kind = 'timeout' then until_t := now() + make_interval(mins => greatest(1, coalesce(p_minutes, 10))); end if;
    if p_kind = 'ban' and p_minutes is not null and p_minutes > 0 then until_t := now() + make_interval(mins => p_minutes); end if;
    if p_kind <> 'kick' then
      insert into rr_bans (uid, server_id, kind, reason, until, by_uid) values (p_target, p_server, p_kind, p_text, until_t, auth.uid());
    end if;
    delete from rr_members where uid = p_target and (p_server is null or server_id = p_server);
    -- new channel name, so the removed player can't keep listening; everyone else switches on their next heartbeat
    update rr_servers set channel_key = md5(random()::text || clock_timestamp()::text) where p_server is null or id = p_server;
  elsif p_kind = 'time' then
    update rr_servers set time_mode = case when coalesce(p_minutes, -1) < 0 then 'cycle' else 'locked' end,
      time_minutes = case when coalesce(p_minutes, -1) < 0 then time_minutes else p_minutes % 1440 end
      where p_server is null or id = p_server;
  elsif p_kind = 'shutdown' then
    update rr_servers set status = 'shutdown' where p_server is null or id = p_server;
    delete from rr_members where p_server is null or server_id = p_server;
  elsif p_kind = 'start' then
    update rr_servers set status = 'online' where p_server is null or id = p_server;
    return jsonb_build_object('ok', true);
  elsif p_kind not in ('warn', 'jail', 'freeze', 'unfreeze', 'announce') then
    raise exception 'Unknown action %', p_kind;
  end if;

  insert into rr_actions (server_id, target, kind, payload, by_uid)
  values (p_server, p_target, p_kind, jsonb_build_object('text', p_text, 'minutes', p_minutes, 'until', until_t), auth.uid());
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.rr_unban(p_ban bigint) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not rr_is_admin() then raise exception 'Only the game owner can do that.'; end if;
  delete from rr_bans where id = p_ban;
end $$;

-- admin page: players online on a server (or all servers)
create or replace function public.rr_admin_players(p_server text default null) returns table (server_id text, uid uuid, name text, joined_at timestamptz, last_seen timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if p_server is null and not rr_is_admin() then raise exception 'Only the game owner can do that.'; end if;
  if p_server is not null and not rr_can_moderate(p_server) then raise exception 'You do not manage that server.'; end if;
  return query select m.server_id, m.uid, m.name, m.joined_at, m.last_seen from rr_members m
    where (p_server is null or m.server_id = p_server) and m.last_seen > now() - interval '45 seconds' order by m.name;
end $$;

create or replace function public.rr_admin_bans() returns table (id bigint, uid uuid, name text, server_id text, kind text, reason text, until timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not rr_is_admin() then raise exception 'Only the game owner can do that.'; end if;
  return query select b.id, b.uid, p.name, b.server_id, b.kind, b.reason, b.until, b.created_at from rr_bans b
    left join rr_profiles p on p.uid = b.uid where b.until is null or b.until > now() order by b.created_at desc;
end $$;

-- old actions are cleaned up so the table stays small
create or replace function public.rr_cleanup() returns void
language sql security definer set search_path = public, extensions as $$
  delete from rr_actions where created_at < now() - interval '1 day';
  delete from rr_chat where created_at < now() - interval '1 day';
  delete from rr_members where last_seen < now() - interval '10 minutes';
  delete from rr_bans where until is not null and until < now() - interval '7 days';
$$;

-- admin page: the right password unlocks the owner controls for 12 hours on that browser
create or replace function public.rr_admin_unlock(p_password text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare h text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if (select count(*) from rr_unlock_fails where at > now() - interval '10 minutes') >= 10 then
    raise exception 'Too many wrong passwords. Wait 10 minutes.';
  end if;
  select value into h from rr_settings where key = 'admin_password';
  if h is null then raise exception 'No admin password is set yet. Run the last line of schema.sql.'; end if;
  if crypt(coalesce(p_password, ''), h) <> h then
    insert into rr_unlock_fails default values;
    delete from rr_unlock_fails where at < now() - interval '1 day';
    return false;   -- (not an error, so the failed try is kept for the 10-minute limit)
  end if;
  insert into rr_admins (uid, until) values (auth.uid(), now() + interval '12 hours')
  on conflict (uid) do update set until = excluded.until;
  return true;
end $$;

create or replace function public.rr_admin_lock() returns void
language sql security definer set search_path = public, extensions as $$
  delete from rr_admins where uid = auth.uid();
$$;

-- run from the SQL Editor only (players can't call it)
create or replace function public.rr_set_admin_password(p_password text) returns text
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_password = 'CHANGE-ME-PLEASE' then raise exception 'Change CHANGE-ME-PLEASE on the last line of schema.sql to your own password, then press Run again.'; end if;
  if char_length(coalesce(p_password, '')) < 8 then raise exception 'Use at least 8 characters.'; end if;
  insert into rr_settings (key, value) values ('admin_password', crypt(p_password, gen_salt('bf')))
  on conflict (key) do update set value = excluded.value;
  delete from rr_admins where true;   -- everyone has to unlock again with the new password
  return 'Admin password set.';
end $$;

revoke execute on function public.rr_set_admin_password(text) from public, anon, authenticated;
revoke execute on function public.rr_admin_unlock(text), public.rr_admin_lock() from public, anon;
grant execute on function public.rr_admin_unlock(text), public.rr_admin_lock() to authenticated;

revoke execute on function public.rr_is_admin(), public.rr_can_moderate(text), public.rr_online_count(text), public.rr_servers_list(), public.rr_set_name(text),
  public.rr_join(text, text), public.rr_heartbeat(text), public.rr_leave(text), public.rr_create_server(text, text, text), public.rr_delete_server(text),
  public.rr_admin(text, text, uuid, text, int), public.rr_unban(bigint), public.rr_admin_players(text), public.rr_admin_bans(), public.rr_cleanup() from public, anon;
grant execute on function public.rr_servers_list(), public.rr_set_name(text), public.rr_join(text, text), public.rr_heartbeat(text),
  public.rr_leave(text), public.rr_create_server(text, text, text), public.rr_delete_server(text),
  public.rr_admin(text, text, uuid, text, int), public.rr_unban(bigint), public.rr_admin_players(text), public.rr_admin_bans(),
  public.rr_is_admin(), public.rr_can_moderate(text), public.rr_online_count(text), public.rr_cleanup() to authenticated;

-- ---------- realtime ----------
-- admin actions reach players instantly
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'rr_actions') then
    alter publication supabase_realtime add table public.rr_actions;
  end if;
end $$;

-- live channels are named rr:<server id>:<secret key>; only players who joined get the key.
-- (old private-channel rules from the first version are removed)
drop policy if exists rr_channel_read on realtime.messages;
drop policy if exists rr_channel_write on realtime.messages;


-- ---------- chat (v7.6): server chat + global chat that every server and device sees ----------
alter table public.rr_chat enable row level security;
drop policy if exists rr_chat_read on public.rr_chat;
create policy rr_chat_read on public.rr_chat for select to authenticated using (
  scope = 'global'
  or exists (select 1 from public.rr_members m where m.server_id = rr_chat.server_id and m.uid = auth.uid())
  or public.rr_is_admin());
revoke insert, update, delete on public.rr_chat from anon, authenticated;
grant select on public.rr_chat to authenticated;

-- p_global: true = every server sees it. You must be on a server to talk. 6 messages per 10 seconds.
create or replace function public.rr_chat_send(p_server text, p_global boolean, p_text text) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare mem rr_members; sname text; t text; new_id bigint;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  select * into mem from rr_members where server_id = p_server and uid = auth.uid();
  if not found then raise exception 'Join a server to chat.'; end if;
  if exists (select 1 from rr_bans b where b.uid = auth.uid() and (b.server_id is null or b.server_id = p_server)
             and (b.until is null or b.until > now())) then raise exception 'You cannot chat right now.'; end if;
  t := left(btrim(regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]', ' ', 'g')), 160);
  if t = '' then return null; end if;
  if (select count(*) from rr_chat where uid = auth.uid() and created_at > now() - interval '10 seconds') >= 6 then
    raise exception 'Slow down: wait a few seconds.'; end if;
  select name into sname from rr_servers where id = p_server;
  insert into rr_chat (scope, server_id, server_name, uid, name, body)
    values (case when p_global then 'global' else 'server' end, p_server, sname, auth.uid(), mem.name, t)
    returning id into new_id;
  return new_id;
end $$;

-- the last 40 messages from the last 2 hours of this server and of global chat
create or replace function public.rr_chat_recent(p_server text) returns setof public.rr_chat
language sql stable security definer set search_path = public, extensions as $$
  select * from (
    select * from rr_chat c
    where c.created_at > now() - interval '2 hours'
      and (c.scope = 'global' or (c.server_id = p_server and exists (select 1 from rr_members m where m.server_id = p_server and m.uid = auth.uid())))
    order by c.id desc limit 40) x
  order by id;
$$;
revoke execute on function public.rr_chat_send(text, boolean, text), public.rr_chat_recent(text) from public, anon;
grant execute on function public.rr_chat_send(text, boolean, text), public.rr_chat_recent(text) to authenticated;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'rr_chat') then
    alter publication supabase_realtime add table public.rr_chat;
  end if;
end $$;

-- =====================================================================
-- ADMIN PASSWORD: change CHANGE-ME-PLEASE below to your own password (8+ characters)
-- before pressing Run. It unlocks admin.html. To change it later, run only this line again.
-- =====================================================================
select public.rr_set_admin_password('CHANGE-ME-PLEASE');
