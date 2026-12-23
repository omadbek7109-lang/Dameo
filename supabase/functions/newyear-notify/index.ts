// Edge Function `newyear-notify` (Deno): on 31 December at 23:59 the bot tells every owner of a New Year box with letters
// that it is open (migration 0086).
//  - Woken every minute by pg_cron (ny_notify_tick → pg_net) while somebody is waiting; safe to call by hand.
//  - It has no input: the database decides who gets a message and when (ny_notify_claim returns nobody before 23:59),
//    and records the result (ny_notify_done), so nobody is messaged twice and nothing can be triggered from outside.
//  - About 10 messages a second, so people open the app gradually. The bot token never reaches the browser.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const WEBAPP_URL = (Deno.env.get('DAMEO_WEBAPP_URL') ?? 'https://dameo.uz/').replace(/\/*$/, '/');
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type TgResult = { ok: boolean; error_code?: number; description?: string; parameters?: { retry_after?: number } };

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

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) return json({ ok: false, error: 'not-configured' }, 503);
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
