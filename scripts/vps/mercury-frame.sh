#!/bin/bash
# DAMEO: put Afsona #001's personal frame (f-afsona-001) on. 0071 gave it, but it could not go on by itself over the
# "champion" frame (0042 rule), and the champion frame is shown only to #1 of the normal rating — so no frame was visible.
# A frame he bought or another Pass frame he chose is left alone (then he can change it himself in Inventar).
set -euo pipefail
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 <<'SQL'
insert into public.pass_cosmetics (user_id, kind, id, season, until)
  select user_id, 'frame', 'f-afsona-001', 2, null from public.prestige where legend_no = 1 on conflict do nothing;
update public.profiles p set equipped_frame = null from public.prestige s
 where s.legend_no = 1 and p.id = s.user_id and p.equipped_frame is not null and p.equipped_frame_item is null;
insert into public.pass_equipped (user_id, kind, id)
  select s.user_id, 'frame', 'f-afsona-001' from public.prestige s join public.profiles p on p.id = s.user_id
   where s.legend_no = 1 and p.equipped_frame_item is null on conflict (user_id, kind) do nothing;
\pset tuples_only on
\pset format unaligned
select p.username || ': ' || case when f.frame = 'f-afsona-001' then '✓ Afsona ramkasi taqildi'
         when f.frame is null then '✗ ramka ko''rinmayapti — Claudega yozing'
         else '• o''zi tanlagan boshqa ramka turibdi (' || f.frame || ') — Inventardan almashtirishi mumkin' end
  from public.prestige s join public.profiles p on p.id = s.user_id left join public.frames_active() f on f.user_id = p.id where s.legend_no = 1;
SQL
