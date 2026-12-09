-- DAMEO 0065 (Dec 9, 2026): players can add to their own complaint / suggestion while it is still open.
-- Request: "show my sent questions in full in the app, and let us add details later".
-- report_add(p_id, p_text) appends "➕ DD.MM HH:MI: text" to the body of my own report while it is open or in review
-- (reports are kept up to 4000 characters in total). The app now shows the whole text of "Mening murojaatlarim".

alter table public.reports drop constraint if exists reports_body_check;
alter table public.reports add constraint reports_body_check check (length(body) between 3 and 4000);

create or replace function public.report_add(p_id uuid, p_text text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.reports; txt text := trim(coalesce(p_text, ''));
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if length(txt) < 3 or length(txt) > 500 then raise exception 'bad length'; end if;
  select * into r from public.reports where id = p_id and reporter_id = uid for update;
  if not found then raise exception 'report not found'; end if;
  if r.status not in ('open', 'in_review') then raise exception 'report closed'; end if;
  if length(r.body) + length(txt) + 20 > 4000 then raise exception 'too long'; end if;
  update public.reports
     set body = r.body || E'\n\n➕ ' || to_char(now() at time zone 'Asia/Tashkent', 'DD.MM HH24:MI') || ': ' || txt
   where id = r.id;
  return json_build_object('ok', true);
end $$;
revoke all on function public.report_add(uuid, text) from public, anon;
grant execute on function public.report_add(uuid, text) to authenticated;
