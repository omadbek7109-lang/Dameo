import type { Lang } from '../i18n/index.tsx';

/** All words of the New Year box page (kept together: the page draws itself, outside React). */
const uz = {
  back: 'Orqaga', music: 'Musiqa', title: 'Yangi yil qutisi', forYou: 'Sizga atalgan maktublar', forHim: (n: string) => `${n} uchun maktublar`,
  sendLink: "Havolani do'stlaringizga yuboring!", askThem: "Ulardan siz haqingizda yangi yil tilaklarini yozib qoldirishlarini so'rang.",
  when: "qoldi. Barcha tilaklar 31-dekabr 23:59 da ochiladi. Shoshiling!", days: (n: number) => `${n} kun`,
  create: 'Quti yaratish', share: 'Havolani yuborish',
  writeTo: (n: string) => `${n} uchun tilak`, writeSub: "Maktubingiz 31-dekabr 23:59 da ochiladi", wish: 'Tilak matni', ph: 'Yangi yilda senga tilagim...',
  yourName: 'Ismingiz:', nameFirst: 'Ismingizni yozing yoki yashiring', font: 'Shrift', hide: 'Ismimni yashirish', put: 'Qutiga solish', sending: 'Yuborilyapti...',
  sent: 'Qutiga tushdi!', already: 'Tilak qutida!', opensIn: 'Maktub ochilishiga qoldi:', mineT: "Do'stlaringiz sizga nima tilaydi?", mineS: "O'z qutingizni yarating va ulardan ham so'rang.",
  mineB: "O'zimga quti yaratish", haveT: "Sizning qutingiz ham kutyapti", haveS: "Havolangizni yana do'stlaringizga yuboring.", toBox: 'Mening qutim',
  openT: 'Qutini oching', openB: 'Qutini ochish', came: 'Sizga kelgan maktublar', nowT: 'Kutgan payt keldi', nowS: "Do'stlaringiz siz haqingizda nima yozganini hozir bilib olasiz.",
  noneT: 'Yangi yilingiz bilan!', noneS: "Bu safar qutiga maktub tushmadi. DAMEO sizga sog'lik, omad va ko'p g'alabalar tilaydi!", toArena: 'Arenaga qaytish',
  whoWrote: 'Kim yozdi ekan?', tapEnv: 'Ochish uchun konvertni bosing', next: 'Keyingi maktub', again: "Boshidan o'qish", secret: "Sirli do'st",
  report: 'Shikoyat', reported: 'Shikoyatingiz qabul qilindi', repDone: 'Shikoyat qilingan', hidden: "Bu maktubda nojo'ya so'z bor edi, shuning uchun yashirildi.",
  msgT: "Do'stlaringiz shu xabarni ko'radi", msg: (n: string) => `🎁 ${n} yangi yil qutisini yaratdi\n\nMen haqimda nima deb o'ylaysiz? Tilagingizni yozib qoldiring, xohlasangiz ismingizni yashiring 🤫\n\n🔒 Maktublar 31-dekabr 23:59 da ochiladi`, wishB: '✍️ Tilak yozish', pic: 'share-uz',
  inTg: 'Telegramda yuborish', copy: 'Havolani nusxalash', copied: 'Havola nusxalandi',
  patience: 'Sabr qiling, 31-dekabr 23:59 da ochiladi', first: 'Avval quti yarating', allow: 'Quti ochilganda xabar berishimiz uchun ruxsat bering', sealed: 'Qutingiz tayyor va muhrlandi!',
  closed: "Tilak yozish vaqti tugadi. Yangi yilingiz bilan!", retry: 'Qayta urinish',
  test: "Sinov: hozir ochib ko'rish", testNone: "Avval qutingizga maktub yozdiring",
  err: {
    auth: 'Avval DAMEO ga kiring', closed: 'Tilak yozish vaqti tugadi', notfound: 'Bunday quti topilmadi. Havolani tekshiring', self: "O'zingizga yoza olmaysiz",
    empty: 'Avval tilagingizni yozing', long: 'Tilak juda uzun', blocked: "Yuborib bo'lmadi: nojo'ya so'z, havola yoki karta raqami bor",
    once: "Siz bu qutiga tilak yozib bo'lgansiz", restricted: 'Akkauntingiz vaqtincha cheklangan', limit: "Bugun juda ko'p tilak yozdingiz. Ertaga davom eting", full: "Bu quti to'lib ketdi!", net: "Internet bilan aloqa yo'q. Qayta urinib ko'ring",
  } as Record<string, string>,
};
const en: typeof uz = {
  back: 'Back', music: 'Music', title: 'New Year box', forYou: 'Letters for you', forHim: (n) => `Letters for ${n}`,
  sendLink: 'Send the link to your friends!', askThem: 'Ask them to leave their New Year wishes for you.',
  when: 'left. Every wish opens on 31 December at 23:59. Hurry up!', days: (n) => `${n} ${n === 1 ? 'day' : 'days'}`,
  create: 'Create a box', share: 'Send the link',
  writeTo: (n) => `A wish for ${n}`, writeSub: 'Your letter opens on 31 December at 23:59', wish: 'Your wish', ph: 'In the new year I wish you...',
  yourName: 'Your name:', nameFirst: 'Write your name or hide it', font: 'Font', hide: 'Hide my name', put: 'Put it in the box', sending: 'Sending...',
  sent: "It's in the box!", already: 'Wish is inside!', opensIn: 'The letter opens in:', mineT: 'What will your friends wish you?', mineS: 'Create your own box and ask them too.',
  mineB: 'Create my box', haveT: 'Your box is waiting too', haveS: 'Send your link to more friends.', toBox: 'My box',
  openT: 'Open the box', openB: 'Open the box', came: 'Letters you got', nowT: 'The moment has come', nowS: 'Find out what your friends wrote to you.',
  noneT: 'Happy New Year!', noneS: 'No letters came this time. DAMEO wishes you health, luck and many wins!', toArena: 'Back to the Arena',
  whoWrote: 'Who wrote it?', tapEnv: 'Tap the envelope to open it', next: 'Next letter', again: 'Read again', secret: 'A secret friend',
  report: 'Report', reported: 'Your report was received', repDone: 'Reported', hidden: 'This letter had bad words, so it is hidden.',
  msgT: 'Your friends will see this', msg: (n) => `🎁 ${n} made a New Year box\n\nWhat do you think of me? Leave a wish, and hide your name if you like 🤫\n\n🔒 The letters open on 31 December at 23:59`, wishB: '✍️ Write a wish', pic: 'share-en',
  inTg: 'Send in Telegram', copy: 'Copy the link', copied: 'The link is copied',
  patience: 'Be patient: it opens on 31 December at 23:59', first: 'Create a box first', allow: 'Allow messages, so we can tell you when the box opens', sealed: 'Your box is ready and sealed!',
  closed: 'The time for wishes is over. Happy New Year!', retry: 'Try again',
  test: 'Test: open it now', testNone: 'Get a letter in your box first',
  err: {
    auth: 'Sign in to DAMEO first', closed: 'The time for wishes is over', notfound: 'This box was not found. Check the link', self: 'You cannot write to yourself',
    empty: 'Write your wish first', long: 'The wish is too long', blocked: 'Not sent: it has a bad word, a link or a card number',
    once: 'You have already written to this box', restricted: 'Your account is restricted for now', limit: 'Too many letters today. Go on tomorrow', full: 'This box is full!', net: 'No connection. Please try again',
  },
};
export const TEXT: Record<Lang, typeof uz> = { uz, en };
