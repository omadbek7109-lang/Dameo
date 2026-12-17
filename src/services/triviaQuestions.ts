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
  // 17 Dec 2026: 30 were too few — new ones go below (never above: phones with the old list know only the first 30)
  // food & drinks
  { q: 'Qaysi sho\'rvani yaxshi ko\'raman?', o: ['Mastava', 'Moshxo\'rda', 'Qaynatma sho\'rva', 'Tovuq sho\'rva'] },
  { q: 'Qaysi taomni umuman yoqtirmayman?', o: ['Baliq', 'Jigar', 'Qovoqli taomlar', 'Hammasini yeyman'] },
  { q: 'Choyni qanday ichaman?', o: ['Shakarsiz', 'Shakar bilan', 'Limon bilan', 'Asal bilan'] },
  { q: 'Achchiq ovqatga munosabatim qanday?', o: ['Juda yaxshi ko\'raman', 'Ozroq bo\'lsa mayli', 'Umuman yemayman', 'Kayfiyatga qarab'] },
  { q: 'Qaysi salatni yaxshi ko\'raman?', o: ['Achchiq-chuchuk', 'Olivye', 'Sezar', 'Salat yemayman'] },
  { q: 'Muzqaymoqning qaysi ta\'mi yoqadi?', o: ['Shokoladli', 'Vanilli', 'Mevali', 'Pistali'] },
  { q: 'Qaysi somsani tanlayman?', o: ['Go\'shtli', 'Kartoshkali', 'Qovoqli', 'Ko\'k somsa'] },
  { q: 'Kechasi qornim ochsa, nima qilaman?', o: ['Muzlatkichni ochaman', 'Choy ichib qo\'yaman', 'Chidab uxlayman', 'Buyurtma beraman'] },
  { q: 'Qaysi sharbatni tanlayman?', o: ['Olma', 'Apelsin', 'Anor', 'Shaftoli'] },
  { q: 'Ovqat pishirishni bilamanmi?', o: ['Zo\'r pishiraman', 'O\'rtacha', 'Faqat tuxum qovuraman', 'Umuman bilmayman'] },
  { q: 'Kinoga borsam, nima olaman?', o: ['Popkorn', 'Chips', 'Faqat ichimlik', 'Hech narsa'] },
  { q: 'Qaysi nonni yaxshi ko\'raman?', o: ['Tandir non', 'Patir', 'Qora non', 'Lavash non'] },
  { q: 'Qaysi yong\'oqni ko\'proq yeyman?', o: ['Bodom', 'Pista', 'Yeryong\'oq', 'Yong\'oq'] },
  { q: 'Kafeda kim tez buyurtma beradi?', o: ['Men, darrov tanlayman', 'Men uzoq o\'ylayman', 'Boshqalar tanlagani', 'Doim bitta taomni olaman'] },
  // everyday habits
  { q: 'Ertalab necha marta budilnik qo\'yaman?', o: ['1 ta yetadi', '2-3 ta', '5 tadan ko\'p', 'Budilniksiz turaman'] },
  { q: 'Uchrashuvga qanday kelaman?', o: ['Vaqtidan oldin', 'Aynan vaqtida', '5-10 daqiqa kechikib', 'Doim kechikaman'] },
  { q: 'Xonam odatda qanday bo\'ladi?', o: ['Doim toza', 'Biroz tartibsiz', 'Ancha tartibsiz', 'Mehmon kelsa yig\'ishtiraman'] },
  { q: 'Telefonim zaryadi odatda qancha bo\'ladi?', o: ['80% dan yuqori', '50% atrofida', '20% dan kam', 'Doim o\'chay deb turadi'] },
  { q: 'Xabarlarga qanday javob beraman?', o: ['Darrov yozaman', 'Bir-ikki soatda', 'Ertasi kuni', 'O\'qib, unutib qo\'yaman'] },
  { q: 'Ko\'proq nimani yuboraman?', o: ['Oddiy matn', 'Ovozli xabar', 'Stiker', 'Video xabar'] },
  { q: 'Pulni qanday ishlataman?', o: ['Yig\'ib boraman', 'Keraklisiga sarflayman', 'Tez tugab qoladi', 'Hisoblab yuraman'] },
  { q: 'Dam olish kuni soat nechada uyg\'onaman?', o: ['7:00 gacha', '8:00-9:00', '10:00-11:00', '12:00 dan keyin'] },
  { q: 'Qaysi yo\'l bilan yurishni yoqtiraman?', o: ['Piyoda', 'Mashinada', 'Velosipedda', 'Metro yoki avtobusda'] },
  { q: 'Bo\'sh vaqtimni ko\'proq kim bilan o\'tkazaman?', o: ['Oila', 'Do\'stlar', 'O\'zim yolg\'iz', 'Telefon bilan'] },
  { q: 'Uyda qaysi ishni yoqtirmayman?', o: ['Idish yuvish', 'Pol artish', 'Kiyim dazmollash', 'Chiqindi chiqarish'] },
  { q: 'Dushda nima qilaman?', o: ['Qo\'shiq aytaman', 'Xayol suraman', 'Tez yuvinib chiqaman', 'Musiqa tinglayman'] },
  { q: 'Kun davomida qachon eng faolman?', o: ['Ertalab', 'Tushda', 'Kechqurun', 'Tunda'] },
  { q: 'Necha soat uxlasam, dam olaman?', o: ['5-6 soat', '7 soat', '8 soat', '10 soat ham kam'] },
  { q: 'Uyga kelib birinchi nima qilaman?', o: ['Ovqat yeyman', 'Yotib olaman', 'Kiyim almashtiraman', 'Telefonga qarayman'] },
  { q: 'Rejalarimni qayerga yozaman?', o: ['Daftarga', 'Telefonga', 'Yodimda saqlayman', 'Reja tuzmayman'] },
  // character
  { q: 'Jahlim chiqsa, nima qilaman?', o: ['Jim bo\'lib qolaman', 'Darrov aytaman', 'Chiqib ketaman', 'Tez sovuyman'] },
  { q: 'Xafa bo\'lsam, menga nima yordam beradi?', o: ['Suhbat', 'Musiqa', 'Shirinlik', 'Yolg\'iz qolish'] },
  { q: 'Janjaldan keyin birinchi kim yarashadi?', o: ['Doim men', 'Doim u', 'Kim aybdor bo\'lsa', 'Ikkalamiz ham kutamiz'] },
  { q: 'Sir saqlay olamanmi?', o: ['Albatta, hech kimga aytmayman', 'Faqat bitta odamga aytaman', 'Qiynalib saqlayman', 'Saqlay olmayman'] },
  { q: 'Qaror qabul qilishim qanday?', o: ['Tez', 'Uzoq o\'ylab', 'Maslahat so\'rab', 'Oxirgi daqiqada'] },
  { q: 'Mening eng kuchli tomonim qaysi?', o: ['Sabr', 'Hazil', 'Mehnatsevarlik', 'Mehribonlik'] },
  { q: 'Mening eng zaif tomonim qaysi?', o: ['Dangasalik', 'Qaysarlik', 'Tez ishonish', 'Tez xafa bo\'lish'] },
  { q: 'Yangi odamlar bilan qanday tanishaman?', o: ['Oson gaplashib ketaman', 'Avval kuzataman', 'Uyalaman', 'Ular birinchi gapirsin'] },
  { q: 'Yig\'lashim oson bo\'ladimi?', o: ['Ha, kinoda ham', 'Faqat jiddiy ishda', 'Juda kam', 'Hech kim ko\'rmagan'] },
  { q: 'Maqtov eshitsam, nima qilaman?', o: ['Uyalib ketaman', 'Rahmat deyman', 'Hazilga buraman', 'Ishonmayman'] },
  { q: 'Tanqidni qanday qabul qilaman?', o: ['Xotirjam eshitaman', 'Xafa bo\'laman', 'Bahslashaman', 'E\'tibor bermayman'] },
  { q: 'Men ko\'proq qaysi birimanman?', o: ['Gapiruvchi', 'Tinglovchi', 'Hazilkash', 'Maslahatgo\'y'] },
  { q: 'Yo\'qotib qo\'yadigan narsam ko\'pincha nima?', o: ['Kalit', 'Quloqchin', 'Pul', 'Hech narsa yo\'qotmayman'] },
  { q: 'Yolg\'on gapirsam, qanday bilinadi?', o: ['Kulib yuboraman', 'Ko\'zimni olib qochaman', 'Qizarib ketaman', 'Bilinmaydi'] },
  { q: 'Navbatda turganda qandayman?', o: ['Sabrli', 'Asabiylashaman', 'Telefonga qarayman', 'Odamlar bilan gaplashaman'] },
  { q: 'Yordam kerak bo\'lsa, nima qilaman?', o: ['Darrov so\'rayman', 'O\'zim urinib ko\'raman', 'Internetdan qidiraman', 'Uyalib aytmayman'] },
  // entertainment
  { q: 'Qaysi sport turini yaxshi ko\'raman?', o: ['Futbol', 'Kurash yoki boks', 'Voleybol', 'Sport yoqmaydi'] },
  { q: 'Kinoni qayerda ko\'rishni yoqtiraman?', o: ['Kinoteatrda', 'Uyda televizorda', 'Telefonda', 'Noutbukda'] },
  { q: 'Serial ko\'rsam, qanday ko\'raman?', o: ['Bir kechada hammasini', 'Kuniga 1-2 qism', 'Yarmida tashlayman', 'Serial ko\'rmayman'] },
  { q: 'Qaysi o\'yinni ko\'proq o\'ynayman?', o: ['Shashka', 'Shaxmat', 'Telefon o\'yinlari', 'Futbol'] },
  { q: 'To\'yda nima qilaman?', o: ['Darrov raqsga tushaman', 'Chaqirishsa tushaman', 'Ovqatni kutaman', 'Tezroq ketgim keladi'] },
  { q: 'Raqsga tushishim qanday?', o: ['Zo\'r', 'O\'rtacha', 'Faqat uyda', 'Umuman tushmayman'] },
  { q: 'Qo\'shiqni qayerda aytaman?', o: ['Hamma joyda', 'Dushda', 'Mashinada', 'Aytmayman'] },
  { q: 'Qaysi turdagi videolarni ko\'p ko\'raman?', o: ['Kulgili', 'Sport', 'Ovqat tayyorlash', 'Foydali bilimlar'] },
  { q: 'Qaysi kitobni o\'qigan bo\'lardim?', o: ['Badiiy roman', 'Detektiv', 'Rivojlanish haqida', 'Kitob o\'qimayman'] },
  { q: 'Qaysi musiqa asbobini chalishni xohlayman?', o: ['Gitara', 'Pianino', 'Dutor', 'Doira'] },
  { q: 'Bolalikda qaysi o\'yinni ko\'p o\'ynaganman?', o: ['Bekinmachoq', 'Futbol', 'Varrak uchirish', 'Qo\'g\'irchoq yoki mashina'] },
  { q: 'Multfilm ko\'ramanmi?', o: ['Ha, hozir ham', 'Ba\'zan', 'Faqat ukalarim bilan', 'Yo\'q'] },
  { q: 'O\'yinda yutqazsam, nima qilaman?', o: ['Yana o\'ynayman', 'Jahlim chiqadi', 'Kulib qo\'yaman', 'Raqibni ayblayman'] },
  { q: 'Shashkada qanday o\'ynayman?', o: ['Hujumkor', 'Himoyada', 'Tavakkal qilib', 'Uzoq o\'ylab'] },
  // travel & dreams
  { q: 'Qaysi shaharga borishni orzu qilaman?', o: ['Istanbul', 'Parij', 'Dubay', 'Tokio'] },
  { q: 'O\'zbekistonda qaysi shaharni yoqtiraman?', o: ['Samarqand', 'Buxoro', 'Xiva', 'Toshkent'] },
  { q: 'Sayohatga nimada borishni xohlayman?', o: ['Samolyotda', 'Poyezdda', 'Mashinada', 'Kemada'] },
  { q: 'Sayohatga qanday tayyorlanaman?', o: ['Bir hafta oldin', 'Bir kun oldin', 'Chiqishdan oldin', 'Boshqalar yig\'ib beradi'] },
  { q: 'Sayohatda nimani ko\'p qilaman?', o: ['Rasmga olaman', 'Ovqat tatib ko\'raman', 'Xarid qilaman', 'Dam olaman'] },
  { q: 'Yutuqqa 1 million dollar tushsa, birinchi nima qilaman?', o: ['Uy olaman', 'Biznes ochaman', 'Sayohatga chiqaman', 'Ota-onamga beraman'] },
  { q: 'Qayerda yashashni xohlayman?', o: ['Katta shaharda', 'Tinch qishloqda', 'Dengiz bo\'yida', 'Tog\' etagida'] },
  { q: 'Qaysi super kuchni tanlayman?', o: ['Uchish', 'Ko\'rinmas bo\'lish', 'Vaqtni to\'xtatish', 'Fikrlarni o\'qish'] },
  { q: 'Vaqt mashinasi bo\'lsa, qayerga boraman?', o: ['Bolaligimga', 'Kelajakka', 'Amir Temur davriga', 'Hech qayerga'] },
  { q: 'Qaysi ish menga ko\'proq mos?', o: ['O\'z biznesim', 'Ijodiy ish', 'Kompyuterda ishlash', 'Odamlar bilan ishlash'] },
  { q: 'Bolaligimda kim bo\'lishni xohlaganman?', o: ['Shifokor', 'O\'qituvchi', 'Uchuvchi', 'Futbolchi yoki artist'] },
  { q: 'Qaysi uyni tanlayman?', o: ['Hovlili uy', 'Baland qavatdagi kvartira', 'Kichkina shinam uy', 'Katta villa'] },
  { q: 'Kelajakda nimani o\'rganmoqchiman?', o: ['Chet tili', 'Mashina haydash', 'Dasturlash', 'Ovqat pishirish'] },
  { q: 'Qaysi tilni bilishni xohlayman?', o: ['Ingliz', 'Koreys', 'Arab', 'Turk'] },
  { q: 'Orolda qolsam, nimani olaman?', o: ['Pichoq', 'Telefon', 'Gugurt', 'Kitob'] },
  // relationships & friends
  { q: 'Menga qaysi sovg\'a ko\'proq yoqadi?', o: ['Qo\'lda yasalgan', 'Foydali narsa', 'Kutilmagan syurpriz', 'Pul'] },
  { q: 'Tug\'ilgan kunimni qanday o\'tkazaman?', o: ['Oila davrasida', 'Do\'stlar bilan', 'Sayohatda', 'Oddiy kundek'] },
  { q: 'Insonda birinchi nimaga e\'tibor beraman?', o: ['Ko\'ziga', 'Kulgisiga', 'Gapirishiga', 'Kiyinishiga'] },
  { q: 'Menga qaysi fazilat eng muhim?', o: ['Halollik', 'Mehribonlik', 'Hazilkashlik', 'Sadoqat'] },
  { q: 'Ideal uchrashuv men uchun qanday?', o: ['Kafeda suhbat', 'Parkda sayr', 'Kino', 'Birga ovqat pishirish'] },
  { q: 'Sog\'insam, nima qilaman?', o: ['Qo\'ng\'iroq qilaman', 'Yozaman', 'Rasmlarni ko\'raman', 'Kutib yuraman'] },
  { q: 'Qanday hazillarni yoqtiraman?', o: ['Memlar', 'So\'z o\'yini', 'Do\'stlar hazili', 'Jiddiy odamman'] },
  { q: 'Nechta yaqin do\'stim bor?', o: ['1 ta', '2-3 ta', '5 ta atrofida', 'Juda ko\'p'] },
  { q: 'Do\'stim kechasi qo\'ng\'iroq qilsa, nima qilaman?', o: ['Darrov olaman', 'Yozib qo\'y deyman', 'Uxlayotgan bo\'laman', 'Xavotirga tushaman'] },
  { q: 'Menga qaysi so\'z ko\'proq yoqadi?', o: ['Rahmat', 'Sog\'indim', 'Barakalla', 'Kel, ovqat yeymiz'] },
  { q: 'Qaysi vaziyatda rashk qilaman?', o: ['Kech javob yozsa', 'Boshqalar bilan ko\'p gaplashsa', 'Rashk qilmayman', 'Qilaman, lekin aytmayman'] },
  { q: 'Kechirim so\'rashim qanday?', o: ['Oson so\'rayman', 'Qiynalib so\'rayman', 'Sovg\'a bilan', 'Hazil bilan'] },
  { q: 'Muhim sanalarni eslab qolamanmi?', o: ['Hammasini', 'Eng muhimlarini', 'Telefon eslatadi', 'Doim unutaman'] },
  { q: 'Guruhda suratga tushsak, men qayerdaman?', o: ['O\'rtada', 'Chetda', 'Orqada', 'Suratga oluvchi menman'] },
  // tastes & things
  { q: 'Qaysi gul menga yoqadi?', o: ['Atirgul', 'Lola', 'Moychechak', 'Gullar yoqmaydi'] },
  { q: 'Qaysi telefonni afzal ko\'raman?', o: ['iPhone', 'Samsung', 'Xiaomi', 'Farqi yo\'q'] },
  { q: 'Qaysi kiyim uslubi menga mos?', o: ['Sport', 'Klassik', 'Erkin', 'Milliy'] },
  { q: 'Xaridni qayerda qilishni yoqtiraman?', o: ['Savdo markazida', 'Bozorda', 'Internetda', 'Xarid yoqmaydi'] },
  { q: 'Kiyim tanlashga qancha vaqt ketadi?', o: ['1 daqiqa', '10 daqiqa', 'Yarim soat', 'Kechqurun tayyorlayman'] },
  { q: 'Telefonimda eng ko\'p nima bor?', o: ['Rasmlar', 'Musiqa', 'O\'yinlar', 'Skrinshotlar'] },
  { q: 'Qaysi emojini ko\'p ishlataman?', o: ['😂', '❤️', '👍', '🥲'] },
  { q: 'Quloqchinda musiqani qanday tinglayman?', o: ['Baland ovozda', 'O\'rtacha', 'Past ovozda', 'Quloqchin taqmayman'] },
  { q: 'Qaysi ob-havoda uyda qolaman?', o: ['Yomg\'irda', 'Jaziramada', 'Sovuqda', 'Hech qachon qolmayman'] },
  { q: 'Qishda eng yoqadigan narsa nima?', o: ['Qor o\'ynash', 'Issiq choy', 'Yangi yil', 'Qish yoqmaydi'] },
  { q: 'Yozda eng yoqadigan narsa nima?', o: ['Cho\'milish', 'Tarvuz va qovun', 'Uzun kechalar', 'Ta\'til'] },
  { q: 'Qaysi bayramni eng yaxshi ko\'raman?', o: ['Yangi yil', 'Navro\'z', 'Hayit', 'Tug\'ilgan kunim'] },
  // funny & random
  { q: 'Qo\'rqinchli kino ko\'rsam, nima qilaman?', o: ['Ko\'zimni yumaman', 'Kulaman', 'Baqirib yuboraman', 'Ko\'rmayman'] },
  { q: 'O\'rgimchak ko\'rsam, nima qilaman?', o: ['Qochaman', 'Chiqarib yuboraman', 'Baqiraman', 'Parvo qilmayman'] },
  { q: 'Selfi olsam, nechta olaman?', o: ['1 ta', '3-5 ta', '20 tadan ko\'p', 'Selfi olmayman'] },
  { q: 'Hayvon bo\'lsam, qaysi biri bo\'lardim?', o: ['Sher', 'Mushuk', 'Burgut', 'Panda'] },
  { q: 'Dars yoki ishda zeriksam, nima qilaman?', o: ['Chizib o\'tiraman', 'Telefon o\'ynayman', 'Uxlab qolaman', 'Derazaga qarayman'] },
  { q: 'Aksirsam, qanday bo\'ladi?', o: ['Butun uy eshitadi', 'Sekin', 'Ketma-ket bir necha marta', 'Ichimda'] },
  { q: 'Yo\'lda adashsam, nima qilaman?', o: ['Xaritaga qarayman', 'Odamlardan so\'rayman', 'Tanishimga telefon qilaman', 'O\'zim topib olaman'] },
  { q: 'Chiroq o\'chsa, birinchi nima qilaman?', o: ['Fonar yoqaman', 'Uxlayman', 'Qo\'shnidan so\'rayman', 'Telefonni tejayman'] },
  { q: 'Liftda begona bilan qolsam, nima qilaman?', o: ['Telefonga qarayman', 'Salom beraman', 'Jim turaman', 'Zinadan chiqaman'] },
  { q: 'Pulim tugasa, birinchi nima qilaman?', o: ['Qarz so\'rayman', 'Tejab yashayman', 'Ota-onamga aytaman', 'Qo\'shimcha ish topaman'] },
  { q: 'Mashinada qayerda o\'tirishni yoqtiraman?', o: ['Haydovchi o\'rnida', 'Oldingi o\'rindiqda', 'Orqada, oyna yonida', 'Farqi yo\'q'] },
  { q: 'Ertalab uyg\'onganda kayfiyatim qanday bo\'ladi?', o: ['Zo\'r', 'Choy ichguncha jahldor', 'Uyqusiragan', 'Har kuni har xil'] },
  { q: 'Telefonimda necha foiz batareya qolsa, xavotirlanaman?', o: ['50%', '20%', '5%', 'Xavotirlanmayman'] },
  { q: 'Menga qo\'ng\'iroq qilish yaxshimi yoki yozish?', o: ['Qo\'ng\'iroq', 'Yozish', 'Ovozli xabar', 'Uyga kelish'] },
  { q: 'Yangi yilni qayerda kutishni yoqtiraman?', o: ['Uyda oila bilan', 'Do\'stlar bilan', 'Ko\'chada, archa yonida', 'Uxlab qolaman'] },
  { q: 'Maktabda qaysi fanni yaxshi ko\'rganman?', o: ['Matematika', 'Ona tili va adabiyot', 'Jismoniy tarbiya', 'Tarix'] },
  { q: 'Menda qaysi odat bor?', o: ['Tirnoq tishlash', 'Oyoq qimirlatish', 'Soch o\'ynash', 'Hech qaysisi'] },
  { q: 'Mehmonga borsam, o\'zimni qanday tutaman?', o: ['Uyimdagidek', 'Juda odobli', 'Jim o\'tiraman', 'Hammani kuldiraman'] },
  { q: 'Biror narsa sotib olsam, nimaga qarayman?', o: ['Narxiga', 'Sifatiga', 'Ko\'rinishiga', 'Boshqalar fikriga'] },
  { q: 'Qaysi vaqtda suratga tushishni yoqtiraman?', o: ['Kunduzi', 'Quyosh botganda', 'Kechasi', 'Suratga tushmayman'] },
  { q: 'Kimdir taomimdan so\'rasa, nima qilaman?', o: ['Bo\'lishaman', 'Ozgina beraman', 'O\'zingga ol deyman', 'Hammasini beraman'] },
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

/** question set versions: 1 = the first 30 (apps opened before 17 Dec 2026), 2 = all. The phones agree on one in the room. */
export const QSET = 2;
const SET1 = 30;
/** both phones compute the same order from the room seed */
export function triviaOrder(seed: number, qset: number = QSET): number[] {
  const r = rng(seed ^ 0x5bd1e995);
  const a = TRIVIA_Q.slice(0, qset >= 2 ? TRIVIA_Q.length : SET1).map((_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
/** question for turn `qn` (1, 2, …) after `k` swaps (0–2). Turns go through the order from the start, swapped-in questions
 *  come from its end, so nothing repeats for a third of the list (50 turns), even if every question is swapped twice. */
export const SWAPS_PER_TURN = 2;
export function triviaAt(order: number[], qn: number, k: number): TriviaQ {
  const n = order.length;
  if (n <= SET1) return TRIVIA_Q[order[(qn - 1 + k * 11) % n]]; // set 1: exactly as the older app does it
  const i = k === 0 ? qn - 1 : n - ((qn - 1) * SWAPS_PER_TURN + k);
  return TRIVIA_Q[order[((i % n) + n) % n]];
}
