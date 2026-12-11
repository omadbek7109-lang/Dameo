/**
 * "Meni qanchalar bilasan?" — online, 2 phones (owner, 11 Dec 2026).
 * Every question is about the player whose answer is hidden (the "holder"); it has 4 options.
 * The holder secretly marks his real answer, the other player guesses it.
 * Players can swap a question (up to 2 times per turn) but cannot write their own.
 */
export interface TriviaQ {
  q: string;
  o: [string, string, string, string];
}

export const TRIVIA_Q: TriviaQ[] = [
  // taste
  { q: 'Mening sevimli rangim qaysi?', o: ['Qora', 'Oq', "Ko'k", 'Qizil'] },
  { q: 'Mening sevimli taomim qaysi?', o: ['Osh', 'Manti', "Lag'mon", 'Shashlik'] },
  { q: 'Men qaysi ichimlikni ko\'proq yaxshi ko\'raman?', o: ['Choy', 'Qahva', 'Gazli suv', 'Sharbat'] },
  { q: 'Mening sevimli faslim qaysi?', o: ['Bahor', 'Yoz', 'Kuz', 'Qish'] },
  { q: 'Men qaysi shirinlikni tanlayman?', o: ['Shokolad', 'Muzqaymoq', 'Tort', 'Pechenye'] },
  { q: 'Men qaysi mevani eng yaxshi ko\'raman?', o: ['Olma', 'Uzum', 'Qovun', 'Banan'] },
  { q: 'Men qaysi fast-fudni tanlayman?', o: ['Lavash', 'Burger', 'Pitsa', 'Hot-dog'] },
  { q: 'Men qanday musiqani ko\'proq tinglayman?', o: ["O'zbekcha", 'Ruscha', 'Inglizcha', 'Turkcha'] },
  { q: 'Men qaysi janrdagi kinoni tanlayman?', o: ['Komediya', 'Jangari', 'Qo\'rqinchli', 'Melodrama'] },
  { q: 'Mening sevimli hayvonim qaysi?', o: ['Mushuk', 'It', 'Ot', 'Qush'] },
  { q: 'Men qaysi gulni yaxshi ko\'raman?', o: ['Atirgul', 'Lola', 'Romashka', 'Gullar menga qiziq emas'] },
  { q: 'Osh qaysi yerniki menga yoqadi?', o: ['Toshkent oshi', 'Samarqand oshi', "Farg'ona oshi", 'Uyimizniki'] },
  { q: 'Nonushtaga men nima tanlayman?', o: ['Tuxum', 'Non-choy', 'Bo\'tqa', 'Nonushta qilmayman'] },
  { q: 'Men achchiq ovqatni yaxshi ko\'ramanmi?', o: ['Juda yaxshi ko\'raman', 'Ozgina bo\'lsa', 'Yo\'q', 'Kayfiyatga qarab'] },
  // habits
  { q: 'Men odatda soat nechada uxlayman?', o: ['22:00 gacha', '22–00', '00–02', '02 dan keyin'] },
  { q: 'Ertalab men qanday turaman?', o: ['Birinchi budilnikda', 'Bir necha budilnik bilan', 'Uyg\'otishsa', 'Tushgacha uxlayman'] },
  { q: 'Telefonimda eng ko\'p vaqtni qayerda o\'tkazaman?', o: ['Telegram', 'Instagram', 'YouTube', "O'yinlar"] },
  { q: 'Bo\'sh vaqtimda nima qilaman?', o: ['Uxlayman', "O'yin o'ynayman", "Do'stlar bilan chiqaman", 'Film ko\'raman'] },
  { q: 'Men qanchalik kech qolaman?', o: ['Hech qachon', 'Ba\'zan', 'Ko\'pincha', 'Doim 😅'] },
  { q: 'Men xonamni qanday saqlayman?', o: ['Juda tartibli', 'Odatda tartibli', 'Biroz tartibsiz', 'Ijodiy tartibsizlik 😅'] },
  { q: 'Pulni qanday ishlataman?', o: ['Tejayman', 'Me\'yorida', 'Darrov sarflayman', 'Pul menda turmaydi'] },
  { q: 'Men qaysi transportni afzal ko\'raman?', o: ['Mashina', 'Metro/avtobus', 'Taksi', 'Piyoda'] },
  { q: 'Do\'konda men qanday xarid qilaman?', o: ['Ro\'yxat bilan', 'Ko\'nglim nimani xohlasa', 'Eng arzonini', 'Uzoq tanlayman'] },
  { q: 'Men xabarlarga qanchalik tez javob beraman?', o: ['Darrov', 'Bir soat ichida', 'Kechqurun', 'Unutib qo\'yaman'] },
  { q: 'Men ko\'proq qanday yozaman?', o: ['Matn', 'Ovozli xabar', 'Stiker', 'Emoji'] },
  { q: 'Dam olish kunini qanday o\'tkazaman?', o: ['Uyda', 'Tabiatda', 'Shaharda sayr', "Ishlayman/o'qiyman"] },
  // character
  { q: 'Meni eng ko\'p nima jahlimni chiqaradi?', o: ['Kechikish', 'Yolg\'on', 'Shovqin', 'Ochlik 😅'] },
  { q: 'Xafa bo\'lsam, nima qilaman?', o: ['Jim bo\'lib qolaman', 'Gapirib beraman', 'Uxlayman', 'Ovqat yeyman'] },
  { q: 'Men ko\'proq qanday odamman?', o: ['Kamgap', 'Gapdon', 'Kulgichi', 'Jiddiy'] },
  { q: 'Kompaniyada men qanday bo\'laman?', o: ['Hammani kuldiraman', 'Tinglayman', 'Tashkilotchi', 'Telefonga qarayman'] },
  { q: 'Men nimadan ko\'proq qo\'rqaman?', o: ['Balandlik', 'Qorong\'ilik', 'Hasharotlar', 'Hech narsadan'] },
  { q: 'Qaror qabul qilishda men qandayman?', o: ['Tez qaror qilaman', 'Uzoq o\'ylayman', 'Boshqalardan so\'rayman', 'Tanga tashlayman 😅'] },
  { q: 'Bahslashsam, odatda nima bo\'ladi?', o: ['Men yutaman', 'Kelishamiz', 'Indamay qo\'yaman', 'Bahslashmayman'] },
  { q: 'Meni nima eng tez xursand qiladi?', o: ['Mazali ovqat', "Sovg'a", 'Iliq so\'z', 'Yaxshi uyqu'] },
  { q: 'Men sir saqlay olamanmi?', o: ['Albatta', 'Ko\'pincha', 'Qiyin', 'Yo\'q 😅'] },
  { q: 'Men qanday sovg\'ani yaxshi ko\'raman?', o: ['Pul', 'Kiyim', 'Texnika', "Qo'lda yasalgan"] },
  // dreams & life
  { q: 'Men qayerga sayohat qilishni orzu qilaman?', o: ['Turkiya', 'Dubay', 'Yevropa', 'Yaponiya/Koreya'] },
  { q: 'Agar lotereya yutsam, birinchi nima qilaman?', o: ['Uy olaman', 'Mashina olaman', 'Sayohat qilaman', 'Oilamga beraman'] },
  { q: 'Qaysi superkuchni tanlagan bo\'lardim?', o: ['Uchish', "Ko'rinmaslik", 'Fikr o\'qish', 'Vaqtni to\'xtatish'] },
  { q: 'Men qayerda yashashni xohlayman?', o: ['Katta shaharda', 'Qishloqda', 'Dengiz bo\'yida', 'Chet elda'] },
  { q: 'Men qaysi kasbni orzu qilardim?', o: ['Dasturchi', 'Shifokor', 'Tadbirkor', 'Sportchi'] },
  { q: 'Bolaligimda men qanday bola edim?', o: ['Sho\'x', 'Tinch', 'A\'lochi', 'Ko\'chadan kelmasdim'] },
  { q: 'Maktabda men qaysi fanni yaxshi ko\'rardim?', o: ['Matematika', 'Ona tili', 'Jismoniy tarbiya', 'Tanaffusni 😅'] },
  { q: 'Mening eng katta orzum nima haqida?', o: ['Oila', 'Pul/biznes', 'Sayohat', 'Shon-shuhrat'] },
  // fun
  { q: 'Zombi hujum qilsa, men nima qilaman?', o: ['Jang qilaman', 'Qochaman', 'Yashirinaman', 'Birinchi bo\'lib yiqilaman 😅'] },
  { q: 'Qaysi multfilm qahramoniga o\'xshayman?', o: ['Masha', 'Tom', 'Jerry', 'Shrek'] },
  { q: 'Men qanday hayvonga o\'xshayman?', o: ['Sher', 'Mushuk', 'Panda', 'Tulki'] },
  { q: 'Do\'stlarim meni qanday chaqirishadi?', o: ['Ismim bilan', 'Laqabim bilan', 'Familiyam bilan', 'Har xil'] },
  { q: 'Tushimda ko\'pincha nima ko\'raman?', o: ['Uchaman', 'Qochaman', 'Imtihon', 'Eslay olmayman'] },
  { q: 'Men kulgimni ushlay olamanmi?', o: ['Ha, osongina', 'Qiyin', 'Yo\'q, darrov kulaman', 'Men kulmayman 😐'] },
  { q: 'Men qanday raqsga tushaman?', o: ['Zo\'r', 'Yomon emas', 'Faqat to\'yda', 'Raqs tushmayman'] },
  { q: 'Men qaysi o\'yinni tanlayman?', o: ['Shashka', 'Futbol', 'Telefon o\'yinlari', 'Karta'] },
  // sport & things
  { q: 'Men qaysi sportni yaxshi ko\'raman?', o: ['Futbol', 'Kurash/boks', 'Basketbol', 'Sport menga qiziq emas'] },
  { q: 'Men qaysi futbol jamoasi tarafdoriman?', o: ['Real Madrid', 'Barcelona', 'Paxtakor', 'Hech qaysi'] },
  { q: 'Mening telefonim qaysi?', o: ['iPhone', 'Samsung', 'Xiaomi/Redmi', 'Boshqa'] },
  { q: 'Men qanday kiyimni yaxshi ko\'raman?', o: ['Sport', 'Klassik', 'Milliy', 'Nima bo\'lsa'] },
  { q: 'Men qaysi vaqtni yaxshi ko\'raman?', o: ['Erta tong', 'Kunduz', 'Kechqurun', 'Yarim tun'] },
  { q: 'Men qaysi ob-havoni yaxshi ko\'raman?', o: ['Quyoshli', "Yomg'irli", 'Qorli', 'Salqin'] },
  { q: 'Men qaysi tilni o\'rganmoqchiman?', o: ['Ingliz', 'Turk', 'Koreys', 'Arab'] },
  { q: 'Mening sevimli bayramim qaysi?', o: ['Yangi yil', "Navro'z", 'Tug\'ilgan kunim', 'Hayit'] },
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
/** question for turn `qn` (1, 2, …) after `k` swaps (0–2): no repeats for the first ~20 turns */
export const SWAPS_PER_TURN = 2;
export function triviaAt(order: number[], qn: number, k: number): TriviaQ {
  return TRIVIA_Q[order[((qn - 1) * (SWAPS_PER_TURN + 1) + k) % order.length]];
}
