#!/bin/bash
# DAMEO (Dec 23, 2026): the server's functions router only knows the functions on its own list, so newyear-notify (the
# 23:59 "your box is open" message, 0086) answered "function not found". This adds that one name next to daily-winner (in both lists),
# keeps a backup, restarts the functions and checks the answer. If the answer is still wrong, the backup is put back.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/newyear-router.sh | bash
set -euo pipefail
D=${DAMEO_DIR:-/opt/dameo}; API=${DAMEO_API:-https://api.dameo.uz}
TS=$(date +%Y%m%d%H%M%S)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
P=$(find "$D" -path "*functions/telegram-bot/index.ts" 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$FN" ] && [ -n "$P" ] || { echo "✗ functions topilmadi"; exit 1; }
F=$(dirname "$(dirname "$P")"); M="$F/main/index.ts"
[ -f "$F/newyear-notify/index.ts" ] || { echo "✗ newyear-notify fayli yo'q — avval newyear-box.sh"; exit 1; }
[ -f "$M" ] || { echo "✗ main/index.ts topilmadi:"; ls "$F"; exit 1; }
ask() { curl -sS -m 20 -X POST -H 'Content-Type: application/json' -d '{}' "$API/functions/v1/$1" 2>/dev/null || true; }
works() { local i r; for i in 1 2 3 4 5 6; do r=$(ask newyear-notify); case "$r" in *'"ok":true'*) return 0;; esac; sleep "${DAMEO_WAIT:-4}"; done; LAST=$r; return 1; }
LAST=""
show() { echo "--- shu qatorlarni Claudega yuboring ($M):"; grep -nE "daily-winner|telegram-bot|not found|servicePath|service_name|serviceName|readDir|import " "$M" | cut -c1-200 | head -40; }

case "$(ask newyear-notify)" in *'"ok":true'*) echo "✓ 23:59 xabarchisi allaqachon ishlayapti"; exit 0;; esac
cp "$M" "$M.bak-$TS"
if ! grep -q "newyear-notify" "$M"; then
  python3 - "$M" <<'PY' || { rm -f "$M.bak-$TS"; echo "✗ ro'yxat kutilgandek emas — hech narsa o'zgarmadi"; show; exit 1; }
import re, sys
p = sys.argv[1]; s = open(p, encoding='utf-8').read()
# a list / Set of names: 'daily-winner' followed by , ] or )
n, k = re.subn(r"""(['"`])daily-winner\1(?=\s*[,\])])""", lambda m: f"{m[0]}, {m[1]}newyear-notify{m[1]}", s)
# the server has two lists: FUNCTIONS (known names) and NO_VERIFY (no sign-in needed: the database timer calls it; the
# picture card checks the player's sign-in itself). daily-winner is in both, so newyear-notify goes into both.
if k != (2 if 'NO_VERIFY' in s else 1): sys.exit(1)
open(p, 'w', encoding='utf-8').write(n)
PY
fi
docker restart "$FN" >/dev/null; sleep "${DAMEO_WAIT:-4}"
if works; then
  echo "✓ 23:59 xabarchisi ishlayapti (zaxira: $M.bak-$TS)"
else
  cat "$M.bak-$TS" > "$M"; docker restart "$FN" >/dev/null
  echo "✗ javob: ${LAST:0:160} — eski holatiga qaytardim"; show; exit 1
fi
case "$(ask daily-winner)" in *'"ok":true'*) echo "✓ kunlik g'olib xabari ham joyida";; *) echo "⚠ daily-winner javobini tekshiring — Claudega yozing";; esac
