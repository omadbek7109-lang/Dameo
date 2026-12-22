#!/bin/bash
# DAMEO 0084 (Dec 22, 2026): a kinder start for new players. In one go:
#   1) match-action: the strong bot (opening book, endgame) + the human-like opponent for players up to Level 5
#   2) database: 0084_newcomers.sql (top players never meet Levels 1-5, matching virtual opponents, half loss on Levels 1-2)
# Everything is checked before anything changes; a backup of the function is kept.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/newcomers.sh | bash
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/${1:-main}
TS=$(date +%Y%m%d%H%M%S)
P=$(find /opt/dameo -path '*functions/match-action/index.ts' 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$P" ] || { echo "✗ match-action topilmadi"; exit 1; }
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$FN" ] || { echo "✗ functions konteyneri topilmadi"; exit 1; }
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi"; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
curl -fsS "$RAW/scripts/vps/bot-ai.bundle.js" -o "$T/ai.js"
curl -fsS "$RAW/supabase/migrations/0084_newcomers.sql" -o "$T/m.sql"
python3 - "$P" "$T/ai.js" "$T/out.ts" <<'PY' || { echo "✗ serverdagi fayl kutilgandek emas — hech narsa o'zgarmadi. Rasmini Claudega yuboring"; exit 1; }
import re, sys
s, ai = (open(f, encoding='utf-8').read() for f in sys.argv[1:3])
m = re.findall(r'^// \S*bot/ai\.ts\n.*?(?=^// \S*bot/virtual\.ts$)', s, re.S | re.M)
if len(m) != 1 or 'function chooseMove(' not in m[0] or 'planVirtualMove' in m[0] or 'Deno.serve' in m[0] or 'noviceMove' not in ai:
    print('  section:', len(m)); sys.exit(1)
rest = s.replace(m[0], '')
used = [] if 'strong bot (' in m[0] else [n for n in re.findall(r'^(?:var|let|const|function|class) (\w+)', m[0], re.M) if n != 'chooseMove' and re.search(r'\b' + n + r'\b', rest)]
if used:
    print('  used elsewhere:', used); sys.exit(1)
s = s.replace(m[0], ai)
if 'match.bot_skill' not in s:
    hits = re.findall(r'^    if \(plan\) \{$', s, re.M)
    if len(hits) != 1 or len(re.findall(r'(?:const|let|var) plan = planVirtualMove\(', s)) != 1:
        print('  plan:', len(hits)); sys.exit(1)
    s = s.replace('    if (plan) {\n', '    if (plan && match.bot_skill != null) plan.move = noviceMove(state, match.bot_skill) ?? plan.move; // 0084\n    if (plan) {\n')
open(sys.argv[3], 'w', encoding='utf-8').write(s)
PY
BUN=$(command -v bun || ls /root/.bun/bin/bun 2>/dev/null || true)
[ -z "$BUN" ] || "$BUN" build "$T/out.ts" --external '*' --outfile "$T/check.js" >/dev/null 2>"$T/err" </dev/null || { echo "✗ tekshiruvdan o'tmadi — hech narsa o'zgarmadi. Rasmini Claudega yuboring"; head -15 "$T/err"; exit 1; }
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$T/m.sql" >/dev/null 2>"$T/err" || { echo "✗ baza qabul qilmadi — hech narsa o'zgarmadi. Rasmini Claudega yuboring"; grep -v NOTICE "$T/err" | head -10; exit 1; }
echo "✓ baza: kuchlilar 5-levelgacha bo'lganlarga tushmaydi, 1-2-levelda yutqazish yengilroq"
mkdir -p /root/dameo-backups
BK=/root/dameo-backups/match-action-$TS.ts
cp "$P" "$BK"
cat "$T/out.ts" > "$P"
docker restart "$FN" >/dev/null </dev/null
echo "✓ tayyor: kuchli bot va yangi o'yinchilarga mos virtual raqiblar serverda"
echo "  Orqaga qaytarish: cp $BK $P && docker restart $FN"
