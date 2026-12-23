/**
 * Chat word filter (Arena chat; reusable for other chats).
 *
 * A message that contains a swear word, an insult, money begging or channel/group advertising is not sent at all.
 * The word list is NOT kept here in plain text: only 53-bit hashes of the normalized forms are shipped, so nobody can
 * read the list out of the app. The list is kept by the owner outside the repo; scripts that build BLOCKED stay there.
 *
 * Kinds (the hash input is `<kind>:<text>`):
 *   E — the whole word, exactly (short or ambiguous words)
 *   P — the start of a word, or the start of a phrase of 2–4 words (word + its endings)
 *   C — anywhere inside a word
 *   S — anywhere in the message with the spaces taken out (spaced-out spelling of long, unambiguous words)
 *
 * Normalization: lower case, Cyrillic → Latin, apostrophes dropped, digits/symbols inside words read as letters
 * (3→e, 0→o, 1→i, 4→a, 5→s, 7→t, @→a, $→s), x→h, q→k, letters spaced out one by one joined ("s k e"), repeated letters
 * collapsed ("skeeee").
 */

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
  п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu',
  я: 'ya', ў: 'o', қ: 'k', ғ: 'g', ҳ: 'h', і: 'i',
};
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's' };

export function normalizeTokens(text: string): string[] {
  let s = text.toLowerCase().normalize('NFKC');
  s = s.replace(/[Ѐ-ӿ]/g, (c) => CYR[c] ?? c);
  // Latin letters with accents (ö, ò, õ, ü, ı…) count as the plain letter, so "köt" is read as "kot"
  s = s.normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
  s = s.replace(/['ʻʼ’‘`´]/g, '');
  // digits/symbols are read as letters only inside a word ("sk3", "p1zd"), never on their own ("3 daqiqa")
  s = s.replace(/(?<=[a-z])[013457@$]|[013457@$](?=[a-z])/g, (c) => LEET[c] ?? c);
  s = s.replace(/x/g, 'h').replace(/q/g, 'k');
  const raw = s.split(/[^a-z]+/).filter(Boolean);
  // letters written one by one ("s k e", "z.b") become one word
  const out: string[] = [];
  let run = '';
  let runLen = 0;
  const flush = () => {
    if (runLen > 0) out.push(run);
    run = '';
    runLen = 0;
  };
  for (const w of raw) {
    if (w.length === 1) {
      run += w;
      runLen++;
    } else {
      flush();
      out.push(w);
    }
  }
  flush();
  return out.map((w) => w.replace(/(.)\1+/g, '$1'));
}

/** cyrb53 — a fast 53-bit string hash */
export function h53(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// prettier-ignore
const BLOCKED_LIST = '102oapbnp4e 110gyvxs72 119puzudvz5 11zqi2qxp7d 126o27nelse 12k1zrpd07n 1317d06nc0c 13hxkjh1fp6 1419cm41die 143hht2weet 14fl13jabbt 15dw2ng142g 15ng7a7zw96 16aos09s8ao 16h5p0ottes 16is1i2ro2x 16j9pbsy47e 16t0y6sx1k4 17giqlqduuz 1831d0tlxqq 18if46spzv4 18wta4lowrs 19jwsdidxj0 19qzfbcej7a 1a1etwwcmt2 1a4p3t8tibz 1aeo0vyeo6m 1ax87mevg1t 1bqiesjavul 1bw7xhpxg5g 1c87z5i7w19 1cbxuj00ufg 1cjwqzhpil5 1cu6jjokkmq 1cwvwvdb480 1d0vxd5yc2p 1d5f6t78jws 1djp2gflsx8 1dq8uvve2tn 1dubp5gqwlb 1dyf5iliro 1e0ww4fokx1 1e7jrehuwf9 1egv609ne1p 1eo09eev5ke 1eo3fbomxn5 1ernybcnho7 1ew5d5ehga5 1ez5jnq11zm 1g89qi8g8dc 1ghti6ewo5d 1gow5rxlwl1 1gt83sd6c75 1gzwtlcfb0o 1h64guk9l9g 1hf32cn2kav 1i32k3m9777 1ikwtd8name 1iohvkpepbe 1iok6rbxdpf 1jcihwl62yb 1jdn6pgj5j 1jjynblbhoh 1k780kmzhtj 1l0aw2pbw9h 1l32rw8ld8s 1mdmx6m6590 1mgwl1dopqi 1mlm6q6j2pt 1mq9c1u7dvs 1nbjq4na0bf 1nx7yl0mwaa 1oybjf3eul7 1oynh1o7yhi 1paf5xg4gvm 1q7csbf154d 1qtk5fg404v 1qz94u2gdsv 1r15hdkgg9g 1r3oj5co71n 1s9f6qukf11 1smpikueca3 1sulr01d7ag 1tf21h7okck 1th3bp4v7g4 1thi9i54dn0 1u2go1bix2q 1u2vuev4bq3 1uqj3vs7xrb 1vl12igg2q0 1x47m0yyf8l 1xid4zfjofr 1yzj91s78rl 1z2elqh0uss 1zazpsap2g6 1zkrkwtr2zp 1zqy5vns4j4 1zzeuo08fn6 20q0u9hssr0 2143c4pmqcd 219f5w230t5 21g609wvph3 21kzhhv0my 220vs7vr9kn 223z5apa2mi 224x6uyxv8v 225r47xn1an 23hi0sq1pfl 249c7lg97wi 25d5gixx2pi 25gnj626b8i 2651wtascpn 26komv0wzfb 26kxlopo8ec 26zt7ojzgp9 2893kbpgw8p 28s2gfh8bjz 296op3oy7g4 299jqbs8jkm 2b879bqsin9 2bbtfuvn76m 2bn8rt3v9ha 2d6mvwvikhn 2daphe4cdjk 2e2yih0l73o 2ed2ss1k7to 2evzd9o1lmb 2f2z91lip71 2f3fwc53oxk 2f4one0p3rz 2f6ak2ue2yg 2fisxwipjfg 2fnzivztnc 2fro16t28r9 2fxlp6vpcje 2g617af7brs 2g6kxev597v 2ge6uw2ewi9 2gmtfr1t4zw 2j295476it 2jn2fngdar 2w2abnkd99 33n03iq27 3kf49yhcll 3zo5624kg9 410gblyvni 44m07kguqj 4nckf72out 561n3zpfpv 5hk1eciqhc 5rwvwey7dv 5wq5tcs5de 63it1yx3dz 6ao2ey6ggd 6pfj6fnr5k 6qx683c9s0 79cqvahwiu 7baz0qwzpc 7w1ml1hr73 8jdsf446ry 8ra918g1bn 8xhyedhm12 942urujrv0 abnu1ir0ty ba5gxca2vr bjbq1lg078 blwuigoc8c c0v40n1tt4 c2ab14j4yy c9ho5cmt06 ctzoyoxi3o dg9yca6giz ds4x645uui dwxdfc8ai7 dyt231djxl e1m5beum7p f2xti1n1ua f5eojfgoa0 fmkn2ctf3j fyfjl3ultz gjrkro3bgq gna8i46trb hodnvg0257 i820sgg7jo irclt3bodq ix936h9n75 ixwglxuv6b j7xu43en4c jb17a01a6c jguqtt2spc jijh3fm40c jyao3bqlou ke7fu9pc5h kpnzkairrj kq84u8r6u1 kutqe6atpa kwdf68phx0 ldm9ibyfpo lgedylmw6p lktm552kmb lu2i9b3q3g m2b7ap54tb mbl5dcbaaq mecrgjx8dq mm2hcrdhcm nbiq0xj8g2 ne4mi3x74w nj4if3xeo9 npjskxbjbx ntad9tibce nxp70lwebb ogesxtufwn ogq32g7yp4 oqjgxginsk p2kpq7aqpz p2lsp41gpd paf5e2nu5w ph9aut3rsk px1k4ijnq5 qhedmo1wq3 r1h19sqlg2 s4dofy5hm0 s4m18ipi7x senigkwgj4 sv28vuac1z sw6x554gjb swrzdg4ios tmdze3mwu8 tq8iu88kpc tux6g5trda u5dmxeuj4u u6b7s8uyx8 ud4rrysg95 v056l2sy9y v6aminb0a w4vuufs6oj wi2phtkgxq wkk3e3cyww wqiwzmqk7w xbvqxcikwd xlvgt4b3ov xv830u4cqg y3bqjtvcyl yd1rdl2um4 zh0m9f150p zjwk80e3al 1zj04mfdrbt 126p94sdmt8 1n793o6215n 1ghskemiw7w 1c3gocvdlvt xci5o7l3t9 1m2d4mbnb5x 1o63l0z8y0 y7dy10py86 28nz9wnlc71 i37nuwt8k8 22e9kbbhowr 1faw2i38iq2 jce62tz32z 205jhqvajqq 1w2egfblln9 wy05zh47rz 18y33d7t6vx gxj7wmkq31 b6gcyew9pe 2fap9h0lvjj 8eqqugvu4b 20g8qqulpo 97gvtzy8kh';
const BLOCKED = new Set(BLOCKED_LIST.split(' ').filter(Boolean));

/** how many words / phrases the filter knows (for the admin report) */
export const blockedCount = () => BLOCKED.size;

const has = (kind: string, s: string, set: Set<string>) => set.has(h53(`${kind}:${s}`));

/** in an English sentence "it" and "am" are ordinary words, not the Uzbek insults */
const ENGLISH = /\b(the|you|your|is|was|of|and|to|for|my|with|this|that|will|have|make|wish|are|so)\b/i;

/** true when the message must not be sent */
export function isBlockedText(text: string, set: Set<string> = BLOCKED): boolean {
  // "mol-mulk" (wealth) is a common good wish, but its first half alone is on the list
  const toks = normalizeTokens(text.replace(/(^|[^\p{L}])(mol|мол)[\s-]*(u[\s-]+|у[\s-]+)?(?=mulk|мулк)/giu, '$1'));
  const english = ENGLISH.test(text);
  for (const t of toks) {
    if (english && (t === 'it' || t === 'am')) continue;
    if (has('E', t, set)) return true;
    for (let n = 2; n <= t.length; n++) if (has('P', t.slice(0, n), set)) return true;
    for (let a = 0; a < t.length; a++) for (let n = 3; n <= 8 && a + n <= t.length; n++) if (has('C', t.slice(a, a + n), set)) return true;
  }
  // phrases: the start of 2–4 words in a row ("pul berib tur…")
  for (let i = 0; i < toks.length; i++) {
    let w = toks[i];
    for (let k = 1; k < 4 && i + k < toks.length; k++) {
      w += ` ${toks[i + k]}`;
      const from = w.length - toks[i + k].length;
      for (let n = from + 1; n <= w.length; n++) if (has('P', w.slice(0, n), set)) return true;
    }
  }
  // spaced-out spelling of long words
  const sq = toks.join('').replace(/(.)\1+/g, '$1');
  for (let a = 0; a < sq.length; a++) for (let n = 4; n <= 9 && a + n <= sq.length; n++) if (has('S', sq.slice(a, a + n), set)) return true;
  return false;
}
