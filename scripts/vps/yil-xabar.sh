#!/bin/bash
# DAMEO: "2026-yil yakuni" — one bot message to everybody who has a year to look at (3 games and more), with the player's
# own number of games in it and a button that opens the page #/yil (owner, 30 Dec 2026: to be sent on 31 December).
# First install the page itself: yil-yakuni.sh.
#   sinov (only to the owner):  curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/yil-xabar.sh | bash -s -- sinov
#   soni (how many people, sends nothing):  ... | bash -s -- soni
#   hammaga:                    ... | bash -s -- hammaga
#   holat:                      ... | bash -s -- holat
# Made from event-xabar.sh: the usual broadcasts tables (nobody gets it twice, a stopped run continues, blocked chats are
# marked). The usual sender (broadcast-pump) knows only one text for all, so this script sends by itself, in the background:
# the broadcast is dated 7 hours back while it runs, which the pump skips, and gets its real date at the end.
set -euo pipefail
MODE="${1:-}"; OWNER="${OWNER_TG:-7550418397}"
case "$MODE" in sinov|soni|hammaga|holat) ;; *) echo "✗ oxiriga yozing: sinov, soni, hammaga yoki holat"; exit 1;; esac
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'functions' | head -1 || true)
[ -n "$DB" ] && [ -n "$FN" ] || { echo "✗ baza yoki functions konteyneri topilmadi"; exit 1; }
[ "$(docker exec "$DB" psql -U postgres -d postgres -tAc "select count(*) from pg_proc where proname = '_year_recap'" </dev/null)" = 1 ] || { echo "✗ avval yil-yakuni.sh ni o'rnating — hech narsa yuborilmadi"; exit 1; }
# The bot token: from the settings the containers were started with, else from the server's own env files. It is never
# printed, and it is used only when Telegram answers that it belongs to @Dameo_game.
ROOT="${DAMEO_DIR:-/opt/dameo}"
candidates() {
  for C in "$FN" $(docker ps --format '{{.Names}}'); do
    docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$C" </dev/null 2>/dev/null | grep -E '^[A-Z_]*(BOT|TELEGRAM)[A-Z_]*TOKEN[A-Z_]*=' || true
  done
  grep -rhIE --include='*.env' --include='.env*' --include='*.yml' '^[[:space:]-]*[A-Z_]*(BOT|TELEGRAM)[A-Z_]*TOKEN[A-Z_]*[=:]' "$ROOT" 2>/dev/null || true
}
TOKEN=""
while read -r T; do
  U=$(printf 'url = "%s/bot%s/getMe"\n' "${TG_API:-https://api.telegram.org}" "$T" | curl -sS -m 15 -K - 2>/dev/null | grep -oE '"username": ?"[^"]*"' | cut -d'"' -f4 || true)
  if [ "${U,,}" = "dameo_game" ]; then TOKEN="$T"; break; fi
done < <(candidates | grep -oE '[0-9]{6,}:[A-Za-z0-9_-]{30,}' | awk '!s[$0]++')
if [ -z "$TOKEN" ]; then
  echo "✗ @Dameo_game kaliti topilmadi — hech narsa yuborilmadi. Shu ekran rasmini Claudega yuboring (kalitning o'zi ko'rinmaydi):"
  echo "  konteyner: $FN"
  docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$FN" </dev/null | cut -d= -f1 | grep -iE 'token|bot|telegram' | sed 's/^/  o`zgaruvchi: /' || true
  grep -rlIE 'TELEGRAM_BOT_TOKEN' "$ROOT" --exclude-dir=node_modules --exclude-dir=db 2>/dev/null | head -8 | sed 's/^/  fayl: /' || true
  exit 1
fi
DIR=/opt/dameo-xabar; mkdir -p "$DIR"; chmod 700 "$DIR"
APP=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$FN" </dev/null 2>/dev/null | grep '^DAMEO_WEBAPP_URL=https://' | head -1 | cut -d= -f2- || true)
APP="${APP:-https://dameo.uz/}"
cat > "$DIR/yil.py" <<'PY'
import json, os, subprocess, sys, time, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone, date
DB, TOKEN, OWNER, MODE = os.environ['DB'], os.environ['TOKEN'], int(os.environ['OWNER']), sys.argv[1]
API = os.environ.get('TG_API', 'https://api.telegram.org')
ALL = 'yil-yakuni-2026'
APP = os.environ['APP']
# the same games as the page counts (0095); at least 3, as on the page (YR_MIN_GAMES)
WHO = """from bot_subscribers s join profiles p on p.tg_id = s.tg_id where not s.blocked and
  (select count(*) from (select 1 from matches m where p.id in (m.white_id, m.black_id) and m.status = 'finished'
     and (m.black_id is not null or m.virtual_id is not null) and coalesce(m.move_count, 0) >= 2 limit 3) g) >= 3"""
def sql(q):
    r = subprocess.run(['docker', 'exec', '-i', DB, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'], input=q, capture_output=True, text=True)
    if r.returncode: raise SystemExit('✗ baza: ' + r.stderr.strip()[:300])
    return r.stdout.strip()
lit = lambda s: "'" + str(s).replace("'", "''") + "'"
# until 23:00 on 31 December the message also reminds of the New Year box, with a second button
def box():
    now = datetime.now(timezone(timedelta(hours=5)))
    return now.date() == date(2026, 12, 31) and now.hour < 23
def text(games): return ("✨ <b>2026-yilingiz tayyor!</b>\n\n"
    + (f"Bu yil DAMEO'da <b>{games} ta o'yin</b> o'ynadingiz. " if games else "")
    + "Nechtasida yutdingiz, kim bilan eng ko'p uchrashdingiz va qanday unvon oldingiz?\n\n"
    "📸 Natijangizni ko'ring va storyga qo'ying, do'stlaringiz ham ko'rsin"
    + ("\n\n💌 <i>Maktub qutilari bugun 23:59 da ochiladi. Yaqinlaringiz yozib ulgursin!</i>" if box() else ""))
# (the "?x=" matters: Telegram adds its own data to the address after it)
def keys(style): return {'inline_keyboard': [[{'text': "✨ Yilimni ko'rish", 'web_app': {'url': APP + '#/yil?x=1'}, **({'style': 'success'} if style else {})}]]
    + ([[{'text': '💌 Qutimni ochish', 'url': 'https://t.me/Dameo_game?startapp=quti', **({'style': 'danger'} if style else {})}]] if box() else [])}
def games(ids): return {int(a): int(b) for a, b in (x.split('|') for x in sql("select tg_id, (public._year_recap(id)->>'games') from profiles where tg_id in (" + ','.join(map(str, ids)) + ')').split('\n') if x)}
def post(body):
    req = urllib.request.Request(f'{API}/bot{TOKEN}/sendMessage', json.dumps(body).encode(), {'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=20) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        try: return json.load(e)
        except Exception: return {'ok': False, 'error_code': e.code}
    except Exception as e: return {'ok': False, 'description': 'network ' + type(e).__name__}
def send(chat, t):
    body = {'chat_id': chat, 'text': t, 'parse_mode': 'HTML', 'link_preview_options': {'is_disabled': True}}
    for style in (True, False):  # a server that does not know `style` gets the plain button
        b = keys(style)
        r = post({**body, 'reply_markup': b})
        if r.get('error_code') == 429:
            time.sleep(r.get('parameters', {}).get('retry_after', 3) + 1)
            r = post({**body, 'reply_markup': b})
        if r.get('ok') or r.get('error_code') != 400 or 'chat not found' in str(r.get('description', '')).lower(): return r
    return r
if datetime.now(timezone(timedelta(hours=5))).date() > date(2027, 1, 5) and MODE in ('sinov', 'navbat'): raise SystemExit("✗ yil yakuni xabari 5-yanvardan keyin yuborilmaydi")
if MODE == 'soni':
    print('Xabar boradigan odamlar: ' + sql('select count(*) ' + WHO)); sys.exit(0)
if MODE == 'sinov':
    r = send(OWNER, text(games([OWNER]).get(OWNER, 0)))
    print("✓ sinov xabari sizga yuborildi, Telegramni oching" if r.get('ok') else '✗ yuborilmadi: ' + str(r.get('description')))
    sys.exit(0 if r.get('ok') else 1)
if MODE == 'navbat':
    # a stopped run is continued, not started again
    print(sql(f"""do $$ declare i bigint; n int; begin
      if exists (select 1 from broadcasts where status = 'sending' and reason = '{ALL}') then return; end if;
      if exists (select 1 from broadcasts where status = 'sending' and (created_at > now() - interval '6 hours' or reason like 'quti-%' or reason like 'event-%')) then raise exception 'boshqa xabar hali ketyapti'; end if;
      if exists (select 1 from broadcasts where reason = '{ALL}') then raise exception 'bu xabar hammaga yuborilgan'; end if;
      insert into broadcasts (text, with_button, reason, created_at) values ({lit(text(0))}, false, '{ALL}', now() - interval '7 hours') returning id into i;
      insert into broadcast_deliveries (broadcast_id, tg_id) select i, s.tg_id {WHO};
      get diagnostics n = row_count;
      update broadcasts set total = n where id = i; end $$;
      select total from broadcasts where status = 'sending' and reason = '{ALL}';"""))
    sys.exit(0)
bid, _ = json.loads(sql(f"select json_build_array(id, text) from broadcasts where reason = '{ALL}' and status = 'sending' order by id limit 1") or '[0, ""]')
while bid:
    ids = [int(x) for x in sql(f'select tg_id from broadcast_claim({bid}, 20)').split()]
    if not ids: break
    marks, n = [], games(ids)
    for chat in ids:
        t0 = time.time(); r = send(chat, text(n.get(chat, 0))); c = r.get('error_code')
        s = 'sent' if r.get('ok') else 'blocked' if c == 403 else 'pending' if c == 429 else 'failed'
        marks.append(f"select broadcast_mark({bid}, {chat}, '{s}', {'null' if r.get('ok') else lit(str(r.get('description', ''))[:200])});")
        time.sleep(max(0, 0.2 - (time.time() - t0)))  # 5 a second: people open the app gradually
    sql('\n'.join(marks))
if bid: sql(f"update broadcasts set created_at = finished_at where id = {bid} and status = 'done'")
PY
export DB TOKEN OWNER APP
holat() { docker exec "$DB" psql -U postgres -d postgres -qAt -c "select 'Yuborildi: ' || sent || ' / ' || total || ', bloklagan: ' || blocked || ', xato: ' || failed || case status when 'done' then ' — TUGADI ✓' when 'sending' then ' — ketyapti' else ' — ' || status end from broadcasts where reason = 'yil-yakuni-2026' order by id desc limit 1" </dev/null; }
case "$MODE" in
  sinov|soni) python3 "$DIR/yil.py" "$MODE" </dev/null ;;
  holat) R=$(holat); echo "${R:-Hali yuborilmagan}" ;;
  hammaga)
    exec 9>"$DIR/lock"; flock -n 9 || { echo "• xabar hozir ketyapti"; holat; exit 0; }
    N=$(python3 "$DIR/yil.py" navbat </dev/null)
    nohup python3 "$DIR/yil.py" yubor </dev/null >"$DIR/log.txt" 2>&1 &   # keeps the lock (fd 9) until it ends
    sleep 5
    echo "✓ $N kishiga yuborish boshlandi (har soniyada 5 ta). Termiusni yopsangiz ham davom etadi."; holat ;;
esac
