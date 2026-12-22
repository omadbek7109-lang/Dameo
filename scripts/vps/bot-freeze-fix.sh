#!/bin/bash
# DAMEO (Dec 22, 2026): the practice bot no longer freezes — if its reply was lost, the server plays it when the app asks.
# The server's match-action is a single-file bundle, so this adds ONE block to the file that is there (nothing else in it
# changes), checks the syntax, keeps a backup and restarts the functions container. If anything is wrong, nothing changes.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/bot-freeze-fix.sh | bash
set -euo pipefail
TS=$(date +%Y%m%d%H%M%S)
P=$(find /opt/dameo -path '*functions/match-action/index.ts' 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$P" ] || { echo "✗ match-action topilmadi"; exit 1; }
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
[ -n "$FN" ] || { echo "✗ functions konteyneri topilmadi"; exit 1; }
info() {
  echo "• fayl: $P"
  echo "• ma'lumot: internet kechikishi $(grep -q clock_take_turn_lag "$P" && echo bor || echo "YO'Q"), kuchli bot (debyut kitobi) $(grep -q rankMoves "$P" && echo bor || echo "YO'Q")"
}
if grep -q healBotGame "$P"; then echo "✓ allaqachon yangilangan"; info; exit 0; fi
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
python3 - "$P" "$T/out.ts" <<'PY' || { echo "✗ serverdagi fayl kutilgandek emas — hech narsa o'zgarmadi. Rasmini Claudega yuboring"; exit 1; }
import re, sys
s = open(sys.argv[1], encoding='utf-8').read()
BLOCK = r'''  // healBotGame (Dec 22, 2026): the practice bot's reply was lost with a broken request — play it when the app asks
  if (action === "bot" && match.vs_bot && !match.virtual_id) {
    const { data: hRows, error: hErr } = await admin.from("match_moves").select("ply, from_sq, path").eq("match_id", match_id).order("ply", { ascending: true });
    if (hErr) return json({ ok: false, error: "server" }, 500);
    const hStored = (hRows ?? []).map((r) => ({ from: r.from_sq, path: r.path }));
    const hGame = replay(hStored);
    if (!hGame.ok) return json({ ok: false, error: "corrupt-game" }, 500);
    let hState = hGame.state;
    let hPly = hStored.length;
    let hBot = null;
    if (hState.result.status === "playing") {
      if (hState.turn === myColor) return json({ ok: false, error: "conflict" }, 409);
      const hm = chooseMove(hState, match.bot_level, { timeMs: BOT_TIME[match.bot_level] ?? 400 });
      const hNext = hm ? playMove(hState, hm.from, hm.path) : null;
      if (!hNext || !hNext.ok) return json({ ok: false, error: "server" }, 500);
      const { error: hIns } = await admin.from("match_moves").insert({ match_id, ply: hPly, from_sq: hm.from, path: hm.path });
      if (hIns) return json({ ok: false, error: "conflict" }, 409);
      hBot = { ply: hPly, from: hm.from, path: hm.path };
      hPly++;
      hState = hNext.state;
    }
    await admin.from("matches").update({ move_count: hPly }).eq("id", match_id).lt("move_count", hPly);
    await finishIfOver(hState.result, hPly);
    return json({ ok: true, bot: hBot, result: hState.result });
  }
'''
hits = [m.start() for m in re.finditer(r'''^  if \(action === ["']bot["']\) \{$''', s, re.M)]
need = [r'\bBOT_TIME\s*=', r'function chooseMove\(', r'function playMove\(', r'function replay\(', r'const finishIfOver =', r'const myColor =', r'const admin =', r'const json =|var json =|function json\(']
bad = [n for n in need if not re.search(n, s)]
if len(hits) != 1 or bad:
    print('  anchor:', len(hits), 'missing:', bad); sys.exit(1)
open(sys.argv[2], 'w', encoding='utf-8').write(s[:hits[0]] + BLOCK + s[hits[0]:])
PY
BUN=$(command -v bun || ls /root/.bun/bin/bun 2>/dev/null || true)
[ -z "$BUN" ] || "$BUN" build "$T/out.ts" --external '*' --outfile "$T/check.js" >/dev/null 2>"$T/err" </dev/null || { echo "✗ tekshiruvdan o'tmadi — hech narsa o'zgarmadi. Rasmini Claudega yuboring"; head -15 "$T/err"; exit 1; }
mkdir -p /root/dameo-backups
BK=/root/dameo-backups/match-action-$TS.ts
cp "$P" "$BK"
cat "$T/out.ts" > "$P"
docker restart "$FN" >/dev/null </dev/null
echo "✓ tayyor: bot endi qotib qolmaydi"
info
echo "  Orqaga qaytarish: cp $BK $P && docker restart $FN"
