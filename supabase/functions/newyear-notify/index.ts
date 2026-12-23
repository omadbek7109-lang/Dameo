// Edge Function `newyear-notify` (Deno): on 31 December at 23:59 the bot tells every owner of a New Year box with letters
// that it is open (migration 0086).
//  - Woken every minute by pg_cron (ny_notify_tick → pg_net) while somebody is waiting; safe to call by hand.
//  - {action:'card'} from the signed-in owner of a box: saves the picture card with the "write a wish" button at Telegram
//    (savePreparedInlineMessage) and returns its id for WebApp.shareMessage. The text is fixed here, only the name varies.
//  - {action:'hello'} from a signed-in player who has just allowed the bot to write (opened by a direct link, never pressed
//    Start): one short message to that player only, so the bot appears in their chat list and can be found again.
//  - Otherwise it has no input: the database decides who gets a message and when (ny_notify_claim returns nobody before 23:59),
//    and records the result (ny_notify_done), so nobody is messaged twice and nothing can be triggered from outside.
//  - About 10 messages a second, so people open the app gradually. The bot token never reaches the browser.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const WEBAPP_URL = (Deno.env.get('DAMEO_WEBAPP_URL') ?? 'https://dameo.uz/').replace(/\/*$/, '/');
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type TgResult = { ok: boolean; result?: any; error_code?: number; description?: string; parameters?: { retry_after?: number } };

async function tg(token: string, method: string, body: unknown): Promise<TgResult> {
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return (await r.json()) as TgResult;
  } catch (e) {
    return { ok: false, description: `network: ${(e as Error).message}` };
  }
}

async function send(token: string, chat: number, name: string, n: number): Promise<TgResult> {
  const text =
    `🎁 <b>${esc(name)}, qutingiz ochildi!</b>\n\n` +
    `Ichida sizga atalgan <b>${n} ta maktub</b> bor. Do'stlaringiz siz haqingizda nima yozganini hozir bilib oling 👇\n\n` +
    `Yangi yilingiz bilan! 🎄`;
  const button = { text: "💌 Maktublarni o'qish", web_app: { url: `${WEBAPP_URL}#/quti` } };
  const base = { chat_id: chat, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
  const r = await tg(token, 'sendMessage', { ...base, reply_markup: { inline_keyboard: [[{ ...button, style: 'success' }]] } });
  // older Bot API refuses the button colour → the same message without it
  if (!r.ok && r.error_code === 400 && !/chat not found/i.test(r.description ?? '')) return tg(token, 'sendMessage', { ...base, reply_markup: { inline_keyboard: [[button]] } });
  return r;
}

/** "startapp" links open the app only while the bot's Main Mini App is on (BotFather); otherwise through the bot's Start */
let mainApp = { on: false, at: 0 };
async function isDirect(token: string): Promise<boolean> {
  if (Date.now() - mainApp.at > 60_000) {
    const me = await tg(token, 'getMe', {});
    if (me.ok) mainApp = { on: me.result?.has_main_web_app === true, at: Date.now() };
  }
  return mainApp.on;
}

const greeted = new Map<string, number>(); // the app asks once per phone; this only stops quick repeats
async function hello(req: Request, token: string, lang: 'uz' | 'en') {
  const url = Deno.env.get('SUPABASE_URL')!;
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data, error } = await user.auth.getUser();
  if (error || !data.user) return json({ ok: false, error: 'unauthorized' }, 401);
  const id = data.user.id;
  if (Date.now() - (greeted.get(id) ?? 0) < 10 * 60_000) return json({ ok: true, hello: true });
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: p } = await db.from('profiles').select('tg_id').eq('id', id).maybeSingle();
  if (!p?.tg_id) return json({ ok: false, error: 'no-tg' }, 404);
  greeted.set(id, Date.now());
  const en = lang === 'en';
  const text = en
    ? `🎁 <b>Your New Year box is here</b>\n\nCome back to it from this chat any time. The letters open on <b>31 December at 23:59</b>, and I will remind you 🔔\n\n♟ Until then, play checkers with real opponents!`
    : `🎁 <b>Yangi yil qutingiz shu yerda</b>\n\nUnga istalgan payt shu chatdan qaytishingiz mumkin. Maktublar <b>31-dekabr 23:59</b> da ochiladi, o'zim eslataman 🔔\n\n♟ Ungacha haqiqiy raqiblar bilan shashka o'ynang!`;
  const rows = [
    [{ text: en ? '🎁 My box' : '🎁 Mening qutim', web_app: { url: `${WEBAPP_URL}#/quti` } }],
    [{ text: en ? '♟ Play now' : "♟ O'yinni boshlash", web_app: { url: WEBAPP_URL } }],
  ];
  const base = { chat_id: Number(p.tg_id), text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
  let r = await tg(token, 'sendMessage', { ...base, reply_markup: { inline_keyboard: rows.map((x) => x.map((b) => ({ ...b, style: 'success' }))) } });
  if (!r.ok && r.error_code === 400) r = await tg(token, 'sendMessage', { ...base, reply_markup: { inline_keyboard: rows } });
  if (!r.ok) {
    greeted.delete(id);
    console.error('hello', r.error_code, r.description);
  }
  return json({ ok: r.ok, hello: r.ok });
}

async function card(req: Request, token: string, lang: 'uz' | 'en') {
  const url = Deno.env.get('SUPABASE_URL')!;
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data, error } = await user.auth.getUser();
  if (error || !data.user) return json({ ok: false, error: 'unauthorized' }, 401);
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const [{ data: box }, { data: p }] = await Promise.all([
    db.from('ny_boxes').select('code,name').eq('owner', data.user.id).maybeSingle(),
    db.from('profiles').select('tg_id').eq('id', data.user.id).maybeSingle(),
  ]);
  if (!box || !p?.tg_id) return json({ ok: false, error: 'no-box' }, 404);
  const direct = await isDirect(token);
  const link = `https://t.me/${Deno.env.get('DAMEO_BOT_USERNAME') ?? 'Dameo_game'}?${direct ? 'startapp' : 'start'}=quti_${box.code}`;
  const who = esc(box.name);
  const caption =
    lang === 'en'
      ? `🎁 <b>${who} made a New Year box</b>\n\nWhat do you think of me? Leave a wish, and hide your name if you like 🤫\n\n🔒 The letters open on <b>31 December at 23:59</b>`
      : `🎁 <b>${who} yangi yil qutisini yaratdi</b>\n\nMen haqimda nima deb o'ylaysiz? Tilagingizni yozib qoldiring, xohlasangiz ismingizni yashiring 🤫\n\n🔒 Maktublar <b>31-dekabr 23:59</b> da ochiladi`;
  const button = { text: lang === 'en' ? '✍️ Write a wish' : '✍️ Tilak yozish', url: link };
  const photo = `${WEBAPP_URL}quti/share-${lang}.jpg`;
  const save = (b: Record<string, unknown>) =>
    tg(token, 'savePreparedInlineMessage', {
      user_id: Number(p.tg_id),
      result: { type: 'photo', id: `quti-${box.code}`, photo_url: photo, thumbnail_url: photo, photo_width: 1280, photo_height: 819, caption, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[b]] } },
      allow_user_chats: true,
      allow_group_chats: true,
      allow_channel_chats: true,
    });
  let r = await save({ ...button, style: 'success' });
  if (!r.ok && r.error_code === 400) r = await save(button); // older Bot API refuses the button colour
  if (!r.ok) console.error('card', r.error_code, r.description);
  return json({ ok: r.ok, id: r.result?.id ?? null, direct, link, error: r.ok ? undefined : r.description });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) return json({ ok: false, error: 'not-configured' }, 503);
  const body = await req.json().catch(() => null);
  if (body?.action === 'hello') return hello(req, token, body.lang === 'en' ? 'en' : 'uz');
  if (body?.action === 'card') return card(req, token, body.lang === 'en' ? 'en' : 'uz');
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const started = Date.now();
  let sent = 0;
  let failed = 0;
  while (Date.now() - started < 45_000) {
    const { data, error } = await db.rpc('ny_notify_claim', { p_n: 10 });
    if (error) return json({ ok: false, error: 'db' }, 500);
    const rows = (data ?? []) as Array<{ owner: string; tg_id: number | string; name: string; letters: number | string }>;
    if (rows.length === 0) break;
    const t0 = Date.now();
    for (const w of rows) {
      let r = await send(token, Number(w.tg_id), w.name, Number(w.letters));
      if (!r.ok && r.error_code === 429) {
        await sleep(((r.parameters?.retry_after ?? 3) + 1) * 1000);
        r = await send(token, Number(w.tg_id), w.name, Number(w.letters));
      }
      // 400 / 403: this person cannot be reached — final. Anything else (429, 5xx, network) is retried by a later run
      const final = r.error_code === 403 || r.error_code === 400;
      await db.rpc('ny_notify_done', { p_owner: w.owner, p_ok: r.ok, p_error: r.ok || !final ? null : (r.description ?? `error ${r.error_code}`) });
      if (r.ok) sent++;
      else failed++;
    }
    const spent = Date.now() - t0;
    if (spent < 1000) await sleep(1000 - spent);
  }
  return json({ ok: true, sent, failed });
});
