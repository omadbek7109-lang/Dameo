# DAMEO — texnik ishlar rejimi

`docs/index.html` hozir faqat "🛠 Texnik ishlar" ekranini ko'rsatadi (o'yin yuklanmaydi).

Asl o'yin sahifasi shu papkada saqlangan: `maintenance/index.app.html`.

Qayta ochish:

```bash
cp maintenance/index.app.html docs/index.html
git commit -am "DAMEO: texnik ishlar tugadi, o'yin qayta ochildi" && git push
```

Admin (Telegram ID 7550418397) texnik ishlar paytida ham o'yinga kiradi: u `docs/a-ab6292962b670e83.html` sahifasiga yo'naltiriladi.
Qayta ochgandan keyin `docs/a-ab6292962b670e83.html` faylini o'chiring.

## 2026-12-02: DAMEO yangi serverga ko'chdi

O'yin endi `https://dameo.uz/` da (VPS, `api.dameo.uz`). GitHub Pages (`docs/index.html`, `docs/404.html`) faqat
eski havolalarni `https://dameo.uz/` ga yo'naltiradi (hash va query saqlanadi, Telegram ma'lumotlari ham o'tadi).
`docs/` dagi qolgan fayllar va `maintenance/index.app.html` eski bulut loyihasiga ulangan — ishlatilmaydi.
