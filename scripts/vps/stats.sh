#!/bin/bash
# DAMEO: daily numbers right in the terminal (read-only).
#   dameo-stats        — last 7 days (Tashkent days)
#   dameo-stats 30     — last 30 days
# Install once:  curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/stats.sh -o /usr/local/bin/dameo-stats && chmod +x /usr/local/bin/dameo-stats
set -euo pipefail
DAYS="${1:-7}"
[[ "$DAYS" =~ ^[0-9]+$ ]] && [ "$DAYS" -ge 1 ] && [ "$DAYS" -le 90 ] || { echo "✗ kun soni 1–90 bo'lsin"; exit 1; }
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
PSQL=(docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -P pager=off -v days="$DAYS")

echo "=== Kunma-kun (oxirgi $DAYS kun, Toshkent vaqti) ==="
"${PSQL[@]}" <<'SQL'
with days as (
  select g::date as day from generate_series((select (now() at time zone 'Asia/Tashkent')::date) - (:'days'::int - 1),
                                                 (now() at time zone 'Asia/Tashkent')::date, interval '1 day') g),
m as (
  select (coalesce(started_at, created_at) at time zone 'Asia/Tashkent')::date as day, id, white_id, black_id,
         (black_id is not null and not coalesce(vs_bot, false) and virtual_id is null) as pvp
    from public.matches
   where status in ('active', 'finished')
     and coalesce(started_at, created_at) >= now() - make_interval(days => :'days'::int + 1)),
who as (
  select day, white_id as uid, pvp from m union all
  select day, black_id, pvp from m where black_id is not null)
select to_char(days.day, 'DD.MM')                                                             as "kun",
       (select count(distinct uid) from who where who.day = days.day)                            as "o'ynagan odam",
       (select count(distinct uid) from who where who.day = days.day and pvp)                    as "odam bilan o'ynagan",
       (select count(*) from m where m.day = days.day)                                           as "o'yinlar",
       (select count(*) from m where m.day = days.day and pvp)                                   as "odam vs odam",
       (select count(*) from public.profiles p
         where (p.created_at at time zone 'Asia/Tashkent')::date = days.day)                    as "yangi o'yinchi",
       (select count(*) from public.bot_subscribers s
         where (s.started_at at time zone 'Asia/Tashkent')::date = days.day)                    as "botga qo'shilgan",
       (select count(*) from public.bot_subscribers s
         where s.blocked and (s.blocked_at at time zone 'Asia/Tashkent')::date = days.day)      as "botni bloklagan"
  from days order by days.day;
SQL

echo "=== Jami ($DAYS kun) ==="
"${PSQL[@]}" <<'SQL'
with m as (
  select white_id, black_id from public.matches
   where status in ('active', 'finished')
     and coalesce(started_at, created_at) >= ((now() at time zone 'Asia/Tashkent')::date - (:'days'::int - 1)) at time zone 'Asia/Tashkent'),
u as (select white_id as uid from m union select black_id from m where black_id is not null)
select (select count(*) from u)                                                           as "kamida 1 o'yin o'ynagan (noyob)",
       (select count(*) from public.bot_subscribers
         where started_at >= ((now() at time zone 'Asia/Tashkent')::date - (:'days'::int - 1)) at time zone 'Asia/Tashkent') as "botga qo'shilgan",
       (select count(*) from public.bot_subscribers)                                       as "bot obunachilari (jami)",
       (select count(*) from public.bot_subscribers where not blocked)                     as "xabar yetadi",
       (select count(*) from public.profiles
         where last_seen >= (date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent')) as "bugun kirgan";
SQL
