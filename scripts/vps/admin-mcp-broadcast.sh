#!/bin/bash
# DAMEO admin MCP: adds broadcast_inactive / broadcast_status / broadcast_cancel tools (Dec 4, 2026).
#   run on the VPS:  curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/admin-mcp-broadcast/scripts/vps/admin-mcp-broadcast.sh | bash
# 1) applies migration 0059 (SQL functions + per-minute pump cron) to the database
# 2) patches the admin-mcp edge function (backup kept next to it) and restarts the functions container
# Players' data, coins and ratings are not touched. Safe to run twice (it skips what is already done).
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/admin-mcp-broadcast
TS=$(date +%Y%m%d%H%M%S)

DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
F=$(find /opt/dameo -path '*admin-mcp*' -name index.ts 2>/dev/null | grep -v node_modules | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi (docker ps)"; exit 1; }
[ -n "$FN" ] || { echo "✗ functions konteyneri topilmadi (docker ps)"; exit 1; }
[ -n "$F" ] || { echo "✗ admin-mcp/index.ts topilmadi"; exit 1; }
echo "• baza: $DB | functions: $FN | fayl: $F"

# 1) SQL
curl -fsS "$RAW/supabase/migrations/0059_admin_mcp_broadcast_inactive.sql" | docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
echo "✓ SQL qo'shildi (0059)"

# 2) edge function
if grep -q "broadcast_inactive" "$F"; then
  echo "• admin-mcp allaqachon yangilangan — o'tkazib yuborildi"
else
  n=$(grep -c "await call(name, msg.params?.arguments" "$F" || true)
  [ "$n" = "1" ] || { echo "✗ kutilgan 'await call(name, ...)' qatori topilmadi ($n) — fayl o'zgartirilmadi"; exit 1; }
  grep -q "^Deno.serve(" "$F" || { echo "✗ 'Deno.serve(' topilmadi — fayl o'zgartirilmadi"; exit 1; }
  cp "$F" "$F.bak-$TS"
  sed -i "s/await call(name, msg.params?.arguments/await callX(name, msg.params?.arguments/" "$F"
  cat > /tmp/admin-mcp-broadcast.ts <<'EOF'
// --- broadcast to players who have not opened DAMEO today (migration 0059) ---
TOOLS.push(
  { name: 'broadcast_inactive', description: 'Counts (send=false, the default) or sends (send=true) one @Dameo_game bot message with an "open the game" button to everyone who has not opened DAMEO today (Tashkent day). ACTION when send=true (ask the owner first: show the count and the text). At most once per 12 h. Audited.',
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'message text (Telegram HTML, max 4000 chars)' }, send: { type: 'boolean', description: 'false = only count (default), true = send' }, reason: { type: 'string', description: 'why (required when send=true)' } }, required: ['text'] } },
  { name: 'broadcast_status', description: 'Progress of a bot broadcast: total, sent, failed, blocked, remaining. Read-only.',
    inputSchema: { type: 'object', properties: { id: { type: 'integer', description: 'broadcast id (default: the newest)' } } } },
  { name: 'broadcast_cancel', description: 'ACTION (ask the owner first): stops a broadcast that is still sending. Audited.',
    inputSchema: { type: 'object', properties: { id: { type: 'integer', description: 'broadcast id' }, reason: { type: 'string', description: 'why' } }, required: ['id'] } },
);
async function bcRpc(fn: string, args: Record<string, unknown>) {
  const url = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${t.slice(0, 300)}`);
  return JSON.parse(t);
}
// deno-lint-ignore no-explicit-any
async function callX(name: string, a: any) {
  if (name === 'broadcast_inactive') return bcRpc('mcp_broadcast_inactive', { p_text: String(a?.text ?? ''), p_reason: String(a?.reason ?? ''), p_send: a?.send === true });
  if (name === 'broadcast_status') return bcRpc('mcp_broadcast_status', { p_id: a?.id ?? null });
  if (name === 'broadcast_cancel') return bcRpc('mcp_broadcast_cancel', { p_id: Number(a?.id), p_reason: String(a?.reason ?? '') });
  return call(name, a);
}

EOF
  awk 'FNR==NR { s = s $0 "\n"; next } /^Deno.serve\(/ && !done { printf "%s", s; done = 1 } { print }' /tmp/admin-mcp-broadcast.ts "$F" > "$F.new"
  mv "$F.new" "$F"
  echo "✓ admin-mcp yangilandi (zaxira: $F.bak-$TS)"
  echo "  Orqaga qaytarish: cp $F.bak-$TS $F && docker restart $FN"
fi

docker restart "$FN" >/dev/null
echo "✓ $FN qayta ishga tushirildi. Tayyor."
