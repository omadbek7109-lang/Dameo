#!/bin/bash
# DAMEO: update the live site on the VPS from GitHub (main) in one command.
#   install:  cp scripts/vps/dameo-update.sh /usr/local/bin/dameo-update && chmod +x /usr/local/bin/dameo-update
#   run:      dameo-update
# Source: /opt/dameo-src (git checkout), live site: /var/www/dameo.uz (nginx), backups: /var/www/dameo.uz.old-<time>
# Only the website files change. The database, players' data, coins and ratings are not touched.
set -euo pipefail
SRC=/opt/dameo-src
WEB=/var/www/dameo.uz
REPO=https://github.com/omadbek7109-lang/dameo.git
TS=$(date +%Y%m%d%H%M%S)

# 1) source code: a clean copy of GitHub main (the .env with the server's keys stays)
if [ ! -d "$SRC/.git" ]; then
  echo "• $SRC git emas — yangidan yuklab olinadi (eskisi $SRC.old-$TS ga ko'chiriladi)"
  [ -d "$SRC" ] && mv "$SRC" "$SRC.old-$TS"
  git clone -q --depth 1 "$REPO" "$SRC"
  [ -f "$SRC.old-$TS/.env" ] && cp "$SRC.old-$TS/.env" "$SRC/.env"
fi
cd "$SRC"
git fetch -q --depth 1 origin main
git reset -q --hard origin/main
echo "• kod: $(git log -1 --format='%h %s' | cut -c1-90)"

# 2) server keys for the build (api.dameo.uz + the public anon key of the self-hosted Supabase)
if ! grep -q '^DAMEO_SUPABASE_URL=' .env 2>/dev/null; then
  ANON=$(grep -E '^ANON_KEY=' /opt/dameo/.env | head -1 | cut -d= -f2- | tr -d '"' || true)
  [ -n "$ANON" ] || { echo "✗ /opt/dameo/.env da ANON_KEY topilmadi — to'xtatildi"; exit 1; }
  printf 'DAMEO_SUPABASE_URL=https://api.dameo.uz\nDAMEO_SUPABASE_ANON_KEY=%s\n' "$ANON" > .env
  echo "• .env yaratildi"
fi

# 3) build
bun install --silent
bun run build
grep -q 'api.dameo.uz' dist/assets/main.js || { echo "✗ build ichida api.dameo.uz yo'q — sayt o'zgartirilmadi"; exit 1; }
# new file version on every update, so Telegram and Cloudflare don't keep the old CSS/JS
sed -i "s#/assets/app.css\"#/assets/app.css?v=$TS\"#; s#/assets/main.js\"#/assets/main.js?v=$TS\"#" dist/index.html

# 4) swap the live site (files that exist only on the server, e.g. admin pages, are kept)
rm -rf "$WEB.new"
cp -a dist "$WEB.new"
[ -d "$WEB" ] && cp -an "$WEB/." "$WEB.new/" 2>/dev/null || true
[ -d "$WEB" ] && mv "$WEB" "$WEB.old-$TS"
mv "$WEB.new" "$WEB"
# maintenance mode on (dameo-texnik): the new version goes behind the "Texnik ishlar" page (the admin can test it)
if [ -f "$WEB/.maintenance" ] && [ -f "$WEB.old-$TS/index.html" ]; then
  cp "$WEB/index.html" "$WEB/index.real.html"
  cp "$WEB.old-$TS/index.html" "$WEB/index.html"
  echo "🛠 texnik ishlar hali YOQIQ — yangi versiya faqat admin uchun ochiq. Hammaga ochish: dameo-texnik off"
fi
# keep only the 3 newest backups
ls -dt "$WEB".old-* 2>/dev/null | tail -n +4 | xargs -r rm -rf
echo "✓ sayt yangilandi ($TS). Orqaga qaytarish: mv $WEB $WEB.bad && mv $WEB.old-$TS $WEB"
