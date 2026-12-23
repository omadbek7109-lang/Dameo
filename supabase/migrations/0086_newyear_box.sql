-- DAMEO 0086 (Dec 23, 2026): 🎁 "Yangi yil qutisi" (New Year box). A player opens a box and shares its link; friends
-- write sealed wishes (one letter per account per box, up to 500 characters); every letter opens on 31 December at
-- 23:59 Tashkent, and the bot tells the owners. Nobody can read the tables: all goes through the functions below, and
-- the letter TEXT leaves the database only after ny_opens_at().
-- Additive only: new tables and functions; nothing that exists is changed. Safe to run twice.
create table if not exists public.ny_boxes (
  owner      uuid primary key references public.profiles(id) on delete cascade,
  name       text not null check (length(name) between 1 and 40),
  code       text not null unique,
  created_at timestamptz not null default now(),
  notified_at timestamptz,              -- the bot's "your box is open" message
  notify_claimed_at timestamptz,
  notify_attempts int not null default 0,
  notify_error text
);
create table if not exists public.ny_letters (
  id          bigint generated always as identity primary key,
  owner       uuid not null references public.ny_boxes(owner) on delete cascade,
  author      uuid not null references public.profiles(id) on delete cascade,
  author_name text not null,
  anon        boolean not null default false,
  body        text not null check (length(body) between 2 and 500),
  style       smallint not null default 0 check (style between 0 and 3), -- the handwriting the author picked
  created_at  timestamptz not null default now(),
  reported_at timestamptz
);
create unique index if not exists ny_letters_once_idx on public.ny_letters (owner, author); -- one letter per account per box
create index if not exists ny_letters_owner_idx on public.ny_letters (owner, id);
create index if not exists ny_letters_author_idx on public.ny_letters (author, created_at);
alter table public.ny_boxes enable row level security;
alter table public.ny_letters enable row level security;
revoke all on public.ny_boxes, public.ny_letters from public, anon, authenticated;
grant select on public.ny_boxes to service_role; -- the bot greets with the box owner's name

/* the one moment everything depends on: 31 December 2026, 23:59 Tashkent */
create or replace function public.ny_opens_at() returns timestamptz language sql immutable as $$ select timestamptz '2026-12-31 23:59:00+05' $$;

create or replace function public._ny_box(p_uid uuid, p_force boolean default false) returns json
language plpgsql stable security definer set search_path = public as $$
declare b public.ny_boxes; is_open boolean := p_force or now() >= public.ny_opens_at();
begin
  select * into b from public.ny_boxes where owner = p_uid;
  return json_build_object(
    'now', now(), 'opens_at', public.ny_opens_at(), 'open', is_open,
    'code', b.code, 'name', b.name,
    'count', (select count(*) from public.ny_letters where owner = p_uid and reported_at is null),
    'letters', case when is_open and b.owner is not null then
      coalesce((select json_agg(json_build_object('id', l.id, 'body', l.body, 'style', l.style, 'from', case when l.anon then null else l.author_name end) order by l.id)
                from public.ny_letters l where l.owner = p_uid and l.reported_at is null), '[]'::json) end);
end $$;

create or replace function public._ny_create(p_uid uuid, p_name text) returns json
language plpgsql security definer set search_path = public as $$
declare a constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40);
begin
  if p_uid is null then raise exception 'ny:auth'; end if;
  if now() >= public.ny_opens_at() then raise exception 'ny:closed'; end if;
  if nm = '' then nm := 'DAMEO'; end if;
  for i in 1..8 loop
    select string_agg(substr(a, 1 + floor(random() * length(a))::int, 1), '') into c from generate_series(1, 8);
    begin
      insert into public.ny_boxes (owner, name, code) values (p_uid, nm, c)
      on conflict (owner) do update set name = excluded.name;
      exit;
    exception when unique_violation then null; -- the code is taken: try another one
    end;
  end loop;
  return public._ny_box(p_uid);
end $$;

create or replace function public._ny_info(p_uid uuid, p_code text) returns json
language plpgsql stable security definer set search_path = public as $$
declare b public.ny_boxes;
begin
  select * into b from public.ny_boxes where code = upper(btrim(p_code));
  if not found then raise exception 'ny:notfound'; end if;
  return json_build_object('name', b.name, 'mine', b.owner is not distinct from p_uid, 'now', now(), 'opens_at', public.ny_opens_at(),
    'wrote', exists (select 1 from public.ny_letters where owner = b.owner and author = p_uid),
    'open', now() >= public.ny_opens_at(), 'count', (select count(*) from public.ny_letters where owner = b.owner and reported_at is null));
end $$;

create or replace function public._ny_send(p_uid uuid, p_name text, p_code text, p_body text, p_anon boolean, p_style int) returns json
language plpgsql security definer set search_path = public as $$
declare b public.ny_boxes; t text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g')); nm text := left(btrim(coalesce(p_name, '')), 40);
begin
  if p_uid is null then raise exception 'ny:auth'; end if;
  if public._is_banned(p_uid) or (select muted_until > now() from public.profiles where id = p_uid) then raise exception 'ny:restricted'; end if;
  if now() >= public.ny_opens_at() then raise exception 'ny:closed'; end if;
  select * into b from public.ny_boxes where code = upper(btrim(p_code)) for update; -- the lock also keeps the limits exact
  if not found then raise exception 'ny:notfound'; end if;
  if b.owner = p_uid then raise exception 'ny:self'; end if;
  if length(t) < 2 then raise exception 'ny:empty'; end if;
  if length(t) > 500 then raise exception 'ny:long'; end if;
  if t ~* '(https?://|www\.|t\.me/|@[a-z0-9_]{4,}|\m[a-z0-9-]+\.(uz|com|ru|net|org|me|io|app|xyz)\M)' or t ~ '(\d[\s.-]*){15}\d' then raise exception 'ny:blocked'; end if;
  -- one letter per person in one box (other people's boxes are free to write to)
  if exists (select 1 from public.ny_letters where owner = b.owner and author = p_uid) then raise exception 'ny:once'; end if;
  if (select count(*) from public.ny_letters where author = p_uid and created_at > now() - interval '1 day') >= 40 then raise exception 'ny:limit'; end if;
  if (select count(*) from public.ny_letters where owner = b.owner) >= 1000 then raise exception 'ny:full'; end if;
  insert into public.ny_letters (owner, author, author_name, anon, body, style)
  values (b.owner, p_uid, case when nm = '' then 'DAMEO' else nm end, coalesce(p_anon, false), t, case when p_style between 0 and 3 then p_style else 0 end);
  return json_build_object('ok', true, 'count', (select count(*) from public.ny_letters where owner = b.owner and reported_at is null));
end $$;

/* "Shikoyat": the owner hides a letter from the box; it stays in the table for the moderator */
create or replace function public._ny_report(p_uid uuid, p_id bigint) returns void
language sql security definer set search_path = public as $$
  update public.ny_letters set reported_at = now() where id = p_id and owner = p_uid and reported_at is null and p_uid is not null;
$$;
revoke all on function public._ny_box(uuid, boolean), public._ny_create(uuid, text), public._ny_info(uuid, text),
  public._ny_send(uuid, text, text, text, boolean, int), public._ny_report(uuid, bigint) from public, anon, authenticated;

-- ---------- what the app calls: the signed-in player only ----------
create or replace function public._ny_name(p_uid uuid) returns text language sql stable security definer set search_path = public as $$ select username from public.profiles where id = p_uid $$;
revoke all on function public._ny_name(uuid) from public, anon, authenticated;
create or replace function public.ny_box() returns json language sql security definer set search_path = public as $$ select public._ny_box(auth.uid()) $$;
create or replace function public.ny_box_create() returns json language sql security definer set search_path = public as $$ select public._ny_create(auth.uid(), public._ny_name(auth.uid())) $$;
create or replace function public.ny_box_info(p_code text) returns json language sql security definer set search_path = public as $$ select public._ny_info(auth.uid(), p_code) $$;
create or replace function public.ny_letter_send(p_code text, p_body text, p_anon boolean, p_style int default 0) returns json language sql security definer set search_path = public as $$ select public._ny_send(auth.uid(), public._ny_name(auth.uid()), p_code, p_body, p_anon, p_style) $$;
create or replace function public.ny_letter_report(p_id bigint) returns void language sql security definer set search_path = public as $$ select public._ny_report(auth.uid(), p_id) $$;
revoke all on function public.ny_box(), public.ny_box_create(), public.ny_box_info(text), public.ny_letter_send(text, text, boolean, int), public.ny_letter_report(bigint) from public, anon;
grant execute on function public.ny_box(), public.ny_box_create(), public.ny_box_info(text), public.ny_letter_send(text, text, boolean, int), public.ny_letter_report(bigint) to authenticated;

-- ---------- 23:59: the bot tells every owner with letters (edge function newyear-notify, service role only) ----------
create or replace function public._ny_pending() returns bigint language sql stable security definer set search_path = public as $$
  select count(*) from public.ny_boxes b join public.profiles p on p.id = b.owner
   where p.tg_id is not null and b.notified_at is null and b.notify_error is null and b.notify_attempts < 8
     and (b.notify_claimed_at is null or b.notify_claimed_at < now() - interval '3 minutes')
     and exists (select 1 from public.ny_letters l where l.owner = b.owner and l.reported_at is null);
$$;
-- take the next owners (a claim lasts 3 minutes, so two runs never write to the same person)
create or replace function public.ny_notify_claim(p_n int default 10) returns table (owner uuid, tg_id bigint, name text, letters bigint)
language plpgsql security definer set search_path = public as $$
begin
  if now() < public.ny_opens_at() or now() > public.ny_opens_at() + interval '12 hours' then return; end if;
  return query
  with pick as (
    select b.owner from public.ny_boxes b join public.profiles p on p.id = b.owner
     where p.tg_id is not null and b.notified_at is null and b.notify_error is null and b.notify_attempts < 8
       and (b.notify_claimed_at is null or b.notify_claimed_at < now() - interval '3 minutes')
       and exists (select 1 from public.ny_letters l where l.owner = b.owner and l.reported_at is null)
     order by b.created_at limit least(greatest(p_n, 1), 50) for update of b skip locked
  ), upd as (
    update public.ny_boxes b set notify_claimed_at = now(), notify_attempts = b.notify_attempts + 1 from pick where b.owner = pick.owner returning b.owner, b.name
  )
  select u.owner, p.tg_id::bigint, u.name, (select count(*) from public.ny_letters l where l.owner = u.owner and l.reported_at is null)
    from upd u join public.profiles p on p.id = u.owner;
end $$;
-- p_error: a final refusal (the bot is blocked); neither ok nor error = try again later
create or replace function public.ny_notify_done(p_owner uuid, p_ok boolean, p_error text default null) returns void
language sql security definer set search_path = public as $$
  update public.ny_boxes set notified_at = case when p_ok then now() end, notify_error = case when p_ok then null else left(p_error, 200) end where owner = p_owner;
$$;
-- every minute: does nothing until 23:59, then wakes the sender while somebody is waiting; removes itself afterwards
create or replace function public.ny_notify_tick() returns text language plpgsql security definer set search_path = public as $$
begin
  if now() < public.ny_opens_at() then return 'early'; end if;
  if now() > public.ny_opens_at() + interval '12 hours' then
    if exists (select 1 from pg_extension where extname = 'pg_cron') then execute $q$select cron.unschedule('dameo-ny-box')$q$; end if;
    return 'over';
  end if;
  if public._ny_pending() = 0 then return 'idle'; end if;
  if exists (select 1 from pg_extension where extname = 'pg_net') then
    execute $q$select net.http_post(url := 'http://kong:8000/functions/v1/newyear-notify', body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb)$q$;
  end if;
  return 'sent';
end $$;
revoke all on function public._ny_pending(), public.ny_notify_claim(int), public.ny_notify_done(uuid, boolean, text), public.ny_notify_tick() from public, anon, authenticated;
grant execute on function public.ny_notify_claim(int), public.ny_notify_done(uuid, boolean, text) to service_role;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and now() < public.ny_opens_at() + interval '12 hours' then
    perform cron.schedule('dameo-ny-box', '* * * * *', 'select public.ny_notify_tick()');
  end if;
end $$;
notify pgrst, 'reload schema';
