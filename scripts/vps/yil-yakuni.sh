#!/bin/bash
# DAMEO 0095: "2026-yil yakuni" — the player's year in numbers (#/yil) and the picture for the Telegram story.
#   curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/yil-yakuni.sh | bash
# Adds one read-only function to the database (no table, coin, rating or game is touched), then updates the site.
# Players see it from 31 December 00:00 (Tashkent); before that only by the link t.me/Dameo_game?startapp=yil
# No message is sent to anybody here: that is yil-xabar.sh. Safe to run twice.
set -euo pipefail
RAW=${DAMEO_RAW:-https://raw.githubusercontent.com/omadbek7109-lang/dameo/main}
SHA_SQL=0092d9b485293f171793d69e61b859a95de5604783eb4e3ab61bb061f7ffe71d
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
[ -n "$DB" ] || { echo "✗ baza konteyneri topilmadi — hech narsa o'zgarmadi"; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
curl -fsS "$RAW/supabase/migrations/0095_year_recap.sql" -o "$T/m.sql"
[ "$(sha256sum "$T/m.sql" | cut -d' ' -f1)" = "$SHA_SQL" ] || { echo "✗ GitHub'dan fayl to'liq kelmadi — hech narsa o'zgarmadi, 5 daqiqadan keyin qayta urinib ko'ring"; exit 1; }
docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -1 < "$T/m.sql" || { echo "✗ baza yangilanmadi, hech narsa o'zgarmadi — rasmini Claudega yuboring"; exit 1; }
q() { docker exec "$DB" psql -U postgres -d postgres -tA -c "$1" </dev/null; }
G=$(q "select public._year_recap(id)->>'games' from public.profiles where tg_id = ${OWNER_TG:-7550418397}")
echo "✓ baza tayyor (sizning o'yinlaringiz: ${G:-0} ta)"
[ "$(q "select count(*) from storage.buckets where id = 'avatars' and public")" = 1 ] && echo "✓ rasm joyi bor" || echo "⚠ rasm joyi (avatars) topilmadi — story tugmasi ishlamaydi, Claudega yozing"
dameo-update </dev/null
echo "✓ TAYYOR. Sinash: Telegramda t.me/Dameo_game?startapp=yil havolasini oching"
