#!/bin/bash
# DAMEO (Dec 23, 2026): the New Year box link is sent as a picture card with a "Tilak yozish" button. One command:
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/newyear-card.sh | bash
# 1) the new newyear-notify function (old copy kept)  2) the functions router knows it (newyear-notify-fix.sh)
# 3) the site (dameo-update)  4) checks. The database is not touched.
set -euo pipefail
RAW=${DAMEO_RAW:-https://raw.githubusercontent.com/omadbek7109-lang/dameo/main}; API=${DAMEO_API:-https://api.dameo.uz}
TS=$(date +%Y%m%d%H%M%S); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
P=$(find "${DAMEO_DIR:-/opt/dameo}" -path "*functions/telegram-bot/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$FN" ] && [ -n "$P" ] || { echo "✗ functions topilmadi"; exit 1; }
F=$(dirname "$(dirname "$P")")/newyear-notify
curl -fsS "$RAW/supabase/functions/newyear-notify/index.ts" -o "$T/n.ts"
curl -fsS "$RAW/scripts/vps/newyear-notify-fix.sh" -o "$T/fix.sh"
grep -q "savePreparedInlineMessage" "$T/n.ts" || { echo "✗ yangi fayl hali GitHub'da ko'rinmadi — 5 daqiqadan keyin qayta bajaring"; exit 1; }
mkdir -p "$F"; [ -f "$F/index.ts" ] && cp "$F/index.ts" "$HOME/newyear-notify-$TS.bak.ts"
cat "$T/n.ts" > "$F/index.ts"
docker restart "$FN" >/dev/null; sleep "${DAMEO_WAIT:-4}"
bash "$T/fix.sh" </dev/null || { echo "✗ rasmli karta hozircha ishlamaydi — rasmini Claudega yuboring"; exit 1; }
if command -v dameo-update >/dev/null; then dameo-update </dev/null; else echo "Endi: dameo-update"; fi
# without a player's sign-in the card must be refused: that answer means the new code is running
R=$(curl -sS -m 20 -X POST -H 'Content-Type: application/json' -d '{"action":"card"}' "$API/functions/v1/newyear-notify" 2>/dev/null || true)
case "$R" in *unauthorized*) echo "✓ rasmli karta tayyor";; *) echo "⚠ karta javobi: ${R:0:160} — rasmini Claudega yuboring";; esac
case "$(curl -sS -m 20 "$API/functions/v1/telegram-bot?me=1" 2>/dev/null || true)" in
  *'"has_main_web_app":true'*) echo "✓ Mini App yoqilgan: havola yozish oynasini birdan ochadi";;
  *) echo "• Mini App BotFather'da o'chiq: havola hozircha botdagi Start orqali ishlaydi";;
esac
