#!/bin/bash
# DAMEO: 🎁 Yangi yil qutisi (0086) — Dec 23, 2026. Everything in one command:
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/newyear-box.sh | bash
# 1) telegram-bot: the new part is merged INTO the server copy (3-way merge, the server's own edits stay; on a conflict
#    nothing is changed)  2) database backup  3) migration 0086 (all or nothing)  4) the new function newyear-notify
#    (the 23:59 message)  5) functions restart  6) the site is updated (dameo-update)
set -euo pipefail
RAW=${DAMEO_RAW:-https://raw.githubusercontent.com/omadbek7109-lang/dameo/main}
BASE=${DAMEO_BASE:-https://raw.githubusercontent.com/omadbek7109-lang/dameo/c705b73bbbab608ca2fa5df9d18b94052d828a0a}
TS=$(date +%Y%m%d%H%M%S)
command -v git >/dev/null || { echo "✗ git o'rnatilmagan"; exit 1; }
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$DB" ] && [ -n "$FN" ] || { echo "✗ baza/functions konteyneri topilmadi"; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT

# everything is downloaded and merged first: if something does not fit, nothing on the server has changed yet
P=$(find "${DAMEO_DIR:-/opt/dameo}" -path "*functions/telegram-bot/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$P" ] || { echo "✗ telegram-bot topilmadi"; exit 1; }
FDIR=$(dirname "$(dirname "$P")")
curl -fsS "$RAW/supabase/migrations/0086_newyear_box.sql" -o "$T/0086.sql"
curl -fsS "$RAW/supabase/functions/newyear-notify/index.ts" -o "$T/notify.ts"
if grep -q "quti_" "$P"; then
  cp "$P" "$T/merged.ts"
else
  curl -fsS "$BASE/supabase/functions/telegram-bot/index.ts" -o "$T/base.ts"
  curl -fsS "$RAW/supabase/functions/telegram-bot/index.ts" -o "$T/new.ts"
  cp "$P" "$T/mine.ts"
  if ! git merge-file -p "$T/mine.ts" "$T/base.ts" "$T/new.ts" > "$T/merged.ts" 2>/dev/null || ! grep -q "quti_" "$T/merged.ts"; then
    echo "✗ telegram-bot: to'qnashuv — hech narsaga tegmadim. Shu chiqishni Claudega yuboring:"
    diff "$T/base.ts" "$P" | head -40 || true
    exit 1
  fi
fi

if docker exec "$DB" pg_dump -U postgres -d postgres -Fc -n public > "$HOME/dameo-oldin-$TS.dump" 2>/dev/null </dev/null; then
  echo "✓ zaxira: $HOME/dameo-oldin-$TS.dump"
else
  rm -f "$HOME/dameo-oldin-$TS.dump"; echo "✗ baza zaxirasi olinmadi — to'xtadim, hech narsa o'zgarmadi"; exit 1
fi
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q < "$T/0086.sql" > "$T/sql.log" 2>&1 || { grep ERROR "$T/sql.log" | head -3; echo "✗ SQL o'tmadi, baza o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
OK=$(docker exec "$DB" psql -U postgres -d postgres -tAc "select to_regprocedure('public.ny_letter_send(text,text,boolean,int)') is not null and to_regprocedure('public.ny_notify_tick()') is not null" </dev/null)
[ "$OK" = t ] || { echo "✗ baza tekshiruvi o'tmadi — Claudega yozing"; exit 1; }
CR=$(docker exec "$DB" psql -U postgres -d postgres -tAc "select count(*) from cron.job where jobname = 'dameo-ny-box'" </dev/null 2>/dev/null || echo 0)
[ "$CR" = 1 ] && echo "✓ baza tayyor, 23:59 dagi xabar jadvalga qo'yildi" || echo "⚠ baza tayyor, lekin 23:59 dagi xabar jadvalga tushmadi — Claudega yozing"

if ! cmp -s "$T/merged.ts" "$P"; then cp "$P" "$P.bak-$TS"; cat "$T/merged.ts" > "$P"; echo "✓ bot yangilandi (zaxira: $P.bak-$TS)"; else echo "• bot allaqachon yangi"; fi
mkdir -p "$FDIR/newyear-notify"; cat "$T/notify.ts" > "$FDIR/newyear-notify/index.ts"
docker restart "$FN" >/dev/null; echo "✓ bot qayta ishga tushdi"
if command -v dameo-update >/dev/null; then dameo-update </dev/null; else echo "Endi: dameo-update"; fi
# the sender answers, and before 23:59 it writes to nobody
R=""; for i in 1 2 3 4 5 6; do R=$(curl -sS -m 20 -X POST -H 'Content-Type: application/json' -d '{}' "${DAMEO_API:-https://api.dameo.uz}/functions/v1/newyear-notify" 2>/dev/null || true); case "$R" in *'"ok":true'*) break;; esac; sleep 5; done
case "$R" in *'"ok":true'*) echo "✓ 23:59 xabarchisi ishlayapti";; *) echo "⚠ 23:59 xabarchisi javob bermadi: ${R:0:160} — rasmini Claudega yuboring (qutining o'zi ishlayveradi)";; esac
echo "🎁 Tayyor! Botda: Maktublar → Quti yaratish"
