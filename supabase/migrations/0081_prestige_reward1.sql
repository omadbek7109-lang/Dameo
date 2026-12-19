-- DAMEO 0081 (Dec 19, 2026): the promised 3 000 coins for Prestige I are paid by the server itself, once per player.
-- Paid when the level goes from 0 to 1 or higher (trigger), and now for those who already have it — unless an admin has
-- already credited 3 000 coins by hand since the Prestige launch (12 Dec). Safe to run twice (idempotency key).
create or replace function public._prestige_reward1(p_user uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.wallet_transactions where user_id = p_user and idem_key = 'prestige:1') then return false; end if;
  if exists (select 1 from public.wallet_transactions where user_id = p_user and kind = 'admin_credit' and amount = 3000
               and created_at >= '2026-12-12 00:00+05') then return false; end if;
  perform public._wallet_apply(p_user, 3000, 'reward', 'prestige', '1', 'prestige:1', 'Prestige I', null);
  return true;
end $$;
create or replace function public._prestige_reward_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._prestige_reward1(new.user_id);
  return null;
end $$;
revoke all on function public._prestige_reward1(uuid), public._prestige_reward_trg() from public, anon, authenticated;
drop trigger if exists prestige_reward1 on public.prestige;
create trigger prestige_reward1 after update of level on public.prestige
  for each row when (new.level >= 1 and old.level < 1) execute function public._prestige_reward_trg();

select p.username as oyinchi, s.level as prestige,
       case when public._prestige_reward1(s.user_id) then '3000 coin hozir berildi' else 'avval berilgan' end as natija
  from public.prestige s join public.profiles p on p.id = s.user_id where s.level >= 1;
