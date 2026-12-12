#!/bin/bash
# DAMEO: "Reytingni 1200 ga qaytarish" for 25 Stars (0076) — Dec 12, 2026.
#   curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/rating-reset.sh | bash
# 1) migration 0076  2) payments + telegram-bot: the new part is merged INTO the server copies (3-way merge, the
#    server's own edits stay; on a conflict a file is left alone)  3) restarts the functions. Then: dameo-update
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/main
BASE=https://raw.githubusercontent.com/omadbek7109-lang/dameo/de6ec53
TS=$(date +%Y%m%d%H%M%S)
command -v git >/dev/null || { echo "✗ git o'rnatilmagan"; exit 1; }
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$DB" ] && [ -n "$FN" ] || { echo "✗ baza/functions konteyneri topilmadi"; exit 1; }
curl -fsS "$RAW/supabase/migrations/0076_rating_reset.sql" | docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
echo "✓ SQL qo'shildi (0076)"
for f in payments telegram-bot; do
  P=$(find /opt/dameo -path "*functions/$f/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
  [ -n "$P" ] || { echo "✗ $f topilmadi"; exit 1; }
  if grep -q "rr:" "$P"; then echo "• $f allaqachon yangi"; continue; fi
  curl -fsS "$BASE/supabase/functions/$f/index.ts" -o /tmp/$f.base.ts
  curl -fsS "$RAW/supabase/functions/$f/index.ts" -o /tmp/$f.new.ts
  cp "$P" /tmp/$f.mine.ts
  if ! git merge-file -p /tmp/$f.mine.ts /tmp/$f.base.ts /tmp/$f.new.ts > /tmp/$f.merged.ts 2>/dev/null || ! grep -q "rr:" /tmp/$f.merged.ts; then
    echo "✗ $f: to'qnashuv — tegmadim. Claudega yozing."; exit 1
  fi
  cp "$P" "$P.bak-$TS"
  mv /tmp/$f.merged.ts "$P"
  echo "✓ $f yangilandi (zaxira: $P.bak-$TS)"
done
docker restart "$FN" >/dev/null
echo "✓ $FN qayta ishga tushirildi. Endi: dameo-update"
