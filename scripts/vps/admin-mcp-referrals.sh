#!/bin/bash
# DAMEO admin MCP: adds referral_stats / referral_list tools (Dec 11, 2026). Needs admin-mcp-broadcast.sh applied first.
#   curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/admin-mcp-referrals.sh | bash
# 1) applies migration 0067 (read-only SQL functions)  2) patches admin-mcp (backup kept)  3) restarts functions.
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/main
TS=$(date +%Y%m%d%H%M%S)
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
F=$(find /opt/dameo -path '*admin-mcp*' -name index.ts 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$DB" ] && [ -n "$FN" ] && [ -n "$F" ] || { echo "✗ baza/functions/admin-mcp topilmadi"; exit 1; }
echo "• baza: $DB | functions: $FN | fayl: $F"

curl -fsS "$RAW/supabase/migrations/0067_admin_mcp_referrals.sql" | docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
echo "✓ SQL qo'shildi (0067)"

if grep -q "referral_stats" "$F"; then
  echo "• admin-mcp allaqachon yangilangan — o'tkazib yuborildi"
else
  grep -q "await callX(name, msg.params?.arguments" "$F" || { echo "✗ avval admin-mcp-broadcast.sh kerak — fayl o'zgartirilmadi"; exit 1; }
  cp "$F" "$F.bak-$TS"
  sed -i "s/await callX(name, msg.params?.arguments/await callR(name, msg.params?.arguments/" "$F"
  cat > /tmp/admin-mcp-referrals.ts <<'EOF'
// --- referrals overview (migration 0067) ---
TOOLS.push(
  { name: 'referral_stats', description: 'Referral overview: how many people were invited with referral links, how many of them played (2+ games / none), and the top 25 inviters with their invited people and those people\'s games. Read-only.',
    inputSchema: { type: 'object', properties: { days: { type: 'integer', description: 'window for "invited_in_window" (default 30)' } } } },
  { name: 'referral_list', description: 'One inviter\'s invited people (referral link): username, Telegram id, join time, games played, wins/losses, rating, last seen. Read-only.',
    inputSchema: { type: 'object', properties: { player: { type: 'string', description: 'username, Telegram id or uuid of the inviter' }, limit: { type: 'integer', description: 'max people (default 100)' } }, required: ['player'] } },
);
// deno-lint-ignore no-explicit-any
async function callR(name: string, a: any) {
  if (name === 'referral_stats') return bcRpc('mcp_referral_stats', { p_days: a?.days ?? 30 });
  if (name === 'referral_list') return bcRpc('mcp_referral_list', { p_q: String(a?.player ?? ''), p_limit: a?.limit ?? 100 });
  return callX(name, a);
}

EOF
  awk 'FNR==NR { s = s $0 "\n"; next } /^Deno.serve\(/ && !done { printf "%s", s; done = 1 } { print }' /tmp/admin-mcp-referrals.ts "$F" > "$F.new"
  mv "$F.new" "$F"
  echo "✓ admin-mcp yangilandi (zaxira: $F.bak-$TS)"
  echo "  Orqaga qaytarish: cp $F.bak-$TS $F && docker restart $FN"
fi
docker restart "$FN" >/dev/null
echo "✓ $FN qayta ishga tushirildi. Tayyor."
