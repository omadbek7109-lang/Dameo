#!/bin/bash
# DAMEO: updates the server copy of the bot (virtual players) from GitHub main — ai.ts, virtual.ts, book.ts —
# and restarts the functions container. Backups are kept next to the files.
#   curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/bot-update.sh | bash
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/supabase/functions/_shared/bot
TS=$(date +%Y%m%d%H%M%S)
AI=$(find /opt/dameo -path '*functions/_shared/bot/ai.ts' 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$AI" ] || { echo "✗ _shared/bot/ai.ts topilmadi"; exit 1; }
DIR=$(dirname "$AI")
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$FN" ] || { echo "✗ functions konteyneri topilmadi"; exit 1; }
echo "• papka: $DIR | konteyner: $FN"
mkdir -p "$DIR/.bak-$TS"
for f in ai.ts virtual.ts book.ts; do
  [ -f "$DIR/$f" ] && cp "$DIR/$f" "$DIR/.bak-$TS/$f"
  curl -fsS "$RAW/$f" -o "$DIR/$f.new"
  [ -s "$DIR/$f.new" ] || { echo "✗ $f yuklanmadi"; exit 1; }
  mv "$DIR/$f.new" "$DIR/$f"
done
echo "✓ bot fayllari yangilandi (zaxira: $DIR/.bak-$TS)"
docker restart "$FN" >/dev/null
echo "✓ $FN qayta ishga tushirildi. Tayyor."
echo "  Orqaga qaytarish: cp $DIR/.bak-$TS/* $DIR/ && docker restart $FN"
