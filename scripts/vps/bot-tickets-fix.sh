#!/bin/bash
# DAMEO: Event ticket packs paid with Stars said "Order not found" — the server's telegram-bot was changed by hand, so
# event-chat.sh left it alone and it does not know the 'tk:' (ticket) payments yet.
# This merges the GitHub changes INTO the server copy (3-way merge: the server's own edits are kept) for telegram-bot
# and payments, keeps backups, and restarts the functions. If the merge has a conflict, nothing is changed.
#   curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/bot-tickets-fix.sh | bash
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/main
BASES="3e5868ea9a1ac556357d8ee92645f20be1286b98 730dbd1"
TS=$(date +%Y%m%d%H%M%S)
command -v git >/dev/null || { echo "✗ git o'rnatilmagan"; exit 1; }
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$FN" ] || { echo "✗ functions konteyneri topilmadi"; exit 1; }
changed=0
for f in telegram-bot payments; do
  P=$(find /opt/dameo -path "*functions/$f/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
  [ -n "$P" ] || { echo "⚠ $f topilmadi"; continue; }
  curl -fsS "$RAW/supabase/functions/$f/index.ts" -o /tmp/$f.new.ts
  if grep -q "tk:" "$P"; then echo "• $f chiptalarni allaqachon biladi"; continue; fi
  ok=""
  for b in $BASES; do
    curl -fsS "https://raw.githubusercontent.com/omadbek7109-lang/dameo/$b/supabase/functions/$f/index.ts" -o /tmp/$f.base.ts || continue
    cp "$P" /tmp/$f.mine.ts
    if git merge-file -p /tmp/$f.mine.ts /tmp/$f.base.ts /tmp/$f.new.ts > /tmp/$f.merged.ts 2>/dev/null; then ok=$b; break; fi
  done
  if [ -z "$ok" ]; then
    echo "✗ $f: serverdagi o'zgartirishlar bilan to'qnashuv — tegmadim. Claudega shu chiqishni yuboring:"
    diff <(cat /tmp/$f.base.ts) "$P" | head -40 || true
    continue
  fi
  grep -q "tk:" /tmp/$f.merged.ts || { echo "✗ $f: birlashtirilgan faylda chipta qismi yo'q — tegmadim"; continue; }
  cp "$P" "$P.bak-$TS"
  mv /tmp/$f.merged.ts "$P"
  echo "✓ $f yangilandi, serverdagi o'z o'zgartirishlari saqlandi (zaxira: $P.bak-$TS)"
  changed=1
done
if [ "$changed" = 1 ]; then docker restart "$FN" >/dev/null; echo "✓ $FN qayta ishga tushirildi. Tayyor — chipta sotib olishni qayta sinang."; fi
