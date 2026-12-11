-- DAMEO 0069 (Dec 12, 2026): Event modes with tickets 🎟 + the Arena live chat. Built and tested in the beta first.
-- Needs 0068 (event_tickets wallet). Additive: new tables and functions only, nothing existing is changed.
--
-- EVENT TICKETS
--  * Every player starts with 5 free tickets (the wallet row is made on first use, with 5 in it).
--  * A game costs: Hamma damka / Teskari 1, Savolli shashka / Bomb / Fog 2, "Meni qanchalar bilasan?" 5 (each player).
--    event_enter charges once per game pass (a double tap, a reload or a re-join never charges twice).
--  * Ticket packs for Telegram Stars (50 = 12 ⭐, 100 = 25 ⭐, 250 = 50 ⭐): paid through the bot like the Premium Pass,
--    payload 'tk:<order id>'. So'm payments are NOT in the app: the player writes to @dameo_moderator and an admin
--    adds the tickets (admin_tickets_grant, logged in the audit).
--  * Prizes never come from ticket money.
-- ARENA CHAT
--  * One public room for all players. Same guard as the other chats (ban, mute, 1–200 chars, no card numbers) plus:
--    no links / @usernames, slow mode 1 message per 10 s, no repeats within 60 s, at most 20 messages in 10 minutes.
--    The swear / insult / begging / ads word filter runs in the app before sending (the word list ships only as hashes).
--  * A message can carry an Event room invite (5-letter code + mode): the chat shows a "Kirish" button.
--  * 3 reports from different players hide a message; moderators can hide any message and mute the author.
--  * New messages are announced on the public Realtime topic 'achat' (the message itself, public data only).

/* ================================================================= tickets */
create or replace function public._tickets_add(p_uid uuid, p_n int) returns int
language sql security definer set search_path = public as $$
  insert into public.event_tickets as t (user_id, tickets) values (p_uid, 5 + greatest(p_n, 0))   -- a new wallet starts with 5
  on conflict (user_id) do update set tickets = t.tickets + greatest(p_n, 0), updated_at = now()
  returning tickets
$$;
revoke all on function public._tickets_add(uuid, int) from public, anon, authenticated;

create or replace function public._ticket_cost(p_mode text) returns int
language sql immutable set search_path = public as $$
  select case p_mode when 'kings' then 1 when 'reverse' then 1 when 'quiz' then 2 when 'bomb' then 2 when 'fog' then 2
                     when 'trivia' then 5 end
$$;

create table if not exists public.event_entries (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  pass       text not null,
  mode       text not null,
  cost       int  not null,
  online     boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, pass)
);
create index if not exists event_entries_at_idx on public.event_entries (created_at desc);
alter table public.event_entries enable row level security;
revoke all on public.event_entries from anon, authenticated;

-- my tickets (makes the wallet with the 5 free tickets on the first visit)
create or replace function public.event_me() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  n := public._tickets_add(uid, 0);
  return json_build_object('tickets', n,
    'games', (select count(*) from public.event_entries e where e.user_id = uid));
end $$;

-- pay for one Event game. p_pass: one id per game ('b:<random>' vs the bot, 'room:<CODE>:<player>' online)
create or replace function public.event_enter(p_mode text, p_pass text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c int := public._ticket_cost(p_mode); n int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public._is_banned(uid) then raise exception 'account restricted'; end if;
  if c is null then return json_build_object('ok', false, 'error', 'mode'); end if;
  if p_pass is null or p_pass !~ '^[A-Za-z0-9:_-]{4,64}$' then return json_build_object('ok', false, 'error', 'pass'); end if;
  perform public._tickets_add(uid, 0);
  perform pg_advisory_xact_lock(hashtextextended('ev:' || uid::text, 0));
  if exists (select 1 from public.event_entries e where e.user_id = uid and e.pass = p_pass) then
    return json_build_object('ok', true, 'charged', false, 'tickets', (select tickets from public.event_tickets where user_id = uid));
  end if;
  update public.event_tickets set tickets = tickets - c, updated_at = now() where user_id = uid and tickets >= c returning tickets into n;
  if not found then
    return json_build_object('ok', false, 'error', 'no_tickets', 'need', c, 'tickets', (select tickets from public.event_tickets where user_id = uid));
  end if;
  insert into public.event_entries (user_id, pass, mode, cost, online) values (uid, p_pass, p_mode, c, p_pass like 'room:%');
  return json_build_object('ok', true, 'charged', true, 'cost', c, 'tickets', n);
end $$;

/* ---------------------------------------------------------------- ticket packs for Telegram Stars */
create table if not exists public.ticket_orders (
  id                         uuid primary key default gen_random_uuid(),
  user_id                    uuid not null references public.profiles(id) on delete cascade,
  pack                       text not null,
  tickets                    int  not null check (tickets > 0),
  stars                      int  not null check (stars > 0),
  status                     text not null default 'pending' check (status in ('pending', 'paid', 'rejected', 'refunded')),
  status_reason              text,
  tg_user_id                 bigint,
  telegram_payment_charge_id text unique,
  provider_payment_charge_id text,
  raw                        jsonb,
  created_at                 timestamptz not null default now(),
  paid_at                    timestamptz
);
create index if not exists ticket_orders_user_idx on public.ticket_orders (user_id, created_at desc);
alter table public.ticket_orders enable row level security;
revoke all on public.ticket_orders from anon, authenticated;

create or replace function public._ticket_pack(p_pack text, out tickets int, out stars int)
language sql immutable set search_path = public as $$
  select case p_pack when 'p50' then 50 when 'p100' then 100 when 'p250' then 250 end,
         case p_pack when 'p50' then 12 when 'p100' then 25 when 'p250' then 50 end
$$;

create or replace function public.ticket_order_create(p_user uuid, p_pack text) returns json
language plpgsql security definer set search_path = public as $$
declare pk record; o public.ticket_orders; tgid bigint;
begin
  if public._is_banned(p_user) then raise exception 'account restricted'; end if;
  select * into pk from public._ticket_pack(p_pack);
  if pk.tickets is null then raise exception 'pack not found'; end if;
  if (select count(*) from public.ticket_orders where user_id = p_user and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'too many orders';
  end if;
  select tg_id into tgid from public.profiles where id = p_user;
  insert into public.ticket_orders (user_id, pack, tickets, stars, tg_user_id) values (p_user, p_pack, pk.tickets, pk.stars, tgid) returning * into o;
  return json_build_object('order_id', o.id, 'stars', o.stars, 'tickets', o.tickets);
end $$;

create or replace function public.ticket_payment_precheck(p_order uuid, p_stars int, p_currency text, p_tg bigint) returns text
language plpgsql security definer set search_path = public as $$
declare o public.ticket_orders;
begin
  select * into o from public.ticket_orders where id = p_order;
  if not found then return 'order not found'; end if;
  if o.status <> 'pending' then return 'order is ' || o.status; end if;
  if o.created_at < now() - interval '1 day' then return 'order expired'; end if;
  if p_currency <> 'XTR' or p_stars <> o.stars then return 'amount mismatch'; end if;
  if o.tg_user_id is distinct from p_tg then return 'wrong account'; end if;
  return null;
end $$;

create or replace function public.ticket_payment_complete(p_order uuid, p_charge text, p_provider_charge text, p_stars int, p_tg bigint, p_raw jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare o public.ticket_orders; n int;
begin
  if p_charge is null or length(p_charge) < 4 then raise exception 'charge id required'; end if;
  if exists (select 1 from public.ticket_orders where telegram_payment_charge_id = p_charge) then
    return json_build_object('ok', true, 'duplicate', true);
  end if;
  select * into o from public.ticket_orders where id = p_order for update;
  if not found then return json_build_object('ok', false, 'error', 'order not found'); end if;
  if o.status in ('paid', 'refunded') then return json_build_object('ok', true, 'duplicate', true); end if;
  if p_stars <> o.stars or o.tg_user_id is distinct from p_tg then
    update public.ticket_orders set status_reason = 'needs review: paid amount/account mismatch', raw = p_raw,
           telegram_payment_charge_id = p_charge, provider_payment_charge_id = p_provider_charge where id = o.id;
    return json_build_object('ok', false, 'error', 'needs review');
  end if;
  update public.ticket_orders set status = 'paid', status_reason = null, paid_at = now(), telegram_payment_charge_id = p_charge,
         provider_payment_charge_id = p_provider_charge, raw = p_raw where id = o.id;
  n := public._tickets_add(o.user_id, o.tickets);
  return json_build_object('ok', true, 'user_id', o.user_id, 'tickets', o.tickets, 'balance', n);
end $$;

-- so'm orders through @dameo_moderator: an admin adds (or takes back) tickets by hand, with a reason (audit)
create or replace function public.admin_tickets_grant(p_user uuid, p_n int, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := public._admin_require('balance.adjust'); r text := public._need_reason(p_reason); n int;
begin
  if p_n is null or p_n = 0 or abs(p_n) > 10000 then raise exception 'bad amount'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'user not found'; end if;
  perform public._tickets_add(p_user, 0);
  update public.event_tickets set tickets = greatest(0, tickets + p_n), updated_at = now() where user_id = p_user returning tickets into n;
  perform public._audit(uid, 'tickets.grant', 'user', p_user::text, r, jsonb_build_object('tickets', p_n, 'balance', n));
  return json_build_object('ok', true, 'tickets', n);
end $$;

create or replace function public.admin_tickets_of(p_user uuid) returns int
language plpgsql security definer set search_path = public as $$
declare uid uuid := public._admin_require('users.view');
begin
  return coalesce((select tickets from public.event_tickets where user_id = p_user), 5);
end $$;

/* ================================================================= Arena chat */
create table if not exists public.arena_chat_messages (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  body        text not null,
  reply_to    bigint references public.arena_chat_messages(id) on delete set null,
  invite_code text check (invite_code is null or invite_code ~ '^[A-Z2-9]{5}$'),
  invite_mode text check (invite_mode is null or public._ticket_cost(invite_mode) is not null),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists arena_chat_idx on public.arena_chat_messages (id desc) where not hidden;
create index if not exists arena_chat_user_idx on public.arena_chat_messages (user_id, created_at desc);
alter table public.arena_chat_messages enable row level security;
revoke all on public.arena_chat_messages from anon, authenticated;

create table if not exists public.arena_chat_reports (
  message_id bigint not null references public.arena_chat_messages(id) on delete cascade,
  user_id    uuid   not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.arena_chat_reports enable row level security;
revoke all on public.arena_chat_reports from anon, authenticated;

create or replace function public._achat_row(p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', c.id, 'user_id', c.user_id, 'name', p.username, 'avatar', p.avatar, 'rating', p.rating,
    'body', c.body, 'at', (extract(epoch from c.created_at) * 1000)::bigint,
    'invite_code', c.invite_code, 'invite_mode', c.invite_mode,
    'reply', (select json_build_object('name', rp.username, 'body', left(r.body, 80))
                from public.arena_chat_messages r join public.profiles rp on rp.id = r.user_id where r.id = c.reply_to and not r.hidden))
  from public.arena_chat_messages c join public.profiles p on p.id = c.user_id
  where c.id = p_id and not c.hidden
$$;
revoke all on function public._achat_row(bigint) from public, anon, authenticated;

create or replace function public.arena_chat_recent(p_after bigint default 0, p_limit int default 60) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public._achat_row(x.id) order by x.id), '[]'::json) from (
    select c.id from public.arena_chat_messages c
     where not c.hidden and c.id > coalesce(p_after, 0) and c.created_at > now() - interval '3 days'
       and not public._is_banned(c.user_id)
     order by c.id desc limit greatest(1, least(coalesce(p_limit, 60), 100))) x
$$;

create or replace function public.arena_chat_send(p_body text, p_reply bigint default null, p_code text default null, p_mode text default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); b text; last timestamptz; nid bigint; code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  begin
    b := public._chat_guard(uid, p_body, 'text');
  exception when others then
    return json_build_object('ok', false, 'error',
      case when sqlerrm like '%card%' then 'card' when sqlerrm like '%muted%' then 'muted' when sqlerrm like '%restricted%' then 'restricted'
           when sqlerrm like '%length%' then 'length' else 'bad' end);
  end;
  if b ~* '(https?://|www\.|t\.me/|telegram\.me|\m[a-z0-9-]+\.(uz|com|ru|net|org|me|io|app|xyz)\M|@[a-z0-9_]{4,})' then
    return json_build_object('ok', false, 'error', 'link');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('achat:' || uid::text, 0));
  select max(created_at) into last from public.arena_chat_messages where user_id = uid;
  if last > now() - interval '10 seconds' then
    return json_build_object('ok', false, 'error', 'slow', 'wait_ms', (extract(epoch from (last + interval '10 seconds' - now())) * 1000)::int);
  end if;
  if (select count(*) from public.arena_chat_messages where user_id = uid and created_at > now() - interval '10 minutes') >= 20 then
    return json_build_object('ok', false, 'error', 'slow', 'wait_ms', 60000);
  end if;
  if exists (select 1 from public.arena_chat_messages where user_id = uid and lower(body) = lower(b) and created_at > now() - interval '60 seconds') then
    return json_build_object('ok', false, 'error', 'duplicate');
  end if;
  if code is not null and (code !~ '^[A-Z2-9]{5}$' or public._ticket_cost(p_mode) is null) then
    return json_build_object('ok', false, 'error', 'invite');
  end if;
  if p_reply is not null and not exists (select 1 from public.arena_chat_messages where id = p_reply and not hidden) then p_reply := null; end if;
  insert into public.arena_chat_messages (user_id, body, reply_to, invite_code, invite_mode)
  values (uid, b, p_reply, code, case when code is not null then p_mode end) returning id into nid;
  return json_build_object('ok', true, 'message', public._achat_row(nid));
end $$;

create or replace function public.arena_chat_report(p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if exists (select 1 from public.arena_chat_messages where id = p_id and user_id = uid) then return json_build_object('ok', false, 'error', 'own'); end if;
  insert into public.arena_chat_reports (message_id, user_id) values (p_id, uid) on conflict do nothing;
  select count(*) into n from public.arena_chat_reports where message_id = p_id;
  if n >= 3 then
    update public.arena_chat_messages set hidden = true where id = p_id and not hidden;
    if found then perform public._rt_emit('achat', 'hide', jsonb_build_object('id', p_id)); end if;
  end if;
  return json_build_object('ok', true, 'hidden', n >= 3);
end $$;

-- moderators: hide a message (and see who wrote it)
create or replace function public.admin_arena_chat_hide(p_id bigint, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := public._admin_require('chat.moderate'); r text := public._need_reason(p_reason); who uuid;
begin
  update public.arena_chat_messages set hidden = true where id = p_id returning user_id into who;
  if not found then raise exception 'message not found'; end if;
  perform public._audit(uid, 'achat.hide', 'user', who::text, r, jsonb_build_object('message', p_id));
  perform public._rt_emit('achat', 'hide', jsonb_build_object('id', p_id));
  return json_build_object('ok', true, 'user_id', who);
end $$;

-- how many players are online now (the chat header)
create or replace function public.arena_chat_online() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.profiles where last_seen > now() - interval '3 minutes'
$$;

-- live: every new message goes out on the public 'achat' topic (public data only)
create or replace function public._rt_arena_chat() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._rt_emit('achat', 'msg', public._achat_row(new.id)::jsonb);
  return null;
end $$;
create or replace trigger rt_arena_chat after insert on public.arena_chat_messages for each row execute function public._rt_arena_chat();

/* ================================================================= grants */
revoke all on function public._ticket_cost(text), public.event_me(), public.event_enter(text, text),
  public._ticket_pack(text), public.ticket_order_create(uuid, text), public.ticket_payment_precheck(uuid, int, text, bigint),
  public.ticket_payment_complete(uuid, text, text, int, bigint, jsonb), public.admin_tickets_grant(uuid, int, text),
  public.admin_tickets_of(uuid), public.arena_chat_recent(bigint, int), public.arena_chat_send(text, bigint, text, text),
  public.arena_chat_report(bigint), public.admin_arena_chat_hide(bigint, text), public._rt_arena_chat(), public.arena_chat_online() from public, anon, authenticated;
grant execute on function public._ticket_cost(text) to authenticated, service_role;
grant execute on function public.event_me(), public.event_enter(text, text), public.arena_chat_recent(bigint, int),
  public.arena_chat_send(text, bigint, text, text), public.arena_chat_report(bigint), public.arena_chat_online(),
  public.admin_tickets_grant(uuid, int, text), public.admin_tickets_of(uuid), public.admin_arena_chat_hide(bigint, text) to authenticated;
grant execute on function public.ticket_order_create(uuid, text), public.ticket_payment_precheck(uuid, int, text, bigint),
  public.ticket_payment_complete(uuid, text, text, int, bigint, jsonb) to service_role;
