#!/bin/bash
# DAMEO 0094: Seyf, the weekly rating of the Event games, "Hafta qiroli", the new Event page.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/event-week.sh | bash
# Order: backup → database → the bot's messages → the site. If the backup or the database step fails, nothing is changed.
# Safe to run twice.
set -euo pipefail
RAW=${DAMEO_RAW:-https://raw.githubusercontent.com/omadbek7109-lang/dameo/main}
D=${DAMEO_DIR:-/opt/dameo}; TS=$(date +%Y%m%d%H%M%S)
SHA_SQL=9ff2e501202448afa2b62f5aa9a72654ef9c088771933e58fcbd1c08ef8dfad4
SHA_DW_NEW=129b81593b90a85868ae84974627b9db67f2f724b5a8ecc0f07c8cad99a5f563
SHA_DW_OLD=239ab36ad1eb16d8ffd117059248fd417a9e4a5844ab67c44f534011265a10aa
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi — hech narsa o'zgarmadi"; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
curl -fsS "$RAW/supabase/migrations/0094_event_week.sql" -o "$T/m.sql"
curl -fsS "$RAW/supabase/functions/daily-winner/index.ts" -o "$T/dw.ts"
sha() { sha256sum "$1" | cut -d' ' -f1; }
[ "$(sha "$T/m.sql")" = "$SHA_SQL" ] && [ "$(sha "$T/dw.ts")" = "$SHA_DW_NEW" ] || { echo "✗ GitHub'dan fayllar to'liq kelmadi — hech narsa o'zgarmadi, 5 daqiqadan keyin qayta urinib ko'ring"; exit 1; }

# 1) backup of all game data
B="$HOME/dameo-zaxira-$TS.dump"
FREE=$(df -Pm "$HOME" | awk 'NR==2 {print $4}')
[ "${FREE:-0}" -ge 1024 ] || { echo "✗ diskda joy kam (${FREE} MB) — hech narsa o'zgarmadi, Claudega yozing"; exit 1; }
echo "• zaxira olinmoqda…"
docker exec "$DB" pg_dump -U postgres -d postgres -n public -Fc </dev/null > "$B" && [ "$(stat -c %s "$B")" -gt 10000 ] || { rm -f "$B"; echo "✗ zaxira olinmadi — hech narsa o'zgarmadi, rasmini Claudega yuboring"; exit 1; }
echo "✓ zaxira: $B ($(du -h "$B" | cut -f1))"

# 2) database (one transaction: all or nothing)
q() { docker exec "$DB" psql -U postgres -d postgres -tA -c "$1" </dev/null; }
SUMS="select (select count(*) from public.profiles) || ' ' || (select coalesce(sum(tickets),0) from public.event_tickets) || ' ' || (select coalesce(sum(cost),0) from public.event_entries)"
echo "• oldin (o'yinchi, chiptalar, sarflangan): $(q "$SUMS")"
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$T/m.sql" || { echo "✗ baza yangilanmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
echo "• keyin: $(q "$SUMS")"
R=$(q "select public._ticket_cost('seyf') || ' ' || (public.event_week()->>'players') || ' ' || (select count(*) from pg_proc where proname in ('event_result','event_power','event_title','event_week_tick'))")
case "$R" in "2 "*" 4") echo "✓ baza tayyor: Seyf, haftalik ball, Hafta qiroli";; *) echo "✗ baza javobi kutilgandek emas: $R — rasmini Claudega yuboring"; exit 1;; esac
[ "$(q "select count(*) from cron.job where jobname = 'dameo-event-week'" 2>/dev/null || echo 0)" = 1 ] && echo "✓ hafta oxiridagi taymer yoqildi" || echo "⚠ taymer yoqilmadi — Claudega yozing (o'yinga ta'siri yo'q)"

# 3) the bot: message to the week's winner and to the admin; the name of Seyf in the room message
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
find_fn() { find "$D" -path "*functions/$1/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true; }
W=$(find_fn daily-winner); P=$(find_fn payments); CH=0
if [ -n "$W" ]; then
  if [ "$(sha "$W")" = "$SHA_DW_NEW" ]; then :
  elif [ "$(sha "$W")" = "$SHA_DW_OLD" ]; then cp "$W" "$HOME/daily-winner-$TS.bak.ts"; cat "$T/dw.ts" > "$W"; CH=1; fi
fi
if [ -n "$P" ] && ! grep -q "seyf: 'Seyf'" "$P" && grep -q "mine: 'Sirli mina' };" "$P"; then
  cp "$P" "$HOME/payments-$TS.bak.ts"; sed -i "s/mine: 'Sirli mina' };/mine: 'Sirli mina', seyf: 'Seyf' };/" "$P"; CH=1
fi
[ "$CH" = 1 ] && [ -n "$FN" ] && docker restart "$FN" >/dev/null
if [ -n "$W" ] && [ "$(sha "$W")" = "$SHA_DW_NEW" ]; then echo "✓ bot hafta g'olibini tabriklaydi va senga hisobot yuboradi"; else echo "⚠ bot xabari ulanmadi (serverdagi fayl boshqacha) — Claudega yozing, o'yinga ta'siri yo'q"; fi

# 4) the site
dameo-update </dev/null
echo "✓ TAYYOR. Botni yopib qayta oching: Event → Seyf, Haftalik reyting"
