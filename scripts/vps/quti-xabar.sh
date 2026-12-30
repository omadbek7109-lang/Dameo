#!/bin/bash
# DAMEO: one bot message about the New Year box to everybody, with a button that opens the box (owner, 26 Dec 2026).
#   sinov (only to the owner):  curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/quti-xabar.sh | bash -s -- sinov
#   hammaga:                    ... | bash -s -- hammaga
#   yangilar (only those who never got this text; may be run every day):  ... | bash -s -- yangilar
#   soni (how many `yangilar` would reach, sends nothing):  ... | bash -s -- soni
#   the last call, another text (30-31 Dec, until 21:00 on the 31st); nobody gets it twice:
#     oxirgi-sinov (only to the owner), oxirgi-soni (counts only),
#     oxirgi-qutili (owners of a box with fewer than 3 letters), oxirgi-hamma (everybody except boxes with 3+ letters)
#   holat:                      ... | bash -s -- holat
# Uses the usual broadcasts tables (nobody gets it twice, a stopped run continues, blocked chats are marked). The usual
# sender (broadcast-pump) knows only the "open the game" button, so this script sends by itself, in the background:
# the broadcast is dated 7 hours back while it runs, which the pump skips, and gets its real date at the end.
set -euo pipefail
MODE="${1:-}"; OWNER="${OWNER_TG:-7550418397}"
case "$MODE" in sinov|hammaga|yangilar|soni|holat|oxirgi-sinov|oxirgi-soni|oxirgi-qutili|oxirgi-hamma) ;; *) echo "✗ oxiriga yozing: sinov, yangilar, soni, oxirgi-qutili yoki holat"; exit 1;; esac
DB=$(docker ps --format '{{.Names}}' | grep -E '(^|[-_])db([-_][0-9]+)?$' | head -1 || true)
FN=$(docker ps --format '{{.Names}}' | grep -E 'functions' | head -1 || true)
[ -n "$DB" ] && [ -n "$FN" ] || { echo "✗ baza yoki functions konteyneri topilmadi"; exit 1; }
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
cat > "$DIR/send.py" <<'PY'
import json, os, subprocess, sys, time, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone, date
DB, TOKEN, OWNER, MODE = os.environ['DB'], os.environ['TOKEN'], int(os.environ['OWNER']), sys.argv[1]
API = os.environ.get('TG_API', 'https://api.telegram.org')
ALL = 'quti-hammaga-26dek'
# newcomers: not blocked, never got this text in any run, and fewer than 3 letters in the box
NEW = """from bot_subscribers s where not s.blocked
  and not exists (select 1 from broadcast_deliveries d join broadcasts b on b.id = d.broadcast_id
                   where d.tg_id = s.tg_id and (b.reason = 'quti-hammaga-26dek' or b.reason like 'quti-yangi-%' or b.reason like 'quti-oxirgi-%'))
  and (select count(*) from ny_letters l join profiles p on p.id = l.owner where p.tg_id = s.tg_id) < 3"""
def sql(q):
    r = subprocess.run(['docker', 'exec', '-i', DB, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'], input=q, capture_output=True, text=True)
    if r.returncode: raise SystemExit('✗ baza: ' + r.stderr.strip()[:300])
    return r.stdout.strip()
lit = lambda s: "'" + str(s).replace("'", "''") + "'"
def days(): return (date(2026, 12, 31) - datetime.now(timezone(timedelta(hours=5))).date()).days
def text(n): return ("💌 <b>Uning sizga aytmagan bitta gapi bor.</b>\n\nYuzingizga aytmaydi. Lekin ismini yashirib yozishi mumkin...\n\n"
    "🎁 Qutingizni oching\n📩 Havolani unga yuboring\n🔓 31-dekabr 23:59 da nima yozganini o'qing\n\n"
    f"Yangi yilga atigi <b>{n} kun</b> qoldi. Keyin so'rashga kech bo'ladi ⏳")
BTN = {'text': '💌 Nima yozishini bilish', 'url': 'https://t.me/Dameo_game?startapp=quti'}
# the last call
LAST = MODE.startswith(('oxirgi', 'navbat-oxirgi'))
def last_text():
    when = "⏳ Atigi <b>1 kun</b> qoldi. Ertaga 23:59 da qutingiz ochiladi va hammasini o'qiysiz." if days() == 1 else \
           "⏳ <b>Bugun oxirgi kun.</b> 23:59 da qutingiz ochiladi va hammasini o'qiysiz."
    return ("🤍 <b>Yaqinlaringizning 2026-yilda aytolmagan gapi bordir...</b>\n\nUyalishgan. Vaqti kelmagan. Yoki shunchaki ulgurishmagan.\n\n"
            "Ularga oxirgi imkoniyat bering: havolangizni yuboring, xohlasa ismini yashirib yozsin 💌\n\n" + when)
LETTERS = "(select count(*) from ny_letters l join profiles p on p.id = l.owner where p.tg_id = s.tg_id)"
def last_who(box): return ("from bot_subscribers s where not s.blocked and " + LETTERS + " < 3"
    " and not exists (select 1 from broadcast_deliveries d join broadcasts b on b.id = d.broadcast_id where d.tg_id = s.tg_id and (b.reason like 'quti-oxirgi-%' or (b.reason like 'quti-yangi-%' and d.broadcast_id in (select id from broadcasts where coalesce(finished_at, now()) > now() - interval '20 hours'))))"
    + (" and exists (select 1 from ny_boxes b join profiles p on p.id = b.owner where p.tg_id = s.tg_id)" if box else ""))
if LAST: BTN = {'text': '💌 Havolamni yuborish', 'url': 'https://t.me/Dameo_game?startapp=quti'}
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
        b = dict(BTN, style='success') if style else BTN
        r = post({**body, 'reply_markup': {'inline_keyboard': [[b]]}})
        if r.get('error_code') == 429:
            time.sleep(r.get('parameters', {}).get('retry_after', 3) + 1)
            r = post({**body, 'reply_markup': {'inline_keyboard': [[b]]}})
        if r.get('ok') or r.get('error_code') != 400 or 'chat not found' in str(r.get('description', '')).lower(): return r
    return r
if LAST:
    now = datetime.now(timezone(timedelta(hours=5)))
    if days() not in (0, 1) or (days() == 0 and now.hour >= 21): raise SystemExit("✗ bu xabar faqat 30-dekabr va 31-dekabr 21:00 gacha")
    if MODE == 'oxirgi-soni':
        print('Qutisi bor, xati 3 tadan kam: ' + sql('select count(*) ' + last_who(True)) + ' kishi'); print('Hammaga yuborilsa: ' + sql('select count(*) ' + last_who(False)) + ' kishi'); sys.exit(0)
elif MODE != 'yubor' and days() < 1: raise SystemExit('✗ matnda "kun qoldi" bor, 31-dekabrda yuborilmaydi')
if MODE in ('sinov', 'oxirgi-sinov'):
    r = send(OWNER, last_text() if LAST else text(days()))
    print("✓ sinov xabari sizga yuborildi, Telegramni oching" if r.get('ok') else '✗ yuborilmadi: ' + str(r.get('description')))
    sys.exit(0 if r.get('ok') else 1)
if MODE == 'soni':
    print('Bu matnni hali olmagan yangilar: ' + sql('select count(*) ' + NEW) + ' kishi'); sys.exit(0)
if MODE.startswith('navbat-'):
    new = MODE == 'navbat-yangilar'; box = MODE.endswith('-qutili')
    who = last_who(box) if LAST else NEW if new else 'from bot_subscribers s where not s.blocked'
    why = lit('quti-oxirgi-' + ('qutili' if box else 'hamma')) if LAST else "'quti-yangi-' || to_char(now(), 'YYYYMMDDHH24MISS')" if new else lit(ALL)
    # a stopped run is continued, not started again
    print(sql(f"""do $$ declare i bigint; n int; begin
      if exists (select 1 from broadcasts where status = 'sending' and reason like 'quti-%') then return; end if;
      if exists (select 1 from broadcasts where status = 'sending' and created_at > now() - interval '6 hours') then raise exception 'boshqa xabar hali ketyapti'; end if;
      if {'false' if new or LAST else f"exists (select 1 from broadcasts where reason = '{ALL}')"} then raise exception 'bu xabar hammaga yuborilgan'; end if;
      insert into broadcasts (text, with_button, reason, created_at) values ({lit(last_text() if LAST else text(days()))}, false,
        {why}, now() - interval '7 hours') returning id into i;
      insert into broadcast_deliveries (broadcast_id, tg_id) select i, s.tg_id {who};
      get diagnostics n = row_count; if n = 0 then raise exception 'yangi odam yo`q, hammasi olgan'; end if;
      update broadcasts set total = n where id = i; end $$;
      select total from broadcasts where status = 'sending' and reason like 'quti-%' order by id limit 1;"""))
    sys.exit(0)
bid, t, why = json.loads(sql(f"select json_build_array(id, text, reason) from broadcasts where reason like 'quti-%' and reason <> 'quti-eslatma' and status = 'sending' order by id limit 1") or '[0, "", ""]')
if why.startswith('quti-oxirgi-'): BTN = {'text': '💌 Havolamni yuborish', 'url': 'https://t.me/Dameo_game?startapp=quti'}
while bid:
    ids = [int(x) for x in sql(f'select tg_id from broadcast_claim({bid}, 20)').split()]
    if not ids: break
    marks = []
    for chat in ids:
        t0 = time.time(); r = send(chat, t); c = r.get('error_code')
        s = 'sent' if r.get('ok') else 'blocked' if c == 403 else 'pending' if c == 429 else 'failed'
        marks.append(f"select broadcast_mark({bid}, {chat}, '{s}', {'null' if r.get('ok') else lit(str(r.get('description', ''))[:200])});")
        time.sleep(max(0, 0.2 - (time.time() - t0)))  # 5 a second: people open the app gradually
    sql('\n'.join(marks))
if bid: sql(f"update broadcasts set created_at = finished_at where id = {bid} and status = 'done'")
PY
export DB TOKEN OWNER
holat() { docker exec "$DB" psql -U postgres -d postgres -qAt -c "select 'Yuborildi: ' || sent || ' / ' || total || ', bloklagan: ' || blocked || ', xato: ' || failed || case status when 'done' then ' — TUGADI ✓' when 'sending' then ' — ketyapti' else ' — ' || status end from broadcasts where reason = 'quti-hammaga-26dek' or reason like 'quti-yangi-%' or reason like 'quti-oxirgi-%' order by id desc limit 1" </dev/null; }
case "$MODE" in
  sinov|soni|oxirgi-sinov|oxirgi-soni) python3 "$DIR/send.py" "$MODE" </dev/null ;;
  holat) R=$(holat); echo "${R:-Hali yuborilmagan}" ;;
  hammaga|yangilar|oxirgi-qutili|oxirgi-hamma)
    exec 9>"$DIR/lock"; flock -n 9 || { echo "• xabar hozir ketyapti"; holat; exit 0; }
    N=$(python3 "$DIR/send.py" "navbat-$MODE" </dev/null)
    nohup python3 "$DIR/send.py" yubor </dev/null >"$DIR/log.txt" 2>&1 &   # keeps the lock (fd 9) until it ends
    sleep 5
    echo "✓ $N kishiga yuborish boshlandi (har soniyada 5 ta). Termiusni yopsangiz ham davom etadi."; holat ;;
esac
