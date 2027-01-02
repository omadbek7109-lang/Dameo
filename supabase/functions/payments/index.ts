// Edge Function `payments` (Deno): DAMEO Coins top-ups and DAMEO Pass Premium with Telegram Stars, and admin refunds.
//  - action "create": a signed-in player picks a package → the server creates a pending order (SQL payment_create) and asks
//    the Bot API for a Stars invoice link (currency XTR). The Mini App opens it with Telegram.WebApp.openInvoice.
//    Coins are credited ONLY when Telegram sends `successful_payment` to the telegram-bot webhook — never from here.
//  - action "refund": an admin with `payments.refund` refunds a paid order. Coins are taken back first (SQL), then the Stars
//    are returned with refundStarPayment; if Telegram refuses, the SQL step is reverted.
// The bot token is the Supabase secret TELEGRAM_BOT_TOKEN and never reaches the browser.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

async function botApi(token: string, method: string, body: unknown) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.json();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) return json({ ok: false, error: 'payments-not-configured' }, 503);

  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: userData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !userData.user) return json({ ok: false, error: 'unauthorized' }, 401);
  const uid = userData.user.id;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'bad-json' }, 400);
  }

  if (body?.action === 'create') {
    const pkg = String(body.package_id ?? '');
    if (!/^[a-z0-9_-]{2,32}$/.test(pkg)) return json({ ok: false, error: 'bad-package' }, 400);
    const { data: order, error } = await admin.rpc('payment_create', { p_user: uid, p_package: pkg });
    if (error || !order) {
      const msg = error?.message ?? '';
      return json({ ok: false, error: /restricted/.test(msg) ? 'restricted' : /too many/.test(msg) ? 'too-many' : /not found/.test(msg) ? 'bad-package' : 'server' }, 400);
    }
    const lang = body.lang === 'en' ? 'en' : 'uz';
    const title = `${fmt(order.coins)} DAMEO Coins`;
    const description = lang === 'en' ? `Top up your DAMEO balance with ${fmt(order.coins)} coins 🪙` : `DAMEO balansini ${fmt(order.coins)} tangaga to'ldirish 🪙`;
    const link = await botApi(token, 'createInvoiceLink', {
      title,
      description,
      payload: order.order_id,
      currency: 'XTR',
      prices: [{ label: title, amount: order.stars }],
    });
    if (!link?.ok) return json({ ok: false, error: 'telegram', detail: link?.description ?? null }, 502);
    return json({ ok: true, order_id: order.order_id, link: link.result, stars: order.stars, coins: order.coins });
  }

  // DAMEO Pass Premium: one Stars invoice per season; Premium opens only on successful_payment (telegram-bot webhook)
  if (body?.action === 'pass_premium') {
    const { data: order, error } = await admin.rpc('pass_order_create', { p_user: uid });
    if (error || !order) {
      const msg = error?.message ?? '';
      return json({ ok: false, error: /already/.test(msg) ? 'already' : /restricted/.test(msg) ? 'restricted' : /too many/.test(msg) ? 'too-many' : 'server' }, 400);
    }
    const en = body.lang === 'en';
    const title = `DAMEO PASS · Premium · Season ${String(order.season).padStart(2, '0')}`;
    const description = en
      ? '20 exclusive Premium rewards: crown frames, crystal pieces, combo effects, a gold board, emoji 👑'
      : "20 ta eksklyuziv Premium mukofot: tojli ramkalar, billur donalar, combo effektlar, oltin doska, emoji 👑";
    const link = await botApi(token, 'createInvoiceLink', {
      title,
      description,
      payload: `pass:${order.order_id}`,
      currency: 'XTR',
      prices: [{ label: 'Premium Pass', amount: order.stars }],
    });
    if (!link?.ok) return json({ ok: false, error: 'telegram', detail: link?.description ?? null }, 502);
    return json({ ok: true, order_id: order.order_id, link: link.result, stars: order.stars });
  }

  // Event tickets 🎟 (migration 0069): a Stars invoice per pack; tickets are added only on successful_payment (telegram-bot)
  if (body?.action === 'tickets') {
    const pack = String(body.pack ?? '');
    if (!/^p(50|100|250)$/.test(pack)) return json({ ok: false, error: 'bad-package' }, 400);
    const { data: order, error } = await admin.rpc('ticket_order_create', { p_user: uid, p_pack: pack });
    if (error || !order) {
      const msg = error?.message ?? '';
      return json({ ok: false, error: /restricted/.test(msg) ? 'restricted' : /too many/.test(msg) ? 'too-many' : /not found/.test(msg) ? 'bad-package' : 'server' }, 400);
    }
    const en = body.lang === 'en';
    const title = en ? `${order.tickets} Event tickets 🎟` : `${order.tickets} ta Event chipta 🎟`;
    const description = en
      ? 'Tickets for DAMEO Event games: All Kings, Reverse, Bomb, Fog, Quiz Checkers, "How well do you know me?"'
      : "DAMEO Event o'yinlari uchun chipta: Hamma damka, Teskari, Bomb, Fog, Savolli shashka, \"Meni qanchalar bilasan?\"";
    const link = await botApi(token, 'createInvoiceLink', {
      title,
      description,
      payload: `tk:${order.order_id}`,
      currency: 'XTR',
      prices: [{ label: title, amount: order.stars }],
    });
    if (!link?.ok) return json({ ok: false, error: 'telegram', detail: link?.description ?? null }, 502);
    return json({ ok: true, order_id: order.order_id, link: link.result, stars: order.stars, tickets: order.tickets });
  }

  // Winter Fair (0080): a Stars invoice per item; the item is handed over only on successful_payment (telegram-bot)
  if (body?.action === 'fair') {
    const kind = String(body.kind ?? '');
    const id = String(body.id ?? '');
    if (!/^(piece|board|frame|avatar)$/.test(kind) || !/^[a-z0-9-]{2,40}$/.test(id)) return json({ ok: false, error: 'bad-item' }, 400);
    const { data: order, error } = await admin.rpc('fair_order_create', { p_user: uid, p_kind: kind, p_id: id });
    if (error || !order) {
      const msg = error?.message ?? '';
      return json({ ok: false, error: /closed/.test(msg) ? 'closed' : /owned/.test(msg) ? 'owned' : /sold out/.test(msg) ? 'sold out' : /restricted/.test(msg) ? 'restricted' : /too many/.test(msg) ? 'too-many' : 'server' }, 400);
    }
    const en = body.lang === 'en';
    const what = en ? { piece: '3D pieces', board: 'board', frame: 'avatar frame' }[kind] : { piece: '3D donalar', board: 'doska', frame: 'avatar ramkasi' }[kind];
    const ava = kind === 'avatar'; // profile pictures (0103): always on sale, not a part of the fair
    const title = `${ava ? '🖼' : order.limited ? '♟' : '❄️'} ${en ? order.name_en : order.name_uz}`.slice(0, 32);
    const board = en ? order.board_en : order.board_uz;
    const description = ava
      ? (en ? 'DAMEO: a picture for your profile. Yours forever.' : "DAMEO: profilingiz uchun avatar. Abadiy sizniki bo'ladi.")
      : order.limited // a numbered board (0104)
      ? (en ? `DAMEO: a limited board, one of ${order.supply} numbered copies. Yours forever.` : `DAMEO: limited doska, atigi ${order.supply} nusxadan biri, o'z raqami bilan. Abadiy sizniki bo'ladi.`)
      : en
      ? `DAMEO Winter Fair: ${what}${board ? ` + the "${board}" board as a gift` : ''}. Yours forever.`
      : `DAMEO Qishki yarmarka: ${what}${board ? ` + "${board}" doskasi sovg'a` : ''}. Abadiy sizniki bo'ladi.`;
    const link = await botApi(token, 'createInvoiceLink', {
      title,
      description,
      payload: `fr:${order.order_id}`,
      currency: 'XTR',
      prices: [{ label: title, amount: order.stars }],
    });
    if (!link?.ok) return json({ ok: false, error: 'telegram', detail: link?.description ?? null }, 502);
    return json({ ok: true, order_id: order.order_id, link: link.result, stars: order.stars });
  }

  // Rating back to 1200 for Stars (0076): only below 1200, once every 30 days; changed only on successful_payment
  if (body?.action === 'rating_reset') {
    const { data: order, error } = await admin.rpc('rating_reset_order_create', { p_user: uid });
    if (error || !order) {
      const msg = error?.message ?? '';
      return json({ ok: false, error: /restricted/.test(msg) ? 'restricted' : /too soon/.test(msg) ? 'too-soon' : /not below/.test(msg) ? 'not-below' : /too many/.test(msg) ? 'too-many' : 'server' }, 400);
    }
    const en = body.lang === 'en';
    const title = en ? 'Rating back to 1200 ↺' : 'Reyting 1200 ga qaytarish ↺';
    const description = en
      ? `Your rating (${order.rating}) is set back to 1200. Games, wins, coins and items stay. Once every 30 days.`
      : `Reytingingiz (${order.rating}) 1200 ga qaytariladi. O'yinlar, g'alabalar, tangalar va buyumlar saqlanadi. 30 kunda bir marta.`;
    const link = await botApi(token, 'createInvoiceLink', {
      title,
      description,
      payload: `rr:${order.order_id}`,
      currency: 'XTR',
      prices: [{ label: title, amount: order.stars }],
    });
    if (!link?.ok) return json({ ok: false, error: 'telegram', detail: link?.description ?? null }, 502);
    return json({ ok: true, order_id: order.order_id, link: link.result, stars: order.stars });
  }

  // Event rooms (0070): a player asked to join a room and its host is not in the app → the bot tells the host (once per request)
  if (body?.action === 'room_notify') {
    const code = String(body.code ?? '').toUpperCase();
    if (!/^[A-Z2-9]{5}$/.test(code)) return json({ ok: false, error: 'bad-code' }, 400);
    const { data: n, error } = await admin.rpc('event_room_notify_info', { p_guest: uid, p_code: code });
    if (error || !n?.ok) return json({ ok: false });
    const MODES: Record<string, string> = { kings: 'Hamma damka', reverse: 'Teskari', quiz: 'Savolli shashka', bomb: 'Bomb', fog: "Tumanli o'yin", trivia: 'Meni qanchalar bilasan?', choice: 'Ikki Tanlov', wheel: "Taqdir G'ildiragi", mine: 'Sirli mina', seyf: 'Seyf' };
    const web = Deno.env.get('DAMEO_WEBAPP_URL') ?? 'https://dameo.uz/';
    const r = await botApi(token, 'sendMessage', {
      chat_id: Number(n.tg_id),
      text: `🎮 <b>${String(n.guest ?? 'O\'yinchi').replace(/[<>&]/g, '')}</b> sizning xonangizga kirmoqchi!\n«${MODES[n.mode] ?? n.mode}» · kod <b>${n.code}</b>\n\nTaklif 3 daqiqa amal qiladi — kirib o'yinni boshlang 👇`,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: "▶️ O'yinni boshlash", web_app: { url: `${web}#/event/room?mode=${n.mode}&host=${n.code}` } }]] },
    });
    return json({ ok: !!r?.ok });
  }

  if (body?.action === 'refund') {
    const orderId = String(body.order_id ?? '');
    const reason = String(body.reason ?? '').trim();
    if (!/^[0-9a-f-]{36}$/.test(orderId)) return json({ ok: false, error: 'bad-order' }, 400);
    // step 1: permission + coins back + order refunded (all in one SQL transaction)
    const { data: info, error } = await admin.rpc('payment_refund_begin', { p_order: orderId, p_admin: uid, p_reason: reason });
    if (error || !info) {
      const msg = error?.message ?? '';
      return json({ ok: false, error: /forbidden/.test(msg) ? 'forbidden' : /insufficient/.test(msg) ? 'coins-spent' : /reason/.test(msg) ? 'reason' : msg || 'server' }, 400);
    }
    // step 2: return the Stars through Telegram
    const r = await botApi(token, 'refundStarPayment', { user_id: info.tg_user_id, telegram_payment_charge_id: info.charge_id });
    if (!r?.ok) {
      await admin.rpc('payment_refund_revert', { p_order: orderId, p_admin: uid, p_error: r?.description ?? 'telegram error' });
      return json({ ok: false, error: 'telegram', detail: r?.description ?? null }, 502);
    }
    return json({ ok: true });
  }

  return json({ ok: false, error: 'bad-request' }, 400);
});
