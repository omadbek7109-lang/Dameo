-- DAMEO 0096 (Jan 1, 2027): New Year box — "Shikoyat" no longer takes the letter away from its owner. Players pressed it
-- by mistake and lost the wish. The letter stays in the box, only marked as reported ("rep"), and reported_at is kept
-- for the moderator. Letters hidden earlier were never deleted, so they are all back in their owners' boxes at once.
-- Two functions are replaced, no row is changed. Safe to run twice.
create or replace function public._ny_box(p_uid uuid, p_force boolean default false) returns json
language plpgsql stable security definer set search_path = public as $$
declare b public.ny_boxes; is_open boolean := p_force or now() >= public.ny_opens_at();
begin
  select * into b from public.ny_boxes where owner = p_uid;
  return json_build_object(
    'now', now(), 'opens_at', public.ny_opens_at(), 'open', is_open,
    'code', b.code, 'name', b.name,
    'count', (select count(*) from public.ny_letters where owner = p_uid),
    'letters', case when is_open and b.owner is not null then
      coalesce((select json_agg(json_build_object('id', l.id, 'body', l.body, 'style', l.style, 'rep', l.reported_at is not null,
                         'from', case when l.anon then null else l.author_name end) order by l.id)
                from public.ny_letters l where l.owner = p_uid), '[]'::json) end);
end $$;

create or replace function public._ny_info(p_uid uuid, p_code text) returns json
language plpgsql stable security definer set search_path = public as $$
declare b public.ny_boxes;
begin
  select * into b from public.ny_boxes where code = upper(btrim(p_code));
  if not found then raise exception 'ny:notfound'; end if;
  return json_build_object('name', b.name, 'mine', b.owner is not distinct from p_uid, 'now', now(), 'opens_at', public.ny_opens_at(),
    'wrote', exists (select 1 from public.ny_letters where owner = b.owner and author = p_uid),
    'open', now() >= public.ny_opens_at(), 'count', (select count(*) from public.ny_letters where owner = b.owner));
end $$;
notify pgrst, 'reload schema';
