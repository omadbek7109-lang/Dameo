#!/bin/bash
# DAMEO: maintenance mode ("Texnik ishlar") for the live site — players see a winter "🛠 Texnik ishlar" page,
# the admin (Telegram ID in maintenance.html) still gets into the game to test. The database, games, coins and
# ratings are not touched; the bot keeps answering, its "Play" button opens the maintenance page.
#   install:  curl -s https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/dameo-texnik.sh | bash -s install
#   on:       dameo-texnik on "01:00 gacha"     (the text in quotes is shown on the page; optional)
#   off:      dameo-texnik off
#   status:   dameo-texnik
# While it is on, `dameo-update` keeps it on (the new version goes live behind the maintenance page, for the admin).
set -euo pipefail
RAW=https://raw.githubusercontent.com/omadbek7109-lang/dameo/main
WEB=/var/www/dameo.uz
FLAG="$WEB/.maintenance"

case "${1:-status}" in
  install)
    curl -fsS "$RAW/scripts/vps/dameo-texnik.sh" -o /usr/local/bin/dameo-texnik
    curl -fsS "$RAW/scripts/vps/dameo-update.sh" -o /usr/local/bin/dameo-update
    chmod +x /usr/local/bin/dameo-texnik /usr/local/bin/dameo-update
    echo "✓ o'rnatildi: dameo-texnik on | off  (dameo-update ham yangilandi)"
    ;;
  on)
    WHEN="${2:-Tez orada qaytamiz}"
    [ -f "$WEB/index.html" ] || { echo "✗ $WEB/index.html yo'q"; exit 1; }
    if [ ! -f "$FLAG" ]; then
      cp "$WEB/index.html" "$WEB/index.real.html"
    fi
    curl -fsS "$RAW/scripts/vps/maintenance.html" -o /tmp/dameo-maint.html
    [ -s /tmp/dameo-maint.html ] || { echo "✗ texnik sahifa yuklanmadi"; exit 1; }
    ESC=$(printf '%s' "$WHEN" | sed 's/[&/\]/\\&/g; s/</\&lt;/g; s/>/\&gt;/g')
    sed "s/__WHEN__/$ESC/" /tmp/dameo-maint.html > "$WEB/index.html.tmp" && mv "$WEB/index.html.tmp" "$WEB/index.html"
    echo "$WHEN" > "$FLAG"
    echo "✓ TEXNIK ISHLAR YOQILDI — o'yinchilar texnik sahifani ko'radi (admin o'yinga kiradi)."
    echo "  O'chirish: dameo-texnik off"
    ;;
  off)
    if [ -f "$FLAG" ] && [ -f "$WEB/index.real.html" ]; then
      mv "$WEB/index.real.html" "$WEB/index.html"
      rm -f "$FLAG"
      echo "✓ TEXNIK ISHLAR O'CHIRILDI — o'yin hamma uchun ochiq."
    else
      rm -f "$FLAG"
      echo "• texnik ishlar yoqilmagan edi — o'yin ochiq."
    fi
    ;;
  status|*)
    if [ -f "$FLAG" ]; then echo "🛠 Texnik ishlar YOQIQ: $(cat "$FLAG")  (o'chirish: dameo-texnik off)"; else echo "✓ O'yin ochiq (yoqish: dameo-texnik on)"; fi
    ;;
esac
