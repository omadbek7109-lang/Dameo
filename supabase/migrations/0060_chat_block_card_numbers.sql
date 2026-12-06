-- DAMEO 0060 (Dec 6, 2026): no card numbers in chats. A player was asking opponents for money and posting a card
-- number in the match chat. The shared chat guard (players' match chat and spectators' live chat) now refuses a text
-- message with 16 or more digits in it, however they are spaced ("8600 1234 ...", "8600-1234-...").
-- Same function as 0013 plus that one check; messages already sent are not changed.

create or replace function public._chat_guard(p_uid uuid, p_body text, p_kind text) returns text
language plpgsql security definer set search_path = public as $$
declare b text := regexp_replace(trim(coalesce(p_body, '')), '\s+', ' ', 'g');
begin
  if p_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public._is_banned(p_uid) then raise exception 'account restricted'; end if;
  if (select muted_until > now() from public.profiles where id = p_uid) then raise exception 'muted'; end if;
  if p_kind = 'emoji' then
    if b not in ('😂', '🔥', '👏', '😮', '😎', '🤝', '❤️') then raise exception 'bad emoji'; end if;
  elsif p_kind = 'text' then
    if length(b) < 1 or length(b) > 200 then raise exception 'bad length'; end if;
    if length(regexp_replace(b, '[^0-9]', '', 'g')) >= 16 then raise exception 'card number not allowed'; end if;
  end if;
  return b;
end $$;
