#!/bin/bash
# DAMEO: server health at a glance, phone-friendly (read-only).
# Install once:  curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/health.sh -o /usr/local/bin/dameo-health && chmod +x /usr/local/bin/dameo-health
set -uo pipefail
ok()   { echo "  ✅ $*"; }
warn() { echo "  ⚠️ $*"; }
bad()  { echo "  ❌ $*"; }

echo "🖥 SERVER  ($(date '+%d.%m %H:%M'))"
CORES=$(nproc)
read -r L1 L5 L15 _ < /proc/loadavg
UP=$(uptime -p | sed 's/up //')
LOADP=$(awk -v l="$L5" -v c="$CORES" 'BEGIN{printf "%d", l*100/c}')
MSG="Protsessor: ${LOADP}% band (${CORES} yadro, yuk $L1 / $L5 / $L15)"
if [ "$LOADP" -lt 70 ]; then ok "$MSG"; elif [ "$LOADP" -lt 100 ]; then warn "$MSG"; else bad "$MSG"; fi

read -r MT MU MA <<<"$(free -m | awk '/^Mem:/{print $2, $3, $7}')"
MP=$(( (MT - MA) * 100 / MT ))
MSG="Xotira (RAM): ${MP}% band ($(( (MT-MA)/1024 )).$(( (MT-MA)%1024*10/1024 )) / $((MT/1024)) GB)"
if [ "$MP" -lt 80 ]; then ok "$MSG"; elif [ "$MP" -lt 92 ]; then warn "$MSG"; else bad "$MSG"; fi
SW=$(free -m | awk '/^Swap:/{print $3}')
[ "${SW:-0}" -gt 500 ] && warn "Swap ishlatilyapti: ${SW} MB (xotira yetishmayapti)"

DP=$(df -P / | awk 'NR==2{gsub("%","",$5); print $5}')
DF=$(df -h / | awk 'NR==2{print $4}')
MSG="Disk: ${DP}% band (bo'sh: $DF)"
if [ "$DP" -lt 80 ]; then ok "$MSG"; elif [ "$DP" -lt 90 ]; then warn "$MSG"; else bad "$MSG"; fi
ok "Ishlab turibdi: $UP"

echo
echo "🐳 KONTEYNERLAR"
TOTAL=$(docker ps -a --format '{{.Names}}' | wc -l)
UPN=$(docker ps --format '{{.Names}}' | wc -l)
BADC=$(docker ps -a --format '{{.Names}}|{{.Status}}' | grep -Ev '\|Up ' || true)
UNH=$(docker ps --format '{{.Names}}|{{.Status}}' | grep -i 'unhealthy' || true)
if [ -z "$BADC" ] && [ -z "$UNH" ]; then ok "Hammasi ishlayapti ($UPN / $TOTAL)"; else
  warn "Ishlayapti: $UPN / $TOTAL"
  [ -n "$BADC" ] && echo "$BADC" | while IFS='|' read -r n s; do bad "$n — $s"; done
  [ -n "$UNH" ] && echo "$UNH" | while IFS='|' read -r n s; do warn "$n — $s"; done
fi
RST=$(docker ps --format '{{.Names}}|{{.Status}}' | grep -E 'Up ([0-9]+ seconds|[0-9]+ minutes|About a minute)' | cut -d'|' -f1 | tr '\n' ' ')
[ -n "$RST" ] && warn "Yaqinda qayta ishga tushgan: $RST"
echo "  Eng ko'p resurs olayotganlar:"
docker stats --no-stream --format '{{.CPUPerc}}|{{.MemUsage}}|{{.Name}}' 2>/dev/null | sort -t'|' -k1 -rn | head -5 |
  while IFS='|' read -r c m n; do printf "   • %-26s CPU %-7s RAM %s\n" "${n#supabase-}" "$c" "${m%% /*}"; done

DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
if [ -n "$DB" ]; then
  echo
  echo "🗄 BAZA"
  docker exec -i "$DB" psql -U postgres -d postgres -At <<'SQL' 2>/dev/null || bad "Bazaga ulanib bo'lmadi"
select '  ✅ Hajmi: ' || pg_size_pretty(pg_database_size('postgres'));
select '  ' || case when n < m * 0.8 then '✅' else '⚠️' end || ' Ulanishlar: ' || n || ' / ' || m
  from (select count(*) n, current_setting('max_connections')::int m from pg_stat_activity) x;
select '  ' || case when n = 0 then '✅ Uzoq so''rovlar yo''q' else '⚠️ 30 soniyadan uzoq so''rovlar: ' || n end
  from (select count(*) n from pg_stat_activity where state = 'active' and backend_type = 'client backend' and query not ilike 'START_REPLICATION%' and now() - query_start > interval '30 seconds') x;
select '  ✅ Hozir onlayn (3 daq): ' || count(*) from public.profiles where last_seen > now() - interval '3 minutes';
select '  ✅ Hozir ketayotgan o''yinlar: ' || count(*) from public.matches where status = 'active' and coalesce(started_at, created_at) > now() - interval '30 minutes';
SQL
fi

FN=$(docker ps --format '{{.Names}}' | grep -E 'edge-functions|functions' | head -1 || true)
if [ -n "$FN" ]; then
  echo
  echo "⚡ FUNKSIYALAR (oxirgi 1 soat)"
  E=$(docker logs --since 1h "$FN" 2>&1 | grep -ciE 'error|exception|uncaught' || true)
  if [ "${E:-0}" -lt 20 ]; then ok "Xatolar: $E"; else warn "Xatolar: $E  →  docker logs --since 1h $FN 2>&1 | grep -i error | tail"; fi
fi

echo
echo "🌐 SAYT"
C=$(curl -s -o /dev/null -w '%{http_code} %{time_total}' --max-time 10 https://dameo.uz/ || echo "000 0")
read -r CODE T <<<"$C"
if [ "$CODE" = "200" ]; then ok "dameo.uz ochiladi (${T}s)"; else bad "dameo.uz javob bermadi (kod $CODE)"; fi
