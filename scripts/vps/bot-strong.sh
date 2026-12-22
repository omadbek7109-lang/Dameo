#!/bin/bash
# DAMEO (Dec 22, 2026): the strong bot of Dec 11 (opening book + endgame knowledge) reaches the live server.
# bot-update.sh changed _shared/bot, but the server's match-action is a single-file bundle that does not read it.
# Replaces only the bot section inside that file; backup kept, syntax checked, functions container restarted.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/bot-strong.sh | bash
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/${1:-main}
TS=$(date +%Y%m%d%H%M%S)
P=$(find /opt/dameo -path '*functions/match-action/index.ts' 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$P" ] || { echo "✗ match-action topilmadi"; exit 1; }
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$FN" ] || { echo "✗ functions konteyneri topilmadi"; exit 1; }
if grep -q rankMoves "$P"; then echo "✓ kuchli bot allaqachon qo'yilgan"; exit 0; fi
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
curl -fsS "$RAW/scripts/vps/bot-ai.bundle.js" -o "$T/ai.js"
python3 - "$P" "$T/ai.js" "$T/out.ts" <<'PY' || { echo "✗ serverdagi fayl kutilgandek emas — hech narsa o'zgarmadi. Rasmini Claudega yuboring"; exit 1; }
import re, sys
s, ai = (open(f, encoding='utf-8').read() for f in sys.argv[1:3])
m = re.findall(r'^// \S*bot/ai\.ts\n.*?(?=^// \S*bot/virtual\.ts$)', s, re.S | re.M)
if len(m) != 1 or 'function chooseMove(' not in m[0] or 'planVirtualMove' in m[0] or 'Deno.serve' in m[0] or 'rankMoves' not in ai:
    print('  section:', len(m)); sys.exit(1)
rest = s.replace(m[0], '')
used = [n for n in re.findall(r'^(?:var|let|const|function|class) (\w+)', m[0], re.M) if n != 'chooseMove' and re.search(r'\b' + n + r'\b', rest)]
if used:
    print('  used elsewhere:', used); sys.exit(1)
open(sys.argv[3], 'w', encoding='utf-8').write(s.replace(m[0], ai))
PY
BUN=$(command -v bun || ls /root/.bun/bin/bun 2>/dev/null || true)
[ -z "$BUN" ] || "$BUN" build "$T/out.ts" --external '*' --outfile "$T/check.js" >/dev/null 2>"$T/err" </dev/null || { echo "✗ tekshiruvdan o'tmadi — hech narsa o'zgarmadi. Rasmini Claudega yuboring"; head -15 "$T/err"; exit 1; }
mkdir -p /root/dameo-backups
BK=/root/dameo-backups/match-action-$TS.ts
cp "$P" "$BK"
cat "$T/out.ts" > "$P"
docker restart "$FN" >/dev/null </dev/null
echo "✓ tayyor: kuchli bot serverda"
echo "  Orqaga qaytarish: cp $BK $P && docker restart $FN"
