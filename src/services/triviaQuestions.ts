/**
 * "Meni qanchalar bilasan?" — online, 2 phones (owner, 11–12 Dec 2026).
 * Every question is about one player (the "holder"); it has 4 options. The other player picks the answer he thinks is
 * right, the holder sees it and presses To'g'ri / Noto'g'ri. Right → the guesser moves; wrong → he can't move.
 * The holder can swap a question (up to 2 times per turn, before the guess comes) but nobody writes their own.
 */
export interface TriviaQ {
  q: string;
  o: [string, string, string, string];
}

export const TRIVIA_Q: TriviaQ[] = [
  // the owner's 30 questions (12 Dec 2026)
  // food & drinks
  { q: 'Mening eng sevimli taomim qaysi?', o: ['Palov', "Lag'mon", 'Manti', 'Shashlik'] },
  { q: 'Qaysi ichimlikni ko\'proq ichaman?', o: ["Ko'k choy", 'Qora choy', 'Kofe', 'Gazli suv'] },
  { q: 'Qaysi shirinlikni yaxshi ko\'raman?', o: ['Shokolad', 'Muzqaymoq', 'Tort', 'Asal'] },
  { q: 'Qaysi mevani tez-tez yeyman?', o: ['Olma', 'Banan', 'Uzum', 'Tarvuz'] },
  { q: 'Qaysi fast-fudni afzal ko\'raman?', o: ['Lavash', 'Burger', 'Pitsa', 'Hot-dog'] },
  { q: 'Nonushtaga nima yeyishni yaxshi ko\'raman?', o: ['Tuxum', "Sariyog'li non", "Sutli bo'tqa", 'Hech narsa yemayman'] },
  // colours & clothes
  { q: 'Mening eng sevimli rangim qaysi?', o: ["Ko'k", 'Qizil', 'Qora', 'Yashil'] },
  { q: 'Qaysi rangdagi kiyimni ko\'proq kiyaman?', o: ['Oq', 'Qora', 'Kulrang', "Ko'k"] },
  { q: 'Qaysi poyabzalni afzal ko\'raman?', o: ['Krossovka', 'Tufli', 'Sandal', 'Etik'] },
  { q: 'Qaysi aksessuarni tez-tez taqaman?', o: ['Soat', 'Zanjir', "Ko'zoynak", 'Shapka'] },
  { q: 'Qaysi rang meni asabiylashtiradi?', o: ['Sariq', 'Pushti', "To'q qizil", 'Jigarrang'] },
  { q: 'Qaysi rangdagi mashinani xohlayman?', o: ['Oq', 'Qora', 'Qizil', 'Kulrang'] },
  // habits & character
  { q: 'Ertalab birinchi nima qilaman?', o: ['Telefonni tekshiraman', 'Yuzimni yuvaman', 'Choy ichaman', 'Yana uxlayman'] },
  { q: 'Kechqurun qaysi vaqtda uxlayman?', o: ['22:00 gacha', '23:00 gacha', '00:00 gacha', 'Tungi 1-2 gacha'] },
  { q: 'Qaysi havoni yaxshi ko\'raman?', o: ['Quyoshli', "Yomg'irli", 'Qorli', 'Bulutli'] },
  { q: 'Dam olish kunlari nima qilishni afzal ko\'raman?', o: ['Uyda dam olish', 'Sayrga chiqish', "Do'stlar bilan uchrashish", "Kino ko'rish"] },
  { q: 'Telefonda ko\'proq qaysi ilovani ishlataman?', o: ['Instagram', 'Telegram', 'YouTube', 'TikTok'] },
  { q: 'Men qanday odamman?', o: ['Introvert (kamgap)', 'Ekstravert (muloqotchan)', 'Ikkalasi ham', 'Kayfiyatga qarab'] },
  // interests & love
  { q: 'Qaysi musiqani ko\'proq tinglayman?', o: ['Pop', 'Rep', 'Milliy', 'Klassik'] },
  { q: 'Qaysi film janrini afzal ko\'raman?', o: ['Komediya', 'Jangari', 'Drama', "Qo'rqinchli"] },
  { q: 'Sayohatga qayerga borganni yaxshi ko\'raman?', o: ["Tog'ga", 'Dengizga', 'Shaharga', 'Chet elga'] },
  { q: 'Qaysi hayvonni uy hayvoni qilib olishni xohlayman?', o: ['Mushuk', 'It', "To'tiqush", 'Baliq'] },
  { q: 'Sevgi izhorini qanday qabul qilaman?', o: ['Gullar bilan', "Sovg'a bilan", "So'zlar bilan", 'Amallar bilan'] },
  { q: 'Uchrashuvga qanday kiyimda borganni yaxshi ko\'raman?', o: ['Sport', 'Klassik', 'Casual', "Hech qanday farqi yo'q"] },
  // funny & random
  { q: 'Uyquda nima qilaman?', o: ['Xurrak otaman', 'Gapirib yuboraman', "Tez uyg'onaman", 'Hech narsa'] },
  { q: 'Qaysi faslni yaxshi ko\'raman?', o: ['Bahor', 'Yoz', 'Kuz', 'Qish'] },
  { q: 'Menga sovg\'a qilinsa, nimani xohlayman?', o: ['Kitob', 'Kiyim', 'Gadjet', 'Sayohat chiptasi'] },
  { q: 'Qaysi raqamni o\'zimga omadli deb hisoblayman?', o: ['7', '3', '9', '1'] },
  { q: 'Qaysi xushbo\'y hidni yaxshi ko\'raman?', o: ['Gul hidi', 'Vanil', 'Muz', 'Sitrus'] },
  { q: 'Eng katta qo\'rquvim nima?', o: ['Balandlik', "Qorong'ulik", 'Hasharotlar', "Yolg'izlik"] },
];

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
export function triviaOrder(seed: number): number[] {
  const r = rng(seed ^ 0x5bd1e995);
  const a = TRIVIA_Q.map((_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
/** question for turn `qn` (1, 2, …) after `k` swaps (0–2): without swaps no question repeats for 30 turns;
 *  a swapped-in question is taken from further ahead in the order */
export const SWAPS_PER_TURN = 2;
export function triviaAt(order: number[], qn: number, k: number): TriviaQ {
  return TRIVIA_Q[order[(qn - 1 + k * 11) % order.length]];
}
