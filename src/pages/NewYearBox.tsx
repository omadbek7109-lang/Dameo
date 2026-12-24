import { useEffect, useRef } from 'react';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { mountBox } from '../newyear/boxScene.ts';
import { navigate, useRoute } from '../router.tsx';
import { readString, writeString } from '../services/localStore.ts';
import { nyAllowWrite, nyCode, nyCoverSeen, nyCreate, nyInfo, nyLink, nyMyBox, nyPrepare, nyReport, nySend, nyShare, startBoxCode, startMyBox } from '../services/newYearBox.ts';
import { appActive, haptic, tg } from '../services/telegram.ts';

const FONTS = 'https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Lora:ital,wght@0,500;0,600;0,700;1,600;1,700&family=Marck+Script&family=Pacifico&display=swap';
const MUSIC_KEY = 'dameo.ny.music';

let askedAtStart = false; // one question per app start

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const a = document.createElement('textarea');
    a.value = text;
    a.style.cssText = 'position:fixed;opacity:0';
    document.body.append(a);
    a.select();
    const ok = document.execCommand('copy');
    a.remove();
    return ok;
  }
}

/** 🎁 Yangi yil qutisi: a full-screen page of its own. `#/quti` is my box, `#/quti?to=CODE` writes to a friend. */
export function NewYearBox() {
  const { lang, t } = useI18n();
  const { signedIn } = useAuth();
  const route = useRoute();
  const ref = useRef<HTMLDivElement>(null);
  const to = nyCode(route.query.get('to'));
  /** opened from the reminder's "Do'stlarga yuborish": the share sheet opens by itself, once */
  const send = useRef(route.query.get('send') === '1');
  const waiting = !signedIn;

  useEffect(() => {
    nyCoverSeen(); // braces: an effect must not return the value of the call (React would run it as the clean-up)
  }, []); // just been here: no reminder on the Arena for the next hours

  useEffect(() => {
    if (!document.querySelector('link[data-ny]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = FONTS;
      l.dataset.ny = '1';
      document.head.append(l);
    }
  }, []);

  // Opened by a box link: Telegram's "may the bot write to you?" comes right away (owner, 23 Dec 2026), so also people who
  // leave without making a box keep the bot in their chats. A "no" closes nothing: it is asked again when it is needed.
  useEffect(() => {
    if (waiting || askedAtStart || !(startMyBox() || startBoxCode())) return;
    const id = setTimeout(() => {
      askedAtStart = true;
      void nyAllowWrite(lang);
    }, 900);
    return () => clearTimeout(id);
  }, [waiting, lang]);

  useEffect(() => {
    const host = ref.current;
    if (!host || waiting) return;
    const exit = () => navigate('/');
    const page = mountBox(host, {
      lang,
      to,
      api: {
        mine: async () => {
          const b = await nyMyBox();
          if (b.code && !b.open && !to) void nyPrepare(lang);
          return b;
        },
        create: nyCreate,
        info: nyInfo,
        send: (code, _name, body, anon, style) => nySend(code, body, anon, style),
        report: nyReport,
      },
      preview: null,
      askName: false,
      askSend: send.current,
      name: '',
      link: nyLink,
      prepare: () => nyPrepare(lang),
      share: nyShare,
      copy: copyText,
      exit,
      home: () => history.replaceState(null, '', `${window.location.pathname}#/quti`),
      allow: () => nyAllowWrite(lang),
      tap: () => haptic('move'),
      active: appActive,
      music: readString(MUSIC_KEY) !== '0',
      saveMusic: (on) => writeString(MUSIC_KEY, on ? '1' : '0'),
      topInset: () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tg-top')) || 0,
    });
    send.current = false;
    const b = tg?.BackButton;
    const onBack = () => page.back();
    try {
      b?.onClick(onBack);
      b?.show();
    } catch {
      /* older clients */
    }
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
      try {
        b?.offClick(onBack);
        b?.hide();
      } catch {
        /* older clients */
      }
      page.destroy();
    };
    // the page keeps its own state: a profile refresh must not restart it
  }, [lang, to, waiting]);

  // the website outside Telegram: accounts exist only in Telegram
  if (waiting)
    return (
      <div className="ny-gate">
        <img src="quti/env.webp" alt="" width={220} />
        <p>{t('nyb.inTg')}</p>
        <a className="nyc-go" href={to ? nyLink(to) : 'https://t.me/Dameo_game'}>
          {t('nyb.inTgB')}
        </a>
      </div>
    );
  return <div ref={ref} className="ny-box" />;
}
