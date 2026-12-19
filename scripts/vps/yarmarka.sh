#!/bin/bash
# DAMEO: who bought what at the Winter Fair (read-only). Installs itself as the command `yarmarka`:
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/yarmarka.sh -o /usr/local/bin/yarmarka && chmod +x /usr/local/bin/yarmarka && yarmarka
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1)
docker exec -i "$DB" psql -U postgres -d postgres -q -P pager=off -P footer=off <<'SQL'
set default_transaction_read_only = on;
\echo === JAMI
select count(*) as sotildi, count(distinct user_id) as odam, coalesce(sum(stars),0) as stars, coalesce(sum(coins),0) as coin
from public.fair_orders where status = 'paid';
\echo === KIM NIMA OLDI (oxirgi 40 ta)
select to_char(o.paid_at at time zone 'Asia/Tashkent','DD.MM HH24:MI') as vaqt, left(p.username,14) as kim, left(f.name_uz,16) as nima,
  case when o.pay = 'stars' then o.stars || ' stars' else o.coins || ' coin' end as narx
from public.fair_orders o join public.profiles p on p.id = o.user_id join public.fair_offers f on f.kind = o.kind and f.id = o.item_id
where o.status = 'paid' order by o.paid_at desc limit 40;
\echo === ENG KOP SOTILGANI
select left(f.name_uz,20) as nima, case f.kind when 'piece' then 'toplam' when 'board' then 'doska' else 'ramka' end as turi,
  count(*) as dona, sum(o.stars) as stars
from public.fair_orders o join public.fair_offers f on f.kind = o.kind and f.id = o.item_id
where o.status = 'paid' group by f.name_uz, f.kind order by 3 desc, 4 desc;
\echo === TOLOVDA MUAMMO (bosh bolsa, hammasi joyida)
select left(p.username,14) as kim, p.tg_id, o.item_id, o.stars, o.status_reason
from public.fair_orders o join public.profiles p on p.id = o.user_id where o.status_reason is not null;
SQL
