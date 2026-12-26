/**
 * "Ikki Tanlov" (This or That) — owner, 24 Dec 2026: before every move two things appear and both players pick one at the
 * same time. The same pick → the player whose turn it is moves; different → the turn passes to the other player.
 */
export interface ChoiceSide {
  e: string;
  t: string;
  /** the owner's picture (public/event/c-<img>.webp); without one the emoji is shown */
  img?: string;
}
export type ChoicePair = [ChoiceSide, ChoiceSide];

/** [emoji, text, emoji, text] — everyday things only, no right answer */
const RAW: Array<[string, string, string, string]> = [
  // food & drinks
  ['🍵', 'Choy', '☕', 'Kofe'],
  ['🍚', 'Osh', '🥟', 'Manti'],
  ['🍢', 'Shashlik', '🍜', "Lag'mon"],
  ['🍕', 'Pitsa', '🍔', 'Burger'],
  ['🌯', 'Lavash', '🌭', 'Hot-dog'],
  ['🍫', 'Shokolad', '🍦', 'Muzqaymoq'],
  ['🍎', 'Olma', '🍌', 'Banan'],
  ['🍉', 'Tarvuz', '🍈', 'Qovun'],
  ['🍓', 'Qulupnay', '🍒', 'Gilos'],
  ['🍇', 'Uzum', '🍑', 'Shaftoli'],
  ['🥤', 'Kola', '🧃', 'Sharbat'],
  ['🌶️', 'Achchiq', '🍯', 'Shirin'],
  ['🍳', 'Tuxum', '🥣', "Bo'tqa"],
  ['🍟', 'Kartoshka fri', '🥔', 'Chips'],
  ['🍗', 'Tovuq', '🥩', "Mol go'shti"],
  ['🐟', 'Baliq', '🍖', "Go'sht"],
  ['🎂', 'Tort', '🍪', 'Pechenye'],
  ['🥗', 'Salat', '🍲', "Sho'rva"],
  ['🏠', 'Uy ovqati', '🍽️', 'Restoran'],
  ['🍿', 'Popkorn', '🥜', 'Pista'],
  ['🍋', 'Limonli choy', '🥛', 'Sutli choy'],
  ['🫓', 'Issiq non', '🥐', 'Kruassan'],
  // nature & seasons
  ['🌊', 'Dengiz', '⛰️', "Tog'"],
  ['☀️', 'Yoz', '❄️', 'Qish'],
  ['🌸', 'Bahor', '🍂', 'Kuz'],
  ['🌅', 'Tong', '🌙', 'Tun'],
  ['🌧️', "Yomg'ir", '☃️', 'Qor'],
  ['🌞', 'Quyosh', '🌕', 'Oy'],
  ['🌲', "O'rmon", '🏜️', "Cho'l"],
  ['🏖️', 'Plyaj', '🏕️', 'Chodir'],
  ['🌇', 'Kunbotar', '🌄', 'Kunchiqar'],
  ['🏞️', "Ko'l", '🏝️', 'Orol'],
  // animals
  ['🐱', 'Mushuk', '🐶', 'It'],
  ['🦁', 'Sher', '🐯', "Yo'lbars"],
  ['🐴', 'Ot', '🐪', 'Tuya'],
  ['🐼', 'Panda', '🐨', 'Koala'],
  ['🦅', 'Burgut', '🦉', 'Boyqush'],
  ['🐰', 'Quyon', '🐹', 'Hamster'],
  ['🐬', 'Delfin', '🐧', 'Pingvin'],
  ['🦊', 'Tulki', '🐺', "Bo'ri"],
  // places & travel
  ['🏙️', 'Shahar', '🌾', 'Qishloq'],
  ['✈️', 'Samolyot', '🚆', 'Poyezd'],
  ['🚗', 'Mashina', '🏍️', 'Mototsikl'],
  ['🚲', 'Velosiped', '🛴', 'Samokat'],
  ['🗼', 'Parij', '🗽', 'Nyu-York'],
  ['🕌', 'Samarqand', '🏰', 'Xiva'],
  ['🇹🇷', 'Turkiya', '🇦🇪', 'Dubay'],
  ['🇯🇵', 'Yaponiya', '🇰🇷', 'Koreya'],
  ['🏡', 'Hovli', '🏢', 'Kvartira'],
  ['🏨', 'Mehmonxona', '⛺', 'Palatka'],
  ['🗺️', 'Yangi joy', '💛', 'Sevimli joy'],
  ['🚶', 'Piyoda sayr', '🚕', 'Taksi'],
  ['🎢', 'Attraksion', '🦒', "Hayvonot bog'i"],
  // screen & music
  ['🎬', 'Kino', '📺', 'Serial'],
  ['👻', "Qo'rqinchli", '🔍', 'Sirli film'],
  ['📖', 'Kitob', '🎬', 'Film'],
  ['🎵', 'Musiqa', '🎙️', 'Podkast'],
  ['🎸', 'Gitara', '🎹', 'Pianino'],
  ['🎤', 'Kuylash', '💃', 'Raqs'],
  ['📱', 'Telefon', '💻', 'Noutbuk'],
  ['🎮', "O'yin", '📚', 'Kitob'],
  ['💬', 'Xabar', '📞', "Qo'ng'iroq"],
  ['✍️', 'Matn', '🎤', 'Ovozli xabar'],
  ['📸', 'Suratga olish', '🤳', 'Suratga tushish'],
  ['📷', 'Instagram', '▶️', 'YouTube'],
  ['🎭', 'Teatr', '🎪', 'Sirk'],
  // sport & games
  ['⚽', 'Futbol', '🏀', 'Basketbol'],
  ['🏊', 'Suzish', '🏃', 'Yugurish'],
  ['🎾', 'Tennis', '🏓', 'Stol tennisi'],
  ['🥊', 'Boks', '🤼', 'Kurash'],
  ['⛸️', 'Konki', '⛷️', "Chang'i"],
  ['♟️', 'Shaxmat', '🔘', 'Shashka'],
  ['🎳', 'Bouling', '🎱', 'Bilyard'],
  ['🏋️', 'Sport zal', '🧘', 'Yoga'],
  // style & things
  ['⚫', 'Qora', '⚪', 'Oq'],
  ['🔴', 'Qizil', '🔵', "Ko'k"],
  ['🟢', 'Yashil', '🟣', 'Binafsha'],
  ['👟', 'Krossovka', '👞', 'Tufli'],
  ['👕', 'Futbolka', '👔', "Ko'ylak"],
  ['🥇', 'Oltin', '🥈', 'Kumush'],
  ['⌚', 'Soat', '🕶️', "Ko'zoynak"],
  ['🧢', 'Kepka', '🧣', 'Sharf'],
  ['🎁', "Sovg'a", '💵', 'Pul'],
  // me & us
  ['😴', 'Uxlash', '🚶', 'Sayr'],
  ['🌞', 'Erta turish', '🦉', 'Kech yotish'],
  ['🏠', 'Uyda dam', '🎉', "Ko'chada dam"],
  ['🤫', 'Jimlik', '🎶', 'Shovqin'],
  ['📝', 'Reja', '🎲', 'Tasodif'],
  ['⏪', "O'tmish", '⏩', 'Kelajak'],
  ['💰', 'Boylik', '🌟', 'Shuhrat'],
  ['🗣️', 'Gapirish', '👂', 'Tinglash'],
  ['😄', 'Hazil', '🧐', 'Jiddiylik'],
  ['🎯', 'Tez qaror', '🤔', "Uzoq o'ylash"],
  ['🍳', 'Ovqat pishirish', '🧽', 'Idish yuvish'],
  ['🎄', 'Yangi yil', '🎂', "Tug'ilgan kun"],
  // friends (24 Dec 2026: the mode is for everyone, not only couples)
  ["🥊", "Jangari", "😂", "Komediya"],
  ["⚽", "Messi", "🐐", "Ronaldo"],
  ["⚪", "Real Madrid", "🔵", "Barcelona"],
  ["🎮", "PlayStation", "🖱️", "Kompyuter"],
  ["🔫", "PUBG", "🧱", "Minecraft"],
  ["🚙", "Jip", "🏎️", "Sport mashina"],
  ["🚘", "BMW", "🚖", "Mercedes"],
  ["🍏", "iPhone", "🤖", "Android"],
  ["🧠", "Aql", "💪", "Kuch"],
  ["🥷", "Hujum", "🛡️", "Himoya"],
  ["🧤", "Darvozabon", "⚽", "Hujumchi"],
  ["🎣", "Baliq ovi", "🏕️", "Tog'ga chiqish"],
  ["🏍️", "Tezlik", "🛋️", "Qulaylik"],
  ["🗡️", "Qilich", "🏹", "Kamon"],
  ["🌶️", "Achchiq lavash", "🍕", "Pishloqli pitsa"],
  ["🥇", "1 marta chempion", "👥", "Bir umr do'st"],
  ["💼", "O'z biznesim", "🏢", "Yaxshi ish"],
  ["🧥", "Kurtka", "🧶", "Xudi"],
  ["🎧", "Quloqchin", "🔊", "Kolonka"],
  ["🕵️", "Detektiv", "🚀", "Fantastika"],
  ["🌃", "Tungi shahar", "🔥", "Gulxan"],
  ["🃏", "Karta", "🎯", "Darts"],
  // imagine
  ['🦸', 'Uchish', '👻', "Ko'rinmaslik"],
  ['🔮', "Kelajakni ko'rish", '💭', "Fikr o'qish"],
  ['🚀', 'Kosmos', '🤿', 'Okean tubi'],
  ['⏳', "Vaqtni to'xtatish", '🌀', 'Teleport'],
  ['🐉', 'Ajdarho', '🦄', 'Yakkashox'],
  ['🧙', 'Sehrgar', '🥷', 'Nindzya'],
  ['🏰', 'Qasr', '🛥️', 'Yaxta'],
  ['🤖', 'Robot', '👽', "O'zga sayyoralik"],
];
/** pairs with pictures: both sides or none, so that the two cards always look alike */
const ART: Record<string, [string, string]> = {
  'Choy|Kofe': ['tea', 'coffee'],
  "Dengiz|Tog'": ['wave', 'mountain'],
  'Mushuk|It': ['cat', 'dog'],
  'Futbol|Basketbol': ['football', 'basketball'],
  'Mashina|Mototsikl': ['car', 'moto'],
  'Pitsa|Burger': ['pizza', 'burger'],
  'Yoz|Qish': ['sun', 'snowflake'],
  "Sher|Yo'lbars": ['lion', 'tiger'],
  'Osh|Manti': ['plov', 'manti'],
  'Lavash|Hot-dog': ['lavash', 'hotdog'],
  'Samolyot|Poyezd': ['plane', 'train'],
  'PlayStation|Kompyuter': ['gamepad', 'pc'],
  'Qilich|Kamon': ['sword', 'bow'],
  'Shaxmat|Shashka': ['chess', 'checkers'],
  'Tarvuz|Qovun': ['watermelon', 'melon'],
  'Shokolad|Muzqaymoq': ['chocolate', 'icecream'],
  'Ot|Tuya': ['horse', 'camel'],
  'Panda|Koala': ['panda', 'koala'],
  'Burgut|Boyqush': ['eagle', 'owl'],
  'Delfin|Pingvin': ['dolphin', 'penguin'],
  "Shashlik|Lag'mon": ['shashlik', 'lagman'],
  'Olma|Banan': ['apple', 'banana'],
  'Qulupnay|Gilos': ['strawberry', 'cherry'],
  'Tort|Pechenye': ['cake', 'cookies'],
  'Jip|Sport mashina': ['jeep', 'racecar'],
  'Krossovka|Tufli': ['sneakers2', 'shoes'],
  "Soat|Ko'zoynak": ['watch', 'sunglasses'],
  'Quloqchin|Kolonka': ['headphones', 'speaker'],
  'Gitara|Pianino': ['guitar', 'piano'],
  'Bouling|Bilyard': ['bowling', 'billiard'],
  'Ajdarho|Yakkashox': ['dragon', 'unicorn'],
  'Qasr|Yaxta': ['castle', 'yacht'],
};
export const ART_COUNT = Object.keys(ART).length;
export const CHOICE_PAIRS: ChoicePair[] = RAW.map(([e1, t1, e2, t2]) => {
  const a = ART[`${t1}|${t2}`];
  return [
    { e: e1, t: t1, img: a?.[0] },
    { e: e2, t: t2, img: a?.[1] },
  ];
});

/** time for a pick */
export const CHOICE_MS = 15_000;
/** the pace (owner, 24 Dec 2026: "a bit slower, and show whose turn it is"): look at the move → whose turn → the pair → the result */
export const CHOICE_AFTER_MOVE_MS = 1400;
export const CHOICE_TURN_MS = 2200;
export const CHOICE_RESULT_MS = 3400;
/** no pick in time */
export const NO_PICK = -1;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** both phones compute the same order from the room seed */
export function choiceOrder(seed: number): number[] {
  const r = rng(seed ^ 0x2f6e2b1);
  const a = CHOICE_PAIRS.map((_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  // the first pair and then every second one has pictures, as long as there are some
  const art = a.filter((i) => CHOICE_PAIRS[i][0].img);
  const rest = a.filter((i) => !CHOICE_PAIRS[i][0].img);
  const out: number[] = [];
  while (art.length || rest.length) out.push((out.length % 2 === 0 && art.length) || !rest.length ? art.shift()! : rest.shift()!);
  return out;
}
/** pair number `n` (1, 2, …): nothing repeats until all pairs were shown */
export const choiceAt = (order: number[], n: number): ChoicePair => CHOICE_PAIRS[order[(n - 1) % order.length]];

export type ChoiceResult = 'match' | 'differ' | 'late' | 'free';
/**
 * What happens after both picks, seen from the player whose turn it is:
 *  - match  the same pick → he moves
 *  - differ different picks → the turn passes
 *  - late   he did not pick in time → the turn passes
 *  - free   only the other one did not pick → he moves (otherwise staying silent would block every move of the opponent)
 */
export function choiceResult(moverPick: number, otherPick: number): ChoiceResult {
  if (moverPick < 0) return 'late';
  if (otherPick < 0) return 'free';
  return moverPick === otherPick ? 'match' : 'differ';
}
export const choiceMoves = (r: ChoiceResult) => r === 'match' || r === 'free';
/** a pick that came from the other phone: 0, 1 or "no pick" */
export const cleanPick = (v: unknown): number => (v === 0 || v === 1 ? v : NO_PICK);
