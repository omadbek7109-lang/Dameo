#!/bin/bash
# DAMEO (Dec 22, 2026): the practice bot no longer freezes — if its reply was lost, the server plays it when asked again.
# Updates only the match-action function on the server (edits made by hand there are kept with a 3-way merge) and
# restarts the functions container. If anything is wrong, nothing is changed.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/bot-freeze-fix.sh | bash
set -euo pipefail
R=https://raw.githubusercontent.com/omadbek7109-lang/dameo
F=supabase/functions/match-action/index.ts
BASE=a4d39824ae38ae2b96d3edee15d56362b24f5dfb
TS=$(date +%Y%m%d%H%M%S)
P=$(find /opt/dameo -path '*functions/match-action/index.ts' 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$P" ] || { echo "✗ match-action topilmadi"; exit 1; }
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$FN" ] || { echo "✗ functions konteyneri topilmadi"; exit 1; }
if grep -q healBotGame "$P"; then echo "✓ allaqachon yangilangan"; exit 0; fi
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
curl -fsS "$R/main/$F" -o "$T/new.ts"
curl -fsS "$R/$BASE/$F" -o "$T/base.ts"
grep -q healBotGame "$T/new.ts" || { echo "✗ GitHub hali eski faylni beryapti — 5 daqiqadan keyin qayta urining"; exit 1; }
if cmp -s "$P" "$T/base.ts"; then
  cp "$T/new.ts" "$T/out.ts"
else
  cp "$P" "$T/mine.ts"
  git merge-file -p "$T/mine.ts" "$T/base.ts" "$T/new.ts" > "$T/out.ts" || { echo "✗ serverdagi fayl boshqacha — tegmadim. Shu chiqishni Claudega yuboring:"; diff "$T/base.ts" "$P" | head -40 || true; exit 1; }
  echo "• serverdagi o'zgartirishlar saqlandi"
fi
mkdir -p /root/dameo-backups
BK=/root/dameo-backups/match-action-$TS.ts
cp "$P" "$BK"
cat "$T/out.ts" > "$P"
docker restart "$FN" >/dev/null
echo "✓ tayyor: bot endi qotib qolmaydi"
echo "  Orqaga qaytarish: cp $BK $P && docker restart $FN"
