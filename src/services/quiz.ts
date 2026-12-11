/**
 * DAMEO Event — "Savolli shashka" questions.
 * Very simple questions anyone answers in a few seconds (owner, 11 Dec 2026: "savollar oddiy"):
 * mostly hand-written everyday ones (colours, animals, food, days…), plus small sums, counting by 1/2/5/10 and days.
 * No trick questions.
 * Every question has exactly 3 options and one right answer.
 * In the main app the server will pick the question and check the answer (the client never gets the answer key).
 */

export interface QuizQuestion {
  id: string;
  q: string;
  options: string[];
  answer: number;
  cat: 'math' | 'seq' | 'time' | 'logic' | 'know';
}

type Rnd = () => number;

/** small seeded PRNG so a game (and the tests) can be replayed */
export function rng(seed: number): Rnd {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const int = (r: Rnd, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const pick = <T,>(r: Rnd, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

function shuffle<T>(r: Rnd, xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** right answer + 2 distinct wrong ones, shuffled */
function make(r: Rnd, id: string, cat: QuizQuestion['cat'], q: string, right: string, wrong: string[]): QuizQuestion {
  const ws = [...new Set(wrong.filter((w) => w !== right))].slice(0, 2);
  const options = shuffle(r, [right, ...ws]);
  return { id, q, options, answer: options.indexOf(right), cat };
}

/** two wrong numbers near the right one */
function nearNums(r: Rnd, right: number, spread: number): string[] {
  const out = new Set<number>();
  let guard = 0;
  while (out.size < 2 && guard++ < 50) {
    const d = int(r, 1, spread) * (r() < 0.5 ? -1 : 1);
    const v = right + d;
    if (v !== right && v >= 0) out.add(v);
  }
  if (out.size < 2) out.add(right + spread + 1);
  return [...out].map(String);
}

/* ------------------------------------------------------------ generated */
function genMath(r: Rnd): QuizQuestion {
  const kind = int(r, 0, 3);
  if (kind === 0) {
    const a = int(r, 3, 25);
    const b = int(r, 2, 15);
    return make(r, `m+${a}-${b}`, 'math', `${a} + ${b} = ?`, String(a + b), nearNums(r, a + b, 10));
  }
  if (kind === 1) {
    const a = int(r, 10, 40);
    const b = int(r, 2, 9);
    return make(r, `m-${a}-${b}`, 'math', `${a} − ${b} = ?`, String(a - b), nearNums(r, a - b, 10));
  }
  if (kind === 2) {
    const a = int(r, 2, 5);
    const b = int(r, 2, 10);
    return make(r, `mx${a}-${b}`, 'math', `${a} × ${b} = ?`, String(a * b), nearNums(r, a * b, a + 3));
  }
  const b = int(r, 2, 5);
  const c = int(r, 2, 6);
  return make(r, `md${b}-${c}`, 'math', `${b * c} : ${b} = ?`, String(c), nearNums(r, c, 3));
}

function genSeq(r: Rnd): QuizQuestion {
  const s0 = int(r, 1, 10);
  const d = pick(r, [1, 2, 5, 10] as const);
  const xs = [0, 1, 2, 3, 4].map((i) => s0 + i * d);
  const right = xs[4];
  return make(r, `s${xs.join(',')}`, 'seq', `Keyingi son qaysi?  ${xs.slice(0, 4).join(', ')}, …`, String(right), nearNums(r, right, 4));
}

const DAYS = ['dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba', 'yakshanba'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function genTime(r: Rnd): QuizQuestion {
  const d = int(r, 0, 6);
  const k = int(r, 1, 2);
  const right = DAYS[(d + k) % 7];
  const wrong = [DAYS[(d + k + 1) % 7], DAYS[(d + k + 6) % 7]];
  const when = k === 1 ? 'Ertaga' : 'Indinga';
  return make(r, `d${d}-${k}`, 'time', `Bugun ${DAYS[d]}. ${when} qaysi kun?`, cap(right), wrong.map(cap));
}

/* ------------------------------------------------------------ hand-written (easy, unambiguous) */
// [question, right, wrong1, wrong2]
const FIXED: Array<[string, string, string, string, QuizQuestion['cat']]> = [
  // everyday — answerable in a few seconds by anyone
  ['Haftada necha kun bor?', '7', '5', '6', 'know'],
  ['Bir yilda necha oy bor?', '12', '10', '11', 'know'],
  ['1 soatda necha daqiqa bor?', '60', '100', '30', 'know'],
  ['1 sutkada necha soat bor?', '24', '12', '20', 'know'],
  ['Yil fasllari nechta?', '4', '3', '12', 'know'],
  ['Qishdan keyin qaysi fasl keladi?', 'Bahor', 'Kuz', 'Yoz', 'know'],
  ['Eng sovuq fasl qaysi?', 'Qish', 'Yoz', 'Bahor', 'know'],
  ['Eng issiq fasl qaysi?', 'Yoz', 'Qish', 'Kuz', 'know'],
  ['Barglar qaysi faslda sarg\'ayib to\'kiladi?', 'Kuzda', 'Bahorda', 'Yozda', 'know'],
  ['Yilning birinchi oyi qaysi?', 'Yanvar', 'Mart', 'Dekabr', 'know'],
  ['Yilning oxirgi oyi qaysi?', 'Dekabr', 'Noyabr', 'Yanvar', 'know'],
  ['Haftaning birinchi kuni qaysi?', 'Dushanba', 'Yakshanba', 'Juma', 'know'],
  ['Haftaning oxirgi kuni qaysi?', 'Yakshanba', 'Shanba', 'Dushanba', 'know'],
  ['Qaysi oy eng qisqa?', 'Fevral', 'Aprel', 'Noyabr', 'know'],
  ['Yangi yil qaysi kuni nishonlanadi?', '1-yanvar', '21-mart', '1-sentabr', 'know'],
  ['Navro\'z qaysi kuni nishonlanadi?', '21-mart', '1-yanvar', '9-may', 'know'],
  ['O\'zbekiston Mustaqillik kuni qachon?', '1-sentabr', '8-dekabr', '21-mart', 'know'],
  ['O\'zbekiston poytaxti qaysi shahar?', 'Toshkent', 'Samarqand', 'Buxoro', 'know'],
  ['Registon maydoni qaysi shaharda?', 'Samarqandda', 'Xivada', 'Namanganda', 'know'],
  ['"Xamsa" asarining muallifi kim?', 'Alisher Navoiy', 'Bobur', 'Amir Temur', 'know'],
  // colours & nature
  ['Qor qanday rangda?', 'Oq', 'Qora', 'Yashil', 'know'],
  ['Ochiq havoda osmon qanday rangda?', 'Ko\'k', 'Qizil', 'Jigarrang', 'know'],
  ['Pishgan banan qanday rangda?', 'Sariq', 'Ko\'k', 'Binafsha', 'know'],
  ['Pishgan pomidor qanday rangda?', 'Qizil', 'Ko\'k', 'Oq', 'know'],
  ['Paxta qanday rangda?', 'Oq', 'Qizil', 'Ko\'k', 'know'],
  ['Svetoforning qaysi rangi "to\'xta" degani?', 'Qizil', 'Yashil', 'Sariq', 'know'],
  ['Kamalakda nechta rang bor?', '7', '5', '9', 'know'],
  ['Suv necha gradusda muzlaydi (°C)?', '0', '10', '50', 'know'],
  ['Suv necha gradusda qaynaydi (°C)?', '100', '50', '200', 'know'],
  ['Muz qanday bo\'ladi?', 'Sovuq', 'Issiq', 'Iliq', 'know'],
  ['Quyosh qaysi tomondan chiqadi?', 'Sharqdan', 'G\'arbdan', 'Shimoldan', 'know'],
  ['Yerning yo\'ldoshi nima?', 'Oy', 'Mars', 'Quyosh', 'know'],
  ['Kechasi osmonda nima ko\'rinadi?', 'Oy va yulduzlar', 'Quyosh', 'Kamalak', 'know'],
  // animals
  ['Qaysi hayvon "miyov" deydi?', 'Mushuk', 'It', 'Sigir', 'know'],
  ['Qaysi hayvon sut beradi?', 'Sigir', 'Tovuq', 'Baliq', 'know'],
  ['Qaysi hayvon tuxum qo\'yadi?', 'Tovuq', 'Sigir', 'Ot', 'know'],
  ['Baliq qayerda yashaydi?', 'Suvda', 'Daraxtda', 'Qumda', 'know'],
  ['Qaysi qush ucha olmaydi?', 'Pingvin', 'Burgut', 'Chumchuq', 'know'],
  ['Qaysi hayvon "cho\'l kemasi" deb ataladi?', 'Tuya', 'Ot', 'Eshak', 'know'],
  ['Qaysi hayvon eng tez yuguradi?', 'Gepard', 'Toshbaqa', 'Fil', 'know'],
  ['Asalarilar nima tayyorlaydi?', 'Asal', 'Sut', 'Ipak', 'know'],
  ['Ipakni qaysi jonzot beradi?', 'Ipak qurti', 'Asalari', 'Chumoli', 'know'],
  ['O\'rgimchakning nechta oyog\'i bor?', '8', '6', '4', 'know'],
  ['Tovuqning nechta oyog\'i bor?', '2', '4', '3', 'know'],
  ['Itning nechta oyog\'i bor?', '4', '2', '6', 'know'],
  ['Qaysi biri kattaroq?', 'Fil', 'Sichqon', 'Mushuk', 'know'],
  // food
  ['Qaysi biri meva?', 'Olma', 'Kartoshka', 'Piyoz', 'know'],
  ['Qaysi biri sabzavot?', 'Sabzi', 'Olma', 'Uzum', 'know'],
  ['Quritilgan uzum nima deyiladi?', 'Mayiz', 'Turshak', 'Qoqi', 'know'],
  ['Qatiq nimadan tayyorlanadi?', 'Sutdan', 'Undan', 'Mevadan', 'know'],
  ['Non nimadan yopiladi?', 'Undan', 'Shakardan', 'Guruchdan', 'know'],
  ['Osh (palov) asosan nimadan tayyorlanadi?', 'Guruchdan', 'Makarondan', 'Kartoshkadan', 'know'],
  ['Choy odatda nimada ichiladi?', 'Piyolada', 'Tovada', 'Chelakda', 'know'],
  // body & people
  ['Bir qo\'lda nechta barmoq bor?', '5', '4', '6', 'know'],
  ['Biz qaysi a\'zo bilan ko\'ramiz?', 'Ko\'z', 'Quloq', 'Burun', 'know'],
  ['Biz qaysi a\'zo bilan eshitamiz?', 'Quloq', 'Ko\'z', 'Til', 'know'],
  ['Kasal bo\'lsak, kimga boramiz?', 'Shifokorga', 'Haydovchiga', 'Oshpazga', 'know'],
  ['Samolyotni kim boshqaradi?', 'Uchuvchi', 'Shifokor', 'Sotuvchi', 'know'],
  ['Kitobni qayerdan olib o\'qish mumkin?', 'Kutubxonadan', 'Dorixonadan', 'Novvoyxonadan', 'know'],
  ['Dori qayerda sotiladi?', 'Dorixonada', 'Kutubxonada', 'Stadionda', 'know'],
  // transport & sport
  ['Qaysi transport osmonda uchadi?', 'Samolyot', 'Poyezd', 'Avtobus', 'know'],
  ['Qaysi transport relsda yuradi?', 'Poyezd', 'Taksi', 'Velosiped', 'know'],
  ['Qaysi biri tezroq?', 'Samolyot', 'Velosiped', 'Ot arava', 'know'],
  ['Futbolda to\'pni qo\'l bilan kim ushlashi mumkin?', 'Darvozabon', 'Hujumchi', 'Murabbiy', 'know'],
  ['Futbol jamoasida maydonda nechta o\'yinchi bo\'ladi?', '11', '9', '7', 'know'],
  ['Olimpiya halqalari nechta?', '5', '4', '6', 'know'],
  // checkers & shapes
  ['Shashka taxtasida nechta katak bor?', '64', '48', '100', 'know'],
  ['Shashkada har bir o\'yinchida boshida nechta dona bo\'ladi?', '12', '10', '16', 'know'],
  ['Shashkada dona oxirgi qatorga yetsa nima bo\'ladi?', 'Damka bo\'ladi', 'O\'yindan chiqadi', 'Orqaga qaytadi', 'know'],
  ['Uchburchakning nechta burchagi bor?', '3', '4', '5', 'know'],
  ['Kvadratning nechta tomoni bor?', '4', '3', '6', 'know'],
  ['1 metrda necha santimetr bor?', '100', '10', '1000', 'know'],
  ['1 kilogrammda necha gramm bor?', '1000', '100', '500', 'know'],
  // simple logic
  ['Agar bugun juma bo\'lsa, kecha qaysi kun edi?', 'Payshanba', 'Shanba', 'Chorshanba', 'logic'],
  ['Agar ertaga yakshanba bo\'lsa, bugun qaysi kun?', 'Shanba', 'Dushanba', 'Juma', 'logic'],
  ['10 dan keyin qaysi son keladi?', '11', '9', '12', 'logic'],
  ['Qaysi son eng katta: 7, 3 yoki 5?', '7', '3', '5', 'logic'],
  ['Qaysi son eng kichik: 8, 2 yoki 6?', '2', '8', '6', 'logic'],
  ['Qaysi biri suyuqlik?', 'Suv', 'Tosh', 'Yog\'och', 'logic'],
];

const fixedQ = (r: Rnd, i: number): QuizQuestion => {
  const [q, right, w1, w2, cat] = FIXED[i];
  return make(r, `f${i}`, cat, q, right, [w1, w2]);
};

export const FIXED_COUNT = FIXED.length;

/**
 * A run of questions for one game: no question repeats inside a game,
 * mostly hand-written ones (about 2 in 3), the rest small generated sums, counting and days.
 */
export function questionDeck(seed: number) {
  const r = rng(seed);
  const order = shuffle(r, FIXED.map((_, i) => i));
  let fi = 0;
  const used = new Set<string>();
  return (): QuizQuestion => {
    for (let guard = 0; guard < 30; guard++) {
      let q: QuizQuestion;
      const roll = r();
      if (roll < 0.65 && fi < order.length) q = fixedQ(r, order[fi++]);
      else if (roll < 0.85) q = genMath(r);
      else if (roll < 0.93) q = genSeq(r);
      else q = genTime(r);
      if (!used.has(q.id)) {
        used.add(q.id);
        return q;
      }
    }
    return genMath(r);
  };
}

/* ------------------------------------------------------------ the bot's answer */
export interface BotAnswer {
  /** after how many ms the bot answers */
  ms: number;
  /** index of the option it picks */
  pick: number;
}

/** easy bots answer slower and miss more; never instantly */
export function botAnswer(q: QuizQuestion, level: 'easy' | 'medium' | 'hard', r: Rnd = Math.random): BotAnswer {
  const acc = level === 'easy' ? 0.55 : level === 'medium' ? 0.7 : 0.85;
  const [lo, hi] = level === 'easy' ? [3200, 7500] : level === 'medium' ? [2400, 6200] : [1700, 4800];
  const hardQ = q.cat === 'logic' ? 900 : q.cat === 'seq' ? 600 : 0;
  const ms = Math.round(lo + r() * (hi - lo) + hardQ);
  const right = r() < acc;
  const wrongs = [0, 1, 2].filter((i) => i !== q.answer);
  return { ms, pick: right ? q.answer : wrongs[Math.floor(r() * wrongs.length)] };
}
