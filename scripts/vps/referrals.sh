#!/bin/bash
# DAMEO: referral overview right in the terminal (read-only).
#   dameo-referrals            — totals + top 25 inviters
#   dameo-referrals <player>   — one inviter's invited people (username, Telegram id or part of the name)
# Install once:  curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/referrals.sh -o /usr/local/bin/dameo-referrals && chmod +x /usr/local/bin/dameo-referrals
set -euo pipefail
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
PSQL=(docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -P pager=off)

if [ $# -eq 0 ]; then
  echo "=== Umumiy ==="
  "${PSQL[@]}" <<'SQL'
select count(*)                                              as "jami chaqirilgan",
       count(*) filter (where p.rated_games >= 2)            as "2+ o'yin",
       count(*) filter (where coalesce(p.rated_games,0) = 0) as "o'ynamagan",
       count(*) filter (where r.created_at > now() - interval '7 days') as "oxirgi 7 kun",
       count(distinct r.inviter_id)                          as "chaqiruvchilar"
  from public.referrals r join public.profiles p on p.id = r.invitee_id;
SQL
  echo "=== Eng ko'p chaqirganlar (top 25) ==="
  "${PSQL[@]}" <<'SQL'
select coalesce(i.username, i.tg_id::text)                          as "kim",
       i.tg_id                                                      as "telegram id",
       count(*)                                                     as "chaqirgan",
       count(*) filter (where p.rated_games >= 2)                   as "2+ o'yin",
       count(*) filter (where coalesce(p.rated_games,0) = 0)        as "o'ynamagan",
       coalesce(sum(p.rated_games),0)                               as "jami o'yin",
       count(*) filter (where r.created_at > now() - interval '7 days') as "7 kun"
  from public.referrals r
  join public.profiles i on i.id = r.inviter_id
  join public.profiles p on p.id = r.invitee_id
 group by i.id, i.username, i.tg_id
 order by count(*) desc, sum(p.rated_games) desc nulls last
 limit 25;
SQL
else
  Q="${1//\'/}"
  echo "=== $Q chaqirganlar ==="
  "${PSQL[@]}" -v q="$Q" <<'SQL'
with me as (
  select id from public.profiles
   where tg_id::text = :'q' or id::text = :'q' or lower(username) = lower(trim(both '@' from :'q'))
      or username ilike '%' || trim(both '@' from :'q') || '%'
   order by (lower(username) = lower(trim(both '@' from :'q'))) desc limit 1)
select coalesce(p.username, p.tg_id::text)                      as "o'yinchi",
       p.tg_id                                                  as "telegram id",
       to_char(r.created_at at time zone 'Asia/Tashkent', 'DD.MM HH24:MI') as "kirgan",
       coalesce(p.rated_games,0)                                as "o'yinlar",
       p.wins                                                   as "g'alaba",
       p.losses                                                 as "mag'lub",
       p.rating                                                 as "reyting",
       to_char(p.last_seen at time zone 'Asia/Tashkent', 'DD.MM HH24:MI') as "oxirgi kirish"
  from public.referrals r join public.profiles p on p.id = r.invitee_id
 where r.inviter_id = (select id from me)
 order by r.created_at desc;
SQL
fi
