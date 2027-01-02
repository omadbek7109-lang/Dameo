// Edge Function `telegram-bot` (Deno): the bot's chat side.
//  - POST from Telegram (webhook): answers /start (and /play, /help) with a welcome text + "open the game" button,
//    and records the chat in bot_subscribers (for admin broadcasts).
//  - "/start room_<CODE>" (room invitation link t.me/<bot>?start=room_<CODE>): checks that the room exists and is still
//    waiting, then sends one button that opens the Mini App straight into the room (the app joins it automatically).
//  - my_chat_member: remembers channels/groups the bot was made admin of (bot_chats) for the gift-orders channel.
//  - GET ?setup=1: registers this function as the bot's webhook (with a secret header), sets the menu button
//    and the command list. Safe to call repeatedly; it only points the bot at this same function.
//  - Telegram Stars payments: answers pre_checkout_query (SQL payment_precheck decides) and, on successful_payment,
//    credits the DAMEO Coins exactly once (SQL payment_complete, unique Telegram charge id) and thanks the player.
// Deploy with verify_jwt = false (Telegram does not send a Supabase JWT); requests are authenticated
// with Telegram's X-Telegram-Bot-Api-Secret-Token header instead.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const WEBAPP_URL = Deno.env.get('DAMEO_WEBAPP_URL') ?? 'https://omadbek7109-lang.github.io/Dameo/';
const CHANNEL_URL = 'https://t.me/Dameo_channel';

const enc = new TextEncoder();
async function webhookSecret(token: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(token), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode('dameo-webhook')));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function tg(token: string, method: string, body: unknown) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.json();
}

function welcome(lang: string | undefined, name: string) {
  if (lang?.startsWith('en')) {
    return (
      `♟ <b>DAMEO</b> — online checkers\n\n` +
      `Hi, ${name}! Play friends or the bot, climb the leaderboard and reach Level 100 🏆\n\n` +
      `Tap the button below to start 👇\n\n` +
      `━━━━━━━━━━━━\n` +
      `Cheap Premium and Stars: @Flect_starsBot ✨`
    );
  }
  return (
    `♟ <b>DAMEO</b> — onlayn shashka\n\n` +
    `Salom, ${name}! Do'stlaring yoki bot bilan o'yna, reytingda ko'taril va Level 100 ga yet 🏆\n\n` +
    `O'yinni boshlash uchun pastdagi tugmani bosing 👇\n\n` +
    `━━━━━━━━━━━━\n` +
    `Arzon Premium va Stars olish uchun @Flect_starsBot ✨`
  );
}
const escapeHtml = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

Deno.serve(async (req) => {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) return new Response('TELEGRAM_BOT_TOKEN missing', { status: 500 });
  const secret = await webhookSecret(token);
  const url = new URL(req.url);

  if (req.method === 'GET' && url.searchParams.get('setup') === '1') {
    const self = `${Deno.env.get('SUPABASE_URL')}/functions/v1/telegram-bot`;
    const me = await tg(token, 'getMe', {});
    const info = await tg(token, 'getWebhookInfo', {});
    const current: string = info?.result?.url ?? '';
    // Never silently take over a bot that is already served by another backend.
    if (current && current !== self && url.searchParams.get('force') !== '1') {
      return Response.json({ ok: false, error: 'bot-has-other-webhook', bot: me?.result?.username, current_webhook_host: new URL(current).host });
    }
    const results = {
      bot: me?.result?.username,
      previous_webhook: current || null,
      webhook: await tg(token, 'setWebhook', { url: self, secret_token: secret, allowed_updates: ['message', 'pre_checkout_query', 'my_chat_member'], drop_pending_updates: false }),
      menu: await tg(token, 'setChatMenuButton', { menu_button: { type: 'web_app', text: "O'ynash", web_app: { url: WEBAPP_URL } } }),
      commands: await tg(token, 'setMyCommands', { commands: [{ command: 'start', description: "DAMEO — o'yinni ochish" }] }),
      commands_en: await tg(token, 'setMyCommands', { commands: [{ command: 'start', description: 'DAMEO — open the game' }], language_code: 'en' }),
    };
    return Response.json(results);
  }

  if (req.method === 'GET' && url.searchParams.get('me') === '1') {
    const me = await tg(token, 'getMe', {});
    const r = me?.result ?? {};
    return Response.json({ username: r.username, has_main_web_app: r.has_main_web_app ?? null });
  }
  if (req.method !== 'POST') return new Response('ok');
  if (req.headers.get('x-telegram-bot-api-secret-token') !== secret) return new Response('forbidden', { status: 403 });

  let update: any;
  try {
    update = await req.json();
  } catch {
    return new Response('ok');
  }
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const db = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  // ---- Stars: Telegram asks whether this payment may go through (must answer within 10 s)
  const pcq = update?.pre_checkout_query;
  if (pcq?.id) {
    let error: string | null = 'Order not found';
    const passId = String(pcq.invoice_payload ?? '').replace(/^pass:/, '');
    const tkId = String(pcq.invoice_payload ?? '').replace(/^tk:/, '');
    const rrId = String(pcq.invoice_payload ?? '').replace(/^rr:/, '');
    const frId = String(pcq.invoice_payload ?? '').replace(/^fr:/, '');
    if (String(pcq.invoice_payload ?? '').startsWith('fr:') && UUID.test(frId)) {
      // Winter Fair item (0080)
      const { data, error: e } = await db().rpc('fair_payment_precheck', { p_order: frId, p_stars: pcq.total_amount, p_currency: pcq.currency, p_tg: pcq.from?.id });
      error = e ? 'Server error, please try again' : (data as string | null);
    } else if (String(pcq.invoice_payload ?? '').startsWith('rr:') && UUID.test(rrId)) {
      // rating back to 1200 (0076)
      const { data, error: e } = await db().rpc('rating_reset_precheck', { p_order: rrId, p_stars: pcq.total_amount, p_currency: pcq.currency, p_tg: pcq.from?.id });
      error = e ? 'Server error, please try again' : (data as string | null);
    } else if (String(pcq.invoice_payload ?? '').startsWith('tk:') && UUID.test(tkId)) {
      // Event tickets pack (0069)
      const { data, error: e } = await db().rpc('ticket_payment_precheck', { p_order: tkId, p_stars: pcq.total_amount, p_currency: pcq.currency, p_tg: pcq.from?.id });
      error = e ? 'Server error, please try again' : (data as string | null);
    } else if (String(pcq.invoice_payload ?? '').startsWith('pass:') && UUID.test(passId)) {
      // DAMEO Pass Premium order
      const { data, error: e } = await db().rpc('pass_payment_precheck', { p_order: passId, p_stars: pcq.total_amount, p_currency: pcq.currency, p_tg: pcq.from?.id });
      error = e ? 'Server error, please try again' : (data as string | null);
    } else if (UUID.test(String(pcq.invoice_payload ?? ''))) {
      const { data, error: e } = await db().rpc('payment_precheck', {
        p_order: pcq.invoice_payload, p_stars: pcq.total_amount, p_currency: pcq.currency, p_tg: pcq.from?.id,
      });
      error = e ? 'Server error, please try again' : (data as string | null);
    }
    await tg(token, 'answerPreCheckoutQuery', error ? { pre_checkout_query_id: pcq.id, ok: false, error_message: error } : { pre_checkout_query_id: pcq.id, ok: true });
    return new Response('ok');
  }

  // ---- the bot was added to / removed from a channel or group: remember it (admin panel picks the orders channel)
  const mcm = update?.my_chat_member;
  if (mcm?.chat?.id && mcm.chat.type !== 'private') {
    const st = mcm.new_chat_member ?? {};
    await db().rpc('bot_chat_upsert', {
      p_chat_id: mcm.chat.id,
      p_title: String(mcm.chat.title ?? mcm.chat.username ?? mcm.chat.id).slice(0, 128),
      p_username: mcm.chat.username ?? null,
      p_type: String(mcm.chat.type),
      p_status: String(st.status ?? ''),
      p_can_post: st.status === 'administrator' ? (mcm.chat.type === 'channel' ? st.can_post_messages === true : true) : false,
    });
    return new Response('ok');
  }

  const msg = update?.message;
  const text: string = msg?.text ?? '';

  // ---- Stars: the payment went through → credit the coins (idempotent on the Telegram charge id)
  const paid = msg?.successful_payment;
  if (paid && String(paid.invoice_payload ?? '').startsWith('fr:')) {
    // Winter Fair (0080): handed over only here, once (unique Telegram charge id)
    const id = String(paid.invoice_payload).slice(3);
    const { data, error } = await db().rpc('fair_payment_complete', {
      p_order: UUID.test(id) ? id : '00000000-0000-0000-0000-000000000000',
      p_charge: paid.telegram_payment_charge_id, p_provider_charge: paid.provider_payment_charge_id ?? null,
      p_stars: paid.total_amount, p_tg: msg.from?.id, p_raw: paid,
    });
    if (error) return new Response('retry', { status: 500 });
    const en = msg.from?.language_code?.startsWith('en');
    const r = data as { ok: boolean; duplicate?: boolean; name_uz?: string; name_en?: string; kind?: string; limited?: boolean; serial?: number; supply?: number | null };
    if (r?.ok && !r.duplicate && r.kind === 'avatar') {
      // a profile picture (0103)
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? `🖼 “${r.name_en}” is yours forever!` : `🖼 «${r.name_uz}» abadiy sizniki!`,
        reply_markup: { inline_keyboard: [[{ text: en ? '🖼 My pictures' : '🖼 Avatarlarim', web_app: { url: `${WEBAPP_URL}#/avatar` } }]] },
      });
    } else if (r?.ok && !r.duplicate && r.limited) {
      // a numbered board (0104)
      const no = `#${String(r.serial ?? 0).padStart(3, '0')}${r.supply ? `/${r.supply}` : ''}`;
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? `♟ “${r.name_en}” ${no} is yours forever!` : `♟ «${r.name_uz}» ${no} abadiy sizniki!`,
        reply_markup: { inline_keyboard: [[{ text: en ? '♟ Open the boards' : '♟ Doskalarni ochish', web_app: { url: `${WEBAPP_URL}#/shop?cat=boards` } }]] },
      });
    } else if (r?.ok && !r.duplicate) {
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? `❄️ “${r.name_en}” is yours forever! Open the fair and wear it.` : `❄️ «${r.name_uz}» abadiy sizniki! Yarmarkani ochib, kiyib oling.`,
        reply_markup: { inline_keyboard: [[{ text: en ? '❄️ Open the fair' : '❄️ Yarmarkani ochish', web_app: { url: `${WEBAPP_URL}#/shop?cat=fair` } }]] },
      });
    } else if (r && !r.ok) {
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? 'The payment needs a check — please write to @dameo_moderator.' : "To'lovni tekshirish kerak — iltimos, @dameo_moderator ga yozing.",
      });
    }
    return new Response('ok');
  }
  if (paid && String(paid.invoice_payload ?? '').startsWith('rr:')) {
    // rating back to 1200 (0076): changed only here, once (unique Telegram charge id)
    const id = String(paid.invoice_payload).slice(3);
    const { data, error } = await db().rpc('rating_reset_complete', {
      p_order: UUID.test(id) ? id : '00000000-0000-0000-0000-000000000000',
      p_charge: paid.telegram_payment_charge_id, p_provider_charge: paid.provider_payment_charge_id ?? null,
      p_stars: paid.total_amount, p_tg: msg.from?.id, p_raw: paid,
    });
    if (error) return new Response('retry', { status: 500 });
    const en = msg.from?.language_code?.startsWith('en');
    const r = data as { ok: boolean; duplicate?: boolean; old_rating?: number; rating?: number };
    if (r?.ok && !r.duplicate) {
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? `↺ Your rating is back to ${r.rating} (was ${r.old_rating}). Good luck!` : `↺ Reytingingiz ${r.rating} ga qaytarildi (avval ${r.old_rating} edi). Omad!`,
        reply_markup: { inline_keyboard: [[{ text: en ? '♟ Play' : "♟ O'ynash", web_app: { url: WEBAPP_URL } }]] },
      });
    } else if (r && !r.ok) {
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? 'The payment needs a check — please write to @dameo_moderator.' : "To'lovni tekshirish kerak — iltimos, @dameo_moderator ga yozing.",
      });
    }
    return new Response('ok');
  }
  if (paid && String(paid.invoice_payload ?? '').startsWith('tk:')) {
    // Event tickets: added only here, once (unique Telegram charge id)
    const id = String(paid.invoice_payload).slice(3);
    const { data, error } = await db().rpc('ticket_payment_complete', {
      p_order: UUID.test(id) ? id : '00000000-0000-0000-0000-000000000000',
      p_charge: paid.telegram_payment_charge_id, p_provider_charge: paid.provider_payment_charge_id ?? null,
      p_stars: paid.total_amount, p_tg: msg.from?.id, p_raw: paid,
    });
    if (error) return new Response('retry', { status: 500 });
    const en = msg.from?.language_code?.startsWith('en');
    const r = data as { ok: boolean; duplicate?: boolean; tickets?: number; balance?: number };
    if (r?.ok && !r.duplicate) {
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? `🎟 +${r.tickets} Event tickets! You have ${r.balance} now.` : `🎟 +${r.tickets} ta Event chipta! Hozir sizda ${r.balance} ta.`,
        reply_markup: { inline_keyboard: [[{ text: en ? '🎉 Open Event' : "🎉 Event'ni ochish", web_app: { url: `${WEBAPP_URL}#/event` } }]] },
      });
    } else if (r && !r.ok) {
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? '⚠️ We received your payment but need to check it. Support will contact you.' : "⚠️ To'lov qabul qilindi, lekin tekshiruv kerak. Yordam xizmati siz bilan bog'lanadi.",
      });
    }
    return new Response('ok');
  }
  if (paid && String(paid.invoice_payload ?? '').startsWith('pass:')) {
    // DAMEO Pass Premium: opens only here, once (unique Telegram charge id)
    const id = String(paid.invoice_payload).slice(5);
    const { data, error } = await db().rpc('pass_payment_complete', {
      p_order: UUID.test(id) ? id : '00000000-0000-0000-0000-000000000000',
      p_charge: paid.telegram_payment_charge_id, p_provider_charge: paid.provider_payment_charge_id ?? null,
      p_stars: paid.total_amount, p_tg: msg.from?.id, p_raw: paid,
    });
    if (error) return new Response('retry', { status: 500 });
    const en = msg.from?.language_code?.startsWith('en');
    const r = data as { ok: boolean; duplicate?: boolean };
    if (r?.ok && !r.duplicate) {
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? '👑 Premium Pass is open! 20 exclusive rewards are waiting for you.' : "👑 Premium Pass ochildi! 20 ta eksklyuziv mukofot sizni kutmoqda.",
        reply_markup: { inline_keyboard: [[{ text: en ? '🎁 Open DAMEO PASS' : '🎁 DAMEO PASS ni ochish', web_app: { url: `${WEBAPP_URL}#/pass` } }]] },
      });
    } else if (r && !r.ok) {
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? '⚠️ We received your payment but need to check it. Support will contact you.' : "⚠️ To'lov qabul qilindi, lekin tekshiruv kerak. Yordam xizmati siz bilan bog'lanadi.",
      });
    }
    return new Response('ok');
  }
  if (paid) {
    const { data, error } = await db().rpc('payment_complete', {
      p_order: UUID.test(String(paid.invoice_payload ?? '')) ? paid.invoice_payload : '00000000-0000-0000-0000-000000000000',
      p_charge: paid.telegram_payment_charge_id, p_provider_charge: paid.provider_payment_charge_id ?? null,
      p_stars: paid.total_amount, p_tg: msg.from?.id, p_raw: paid,
    });
    if (error) return new Response('retry', { status: 500 });          // Telegram retries the update later
    const en = msg.from?.language_code?.startsWith('en');
    const r = data as { ok: boolean; duplicate?: boolean; coins?: number; balance?: number };
    if (r?.ok && !r.duplicate) {
      const n = (x: number) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en
          ? `✅ Payment received!\n\n🪙 +${n(r.coins ?? 0)} DAMEO Coins\nBalance: ${n(r.balance ?? 0)} 🪙`
          : `✅ To'lov qabul qilindi!\n\n🪙 +${n(r.coins ?? 0)} DAMEO Coins\nBalans: ${n(r.balance ?? 0)} 🪙`,
        reply_markup: { inline_keyboard: [[{ text: en ? '🛍 Open the shop' : "🛍 Do'konni ochish", web_app: { url: `${WEBAPP_URL}#/shop` } }]] },
      });
    } else if (r && !r.ok) {
      await tg(token, 'sendMessage', {
        chat_id: msg.chat.id,
        text: en ? '⚠️ We received your payment but need to check it. Support will contact you.' : "⚠️ To'lov qabul qilindi, lekin tekshiruv kerak. Yordam xizmati siz bilan bog'lanadi.",
      });
    }
    return new Response('ok');
  }
  if (msg?.chat?.type === 'private' && /^\/(start|play|help)\b/.test(text)) {
    const from = msg.from ?? {};
    // remember the chat for admin broadcasts (also un-marks someone who had blocked the bot and came back)
    await db().rpc('bot_subscriber_touch', { p_tg: msg.chat.id, p_first: from.first_name ?? null, p_username: from.username ?? null, p_lang: from.language_code ?? null })
      .then(() => {}, () => {});
    const name = escapeHtml(from.first_name || from.username || "o'yinchi");
    const lang: string | undefined = from.language_code;
    const en = lang?.startsWith('en');

    // "/start room_ABC123" (room invitation): check the room, then one button opens the Mini App straight into it
    const roomCode = /^room_([A-Z0-9]{4,8})$/i.exec(text.split(' ')[1] ?? '')?.[1]?.toUpperCase();
    if (roomCode) {
      const { data: room } = await db().from('matches').select('id, status, white_id, black_id').eq('code', roomCode)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      const { data: owner } = room ? await db().from('profiles').select('username, tg_id').eq('id', room.white_id).maybeSingle() : { data: null };
      const open = (hash: string, label: string) => ({ text: label, web_app: { url: `${WEBAPP_URL}${hash}` }, style: 'success' });
      let reply: { text: string; button: Record<string, unknown> };
      if (room?.status === 'waiting' && owner?.tg_id != null && String(owner.tg_id) === String(msg.chat.id)) {
        reply = {
          text: en ? `♟ This is your own room <b>${roomCode}</b>. Waiting for your friend to join…` : `♟ Bu sizning xonangiz: <b>${roomCode}</b>. Do'stingiz qo'shilishini kuting…`,
          button: open('#/play?mode=friends', en ? '♟ Open the game' : "♟ O'yinni ochish"),
        };
      } else if (room?.status === 'waiting') {
        const who = escapeHtml(owner?.username ?? (en ? 'A friend' : "Do'stingiz"));
        reply = {
          text: en
            ? `♟ <b>${who}</b> invites you to a game of checkers on DAMEO!\n\nRoom: <b>${roomCode}</b>\nTap the button below to join 👇`
            : `♟ <b>${who}</b> sizni DAMEO'da shashka o'ynashga taklif qildi!\n\nXona: <b>${roomCode}</b>\nQo'shilish uchun pastdagi tugmani bosing 👇`,
          button: open(`#/play?mode=friends&join=${roomCode}`, en ? '♟ Join the room' : "♟ Xonaga qo'shilish"),
        };
      } else {
        reply = {
          text: en
            ? `⚠️ Room <b>${roomCode}</b> is not available: it was not found, or the game has already started or ended.\n\nAsk your friend for a new invitation, or start a game yourself 👇`
            : `⚠️ <b>${roomCode}</b> xonasi mavjud emas: topilmadi yoki o'yin allaqachon boshlangan/tugagan.\n\nDo'stingizdan yangi taklif so'rang yoki o'zingiz o'yin boshlang 👇`,
          button: open('#/play?mode=friends', en ? '♟ Open the game' : "♟ O'yinni ochish"),
        };
      }
      const roomMsg = { chat_id: msg.chat.id, text: reply.text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
      const sentRoom = await tg(token, 'sendMessage', { ...roomMsg, reply_markup: { inline_keyboard: [[reply.button]] } });
      if (!sentRoom?.ok) {
        const { style: _s, ...plain } = reply.button;
        await tg(token, 'sendMessage', { ...roomMsg, reply_markup: { inline_keyboard: [[plain]] } });
      }
      return new Response('ok');
    }
    // "/start quti_CODE" (New Year box link): the picture of the box and one button that opens the writing page
    const boxCode = /^quti_([A-Z0-9]{8})$/i.exec(text.split(' ')[1] ?? '')?.[1]?.toUpperCase();
    if (boxCode) {
      const { data: box } = await db().from('ny_boxes').select('name').eq('code', boxCode).maybeSingle();
      const closed = Date.now() >= Date.parse('2026-12-31T23:59:00+05:00');
      const who = escapeHtml(box?.name ?? '');
      let caption: string;
      let button: Record<string, unknown>;
      if (box && !closed) {
        caption = en
          ? `🎁 <b>${who}</b> is waiting for your New Year wish!\n\nYour letter stays sealed and opens on 31 December at 23:59. You can hide your name 🤫`
          : `🎁 <b>${who}</b> sizdan yangi yil tilagini kutyapti!\n\nMaktubingiz muhrlanadi va 31-dekabr 23:59 da ochiladi. Ismingizni yashirsangiz ham bo'ladi 🤫`;
        button = { text: en ? '✍️ Write a wish' : '✍️ Tilak yozish', web_app: { url: `${WEBAPP_URL}#/quti?to=${boxCode}` }, style: 'success' };
      } else {
        caption = closed
          ? en ? '🎄 The time for wishes is over. Happy New Year!' : '🎄 Tilak yozish vaqti tugadi. Yangi yilingiz bilan!'
          : en ? '⚠️ This box was not found. Create your own and ask your friends for wishes!' : "⚠️ Bunday quti topilmadi. O'zingizga quti yarating va do'stlaringizdan tilak so'rang!";
        button = { text: en ? '🎁 My box' : '🎁 Mening qutim', web_app: { url: `${WEBAPP_URL}#/quti` }, style: 'success' };
      }
      const { style: _b, ...plainBtn } = button;
      const base = { chat_id: msg.chat.id, parse_mode: 'HTML' };
      const photo = { ...base, photo: `${WEBAPP_URL.replace(/\/*$/, "/")}quti/invite.jpg`, caption };
      // with the picture and a green button; without the colour; and, if the picture cannot be loaded, as plain text
      let ok = (await tg(token, 'sendPhoto', { ...photo, reply_markup: { inline_keyboard: [[button]] } }))?.ok;
      if (!ok) ok = (await tg(token, 'sendPhoto', { ...photo, reply_markup: { inline_keyboard: [[plainBtn]] } }))?.ok;
      if (!ok) await tg(token, 'sendMessage', { ...base, text: caption, reply_markup: { inline_keyboard: [[plainBtn]] } });
      return new Response('ok');
    }
    // "/start join_ABC123" (deep link) opens the game straight into that room
    const param = text.split(' ')[1] ?? '';
    // "/start ref_CODE" (invite link): remember the code; the Mini App sign-in links the friend (referral_pending)
    const refStart = /^ref_([A-Za-z2-9]{8})$/.exec(param)?.[1];
    if (refStart) await db().rpc('referral_pending_set', { p_tg: msg.chat.id, p_code: refStart }).then(() => {}, () => {});
    const appUrl = /^join_[A-Z0-9]{4,8}$/i.test(param) ? `${WEBAPP_URL}#/play?mode=friends&join=${param.slice(5).toUpperCase()}` : WEBAPP_URL;
    // coloured buttons (Bot API `style`): green = play, blue = channel; older apps show them in the default colour
    const buttons = [
      [{ text: lang?.startsWith('en') ? '♟ Play now' : "♟ O'yinni boshlash", web_app: { url: appUrl }, style: 'success' }],
      [{ text: lang?.startsWith('en') ? '📢 Our channel' : '📢 Bizning kanal', url: CHANNEL_URL, style: 'primary' }],
    ];
    const welcomeMsg = { chat_id: msg.chat.id, text: welcome(lang, name), parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
    const sent = await tg(token, 'sendMessage', { ...welcomeMsg, reply_markup: { inline_keyboard: buttons } });
    if (!sent?.ok) {
      // if Telegram ever refuses the colours, send the same message with plain buttons
      await tg(token, 'sendMessage', { ...welcomeMsg, reply_markup: { inline_keyboard: buttons.map((row) => row.map(({ style: _s, ...b }) => b)) } });
    }
  }
  return new Response('ok'); // always 200 so Telegram does not retry
});
