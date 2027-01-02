import { WeekKing } from '../components/WeekKing.tsx';
import { createPortal } from 'react-dom';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { LuCheck, LuChevronDown, LuAtSign, LuCornerUpLeft, LuEyeOff, LuHistory, LuInfo, LuKeyboard, LuMessagesSquare, LuPencil, LuPin, LuPinOff, LuSend, LuShieldCheck, LuSmile, LuSwords, LuTrash2, LuTriangleAlert, LuUser, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { BadgeArt, PassFrame, useWorn } from '../components/PassArt.tsx';
import { useChatTop } from '../components/chatTop.ts';
import { ArenaPins } from '../components/ArenaPins.tsx';
import { ChatHistory, type HistoryOpen } from '../components/ChatHistory.tsx';
import { GameKeyboard } from '../components/GameKeyboard.tsx';
import { useToast } from '../components/Toast.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { isBlockedText } from '../services/chatFilter.ts';
import { eraseAt, insertAt, wantsCapital, type Edit, type KbPage } from '../services/gameKeys.ts';
import { readString, writeString } from '../services/localStore.ts';
import { haptic } from '../services/telegram.ts';
import { levelOf } from '../services/levels.ts';
import {
  MAX_LEN, SLOW_MS, TYPING_TTL, answersMe, canEdit, deleteMessage, editMessage, hasCardNumber, hasLink, hasUrl, hideMessage, inviteOpen, chatMod, loadPins, loadRecent, mergeMessages, myLimit, onChat, onlineCount,
  loadSeen, pinMessage, reportMessage, reportedIds, saveSeen, sendMessage, sendTyping, unseenReplies, type ArenaMsg, type SeenReplies, type SendError,
} from '../services/arenaChat.ts';
import { adminMe } from '../services/admin.ts';
import { CHALLENGE_TTL_MS, cancelChallenge, sendChallenge, watchSentChallenges } from '../services/online.ts';
import { SbError } from '../services/supabase.ts';
import { MODE_TITLE } from './EventRoom.tsx';

/** the author's real frame and badge (cached per player) */
function ChatAvatar({ m, size }: { m: ArenaMsg; size: number }) {
  const w = useWorn(m.userId, true);
  return (
    <PassFrame id={w.frame} size={size}>
      <Avatar name={m.name} seed={m.avatar} size={size} userId={m.userId ?? undefined} />
    </PassFrame>
  );
}
function ChatBadge({ userId }: { userId: string | null }) {
  const w = useWorn(userId, true);
  return w.badge ? <BadgeArt id={w.badge} size={18} /> : null;
}

const QUICK = ['👋', '🔥', '😎', '😅', '🤝', '❄️', '🎁', '💪'];
const QUICK_TEXT = ['achat.q1', 'achat.q2', 'achat.q3', 'achat.q4'] as const;
const NOTICE_KEY = 'dameo.achat.noticeSeen';
const EASE = 'cubic-bezier(0.22, 0.8, 0.26, 1)';
/** calm mode / reduced motion: no sliding */
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm');
/** messages of one player closer than this stand together under one name */
const GROUP_MS = 5 * 60_000;
const dayOf = (ms: number) => new Date(ms).toDateString();
const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function ArenaChat() {
  const { me, signedIn } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const [msgs, setMsgs] = useState<ArenaMsg[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [mod, setMod] = useState(false);
  /** may pin and open the history (the server says so, 0099) */
  const [chief, setChief] = useState(false);
  const [newReports, setNewReports] = useState(0);
  const [history, setHistory] = useState<HistoryOpen | null>(null);
  const [pins, setPins] = useState<ArenaMsg[]>([]);
  const [reported, setReported] = useState<Set<string>>(() => reportedIds());
  const [text, setText] = useState('');
  /** why the last message could not be sent (red notice above the input); cleared when the text changes */
  const [blocked, setBlocked] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [reply, setReply] = useState<ArenaMsg | null>(null);
  /** my message being edited, and the text that was in the input before it */
  const [editing, setEditing] = useState<ArenaMsg | null>(null);
  const draft = useRef('');
  const [menu, setMenuId] = useState<string | null>(null);
  const [menuUp, setMenuUp] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [rules, setRules] = useState(false);
  /** the short rules line: until the player closes it once (the ⓘ button keeps the full rules) */
  const [notice, setNotice] = useState(() => readString(NOTICE_KEY) !== '1');
  /** messages that came while the reader was further up; null = at the newest message */
  const [behind, setBehind] = useState<number | null>(null);
  const [wait, setWait] = useState(0); // ms left in slow mode
  const lastSent = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [online, setOnline] = useState(0);
  /** only the project owner may send links / @usernames (the server checks it too, 0082) */
  const [owner, setOwner] = useState(false);
  /** 200, or 2000 with line breaks for the owner and chosen accounts (the server checks it too, 0090) */
  const [max, setMax] = useState(MAX_LEN);
  const long = max > MAX_LEN;

  /** who is writing right now (the header shows it, like Telegram) */
  const [typers, setTypers] = useState<{ id: string; name: string }[]>([]);
  const top = useChatTop();

  const myId = useRef<string | undefined>(undefined);
  myId.current = me?.id;
  // the last messages, then live ones (+ a slow poll for anything missed, and on coming back to the app)
  const lastId = useRef(0);
  useEffect(() => {
    let alive = true;
    /** who is writing → the timer that takes the name away */
    const gone = new Map<string, number>();
    const quiet = (id: string) => {
      window.clearTimeout(gone.get(id));
      gone.delete(id);
      setTypers((l) => (l.some((x) => x.id === id) ? l.filter((x) => x.id !== id) : l));
    };
    const pull = async () => {
      const more = await loadRecent(lastId.current).catch(() => null);
      if (!alive || !more) return;
      setLoaded(true);
      if (more.length) {
        lastId.current = Math.max(lastId.current, ...more.map((m) => Number(m.id)));
        setMsgs((l) => mergeMessages(l, more));
      }
    };
    const pinned = () => loadPins().then((l) => alive && l && setPins(l));
    void pull();
    void pinned();
    const sub = onChat(
      (m) => {
        lastId.current = Math.max(lastId.current, Number(m.id));
        setMsgs((l) => mergeMessages(l, [m]));
        if (m.userId) quiet(m.userId);
      },
      (id) => {
        setMsgs((l) => l.filter((x) => x.id !== id));
        setPins((l) => (l.some((x) => x.id === id) ? l.filter((x) => x.id !== id) : l));
      },
      (open) => {
        if (!open) return;
        void pull();
        void pinned();
      },
      (rc) => setMsgs((l) => l.map((x) => (x.invite?.code === rc ? { ...x, invite: { ...x.invite, open: false } } : x))),
      (m) => {
        setMsgs((l) => l.map((x) => (x.id === m.id ? m : x)));
        setPins((l) => (l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? m : x)) : l));
      },
      (who) => {
        if (!who.name || who.id === myId.current) return;
        window.clearTimeout(gone.get(who.id));
        gone.set(who.id, window.setTimeout(() => quiet(who.id), TYPING_TTL));
        setTypers((l) => (l.some((x) => x.id === who.id) ? l : [...l, who]));
      },
      setPins,
    );
    const poll = window.setInterval(() => document.visibilityState === 'visible' && void pull(), 20_000);
    const vis = () => {
      if (document.visibilityState !== 'visible') return;
      void pull();
      void pinned();
    };
    document.addEventListener('visibilitychange', vis);
    const on = () => void onlineCount().then((n) => alive && setOnline(n));
    on();
    const onT = window.setInterval(on, 60_000);
    if (signedIn) void myLimit().then((n) => alive && setMax(n));
    if (signedIn) void adminMe().then((a) => {
      if (!alive) return;
      setMod(!!a.role && a.role !== 'support');
      setOwner(a.role === 'super_admin');
    }, () => undefined);
    if (signedIn) void chatMod().then((r) => {
      if (!alive || !r?.mod) return;
      setMod(true);
      setChief(true);
      setNewReports(r.reported);
    });
    return () => {
      alive = false;
      sub.close();
      gone.forEach((id) => window.clearTimeout(id));
      window.clearInterval(poll);
      window.clearInterval(onT);
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);

  // room invites close by the clock too: look again every half minute
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setClock((n) => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // keep the newest message in view (only if the reader is already near the bottom of the list)
  const atBottom = useRef(true);
  const lastShown = msgs[msgs.length - 1]?.id;
  useEffect(() => {
    const el = list.current;
    if (!lastShown) return;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
    else setBehind((n) => (n ?? 0) + 1);
  }, [lastShown]);

  // answers to me: the @ button waits until each of them has been on the screen
  const [seen, setSeen] = useState<SeenReplies | null>(() => loadSeen());
  useEffect(() => {
    // the very first visit with this feature: what is already in the chat counts as old
    if (loaded && !seen) setSeen(saveSeen({ base: lastId.current, ids: [] }));
  }, [loaded, seen]);
  const answers = useMemo(() => unseenReplies(msgs, me, seen), [msgs, me, seen]);
  const [back, setBack] = useState(0); // the app came back to the screen: look again what is in view
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && setBack((n) => n + 1);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  const rowOf = (id: string) => list.current?.querySelector<HTMLElement>(`[data-id="${id}"]`) ?? null;
  const waiting = answers.join(',');
  useEffect(() => {
    if (!waiting || !list.current) return;
    const io = new IntersectionObserver(
      (es) => {
        if (document.visibilityState !== 'visible') return;
        const got = es.filter((e) => e.isIntersecting).map((e) => (e.target as HTMLElement).dataset.id!);
        if (got.length) setSeen((s) => saveSeen({ base: s?.base ?? 0, ids: [...new Set([...(s?.ids ?? []), ...got])] }));
      },
      { root: list.current, threshold: 0.5 },
    );
    for (const id of waiting.split(',')) {
      const el = rowOf(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [waiting, back]);
  /** scrolls to a message with a short flash; false = it is not among the loaded ones */
  const goTo = (id: string): boolean => {
    const l = list.current;
    const el = rowOf(id);
    if (!l || !el) return false;
    const r = el.getBoundingClientRect();
    const b = l.getBoundingClientRect();
    l.scrollTo({ top: l.scrollTop + r.top - b.top - (b.height - r.height) / 2, behavior: still() ? 'auto' : 'smooth' });
    el.animate([{ backgroundColor: 'rgba(110, 190, 255, 0.34)' }, { backgroundColor: 'rgba(110, 190, 255, 0)' }], { duration: 1800, easing: 'ease-in' });
    return true;
  };
  /** to the oldest answer I have not seen */
  const toAnswer = () => void (answers[0] && goTo(answers[0]));
  const toNewest = () => {
    atBottom.current = true;
    setBehind(null);
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  };
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    // a scroll caused by the list changing height (keyboard, rules…) is not the reader scrolling away
    let lastH = el.clientHeight;
    const on = () => {
      if (el.clientHeight !== lastH) {
        lastH = el.clientHeight;
        if (atBottom.current) el.scrollTop = el.scrollHeight;
        return;
      }
      atBottom.current = el.scrollTop + el.clientHeight > el.scrollHeight - 120;
      setBehind((n) => (atBottom.current ? null : (n ?? 0)));
    };
    el.addEventListener('scroll', on, { passive: true });
    // the list gets shorter (keyboard, rules, reply bar, emoji row): stay on the newest message
    const ro = new ResizeObserver(() => {
      lastH = el.clientHeight;
      if (atBottom.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', on);
      ro.disconnect();
    };
  }, []);

  /* ---------------- keyboards: DAMEO's own on phones and tablets; a computer has real keys */
  const [game] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [kbPage, setKbPage] = useState<KbPage>('abc');
  const [kbOpen, setKbOpen] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const compose = useRef<HTMLDivElement>(null);
  const blurT = useRef(0);

  // the background keeps its size when the phone's keyboard makes the page shorter (it used to zoom and jump)
  useEffect(() => {
    const root = document.documentElement;
    let w = 0;
    let h = 0;
    const size = () => {
      if (window.innerWidth !== w) h = 0;
      w = window.innerWidth;
      if (window.innerHeight <= h) return;
      h = window.innerHeight;
      root.style.setProperty('--achat-h', `${h}px`);
    };
    size();
    window.addEventListener('resize', size);
    return () => {
      window.removeEventListener('resize', size);
      root.style.removeProperty('--achat-h');
    };
  }, []);

  const slides = useRef<Animation[]>([]);
  const endSlide = useRef<() => void>(() => undefined);
  /** moves the messages and the input together; `end` puts the page into its new layout */
  const slide = (list0: [number, number], input0: [number, number], end: () => void = () => undefined) => {
    const parts: [HTMLElement | null, [number, number]][] = [[inner.current, list0], [compose.current, input0]];
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      end();
      slides.current.forEach((x) => x.cancel());
      slides.current = [];
    };
    endSlide.current = finish;
    if (still()) return finish();
    slides.current = parts.flatMap(([el, [from, to]]) =>
      el ? [el.animate([{ transform: `translate3d(0, ${from}px, 0)` }, { transform: `translate3d(0, ${to}px, 0)` }], { duration: 240, easing: EASE, fill: 'both' })] : [],
    );
    if (slides.current[0]) slides.current[0].onfinish = finish;
    else finish();
  };

  // the game keyboard: the page is laid out for it only after (opening) / before (closing) the slide,
  // so nothing is measured or repainted on the way
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current === kbOpen) return;
    wasOpen.current = kbOpen;
    endSlide.current();
    const p = page.current;
    const l = list.current;
    const kb = p?.querySelector<HTMLElement>('.gk');
    if (!p || !l) return;
    if (kbOpen) {
      if (!kb) return;
      const lift = kb.offsetHeight + 8 - (window.innerHeight - p.getBoundingClientRect().bottom);
      const free = Math.max(0, l.clientHeight - (inner.current?.offsetHeight ?? 0) - 14);
      const from = l.scrollTop;
      slide([0, -Math.max(0, lift - free)], [0, -lift], () => {
        p.style.bottom = `${kb.offsetHeight + 8}px`;
        l.scrollTop = from + lift;
      });
    } else {
      const from = l.scrollTop;
      const was = p.getBoundingClientRect().bottom;
      p.style.bottom = '';
      const lift = p.getBoundingClientRect().bottom - was;
      l.scrollTop = Math.max(0, from - lift);
      slide([l.scrollTop - from, 0], [-lift, 0]);
    }
  }, [kbOpen]);
  useEffect(() => () => slides.current.forEach((x) => x.cancel()), []);

  // the phone's keyboard: Android shrinks the page, iOS / Telegram only the visual viewport (→ --kb). Either way
  // the page changes in one jump, so the input and the messages slide from the old place to the new one.
  const [typing, setTyping] = useState(false);
  const visibleH = useRef(window.innerHeight);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('achat-typing', typing);
    const vv = window.visualViewport;
    const fit = () => {
      const kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      root.style.setProperty('--kb', `${Math.round(kb)}px`);
      endSlide.current();
      const l = list.current;
      if (l && atBottom.current) l.scrollTop = l.scrollHeight;
      const h = window.innerHeight - kb;
      const d = visibleH.current - h;
      visibleH.current = h;
      if (Math.abs(d) > 60) slide([d, 0], [d, 0]);
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);
    return () => {
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
    };
  }, [typing]);
  useEffect(() => () => {
    document.documentElement.classList.remove('achat-typing');
    document.documentElement.style.removeProperty('--kb');
  }, []);
  const onFocus = () => {
    window.clearTimeout(blurT.current);
    setRules(false);
    setKbOpen(game);
    setTyping(!game);
  };
  const onBlur = () => {
    window.clearTimeout(blurT.current);
    blurT.current = window.setTimeout(() => {
      setTyping(false);
      setKbOpen(false);
    }, 120);
  };
  /** tell the others that I am writing (not while I only correct an old message) */
  const writing = (s: string) => void (s.trim() && !editing && sendTyping());

  // the long-message box grows with its text (CSS limits it)
  useEffect(() => {
    const el = input.current;
    if (!long || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text, long]);

  // the game keyboard edits the text at the caret
  const textNow = useRef('');
  textNow.current = text;
  const caret = useRef<number | null>(null);
  const [capital, setCapital] = useState(true);
  const lookCaret = () => {
    const el = input.current;
    if (el) setCapital(wantsCapital(el.value.slice(0, el.selectionStart ?? el.value.length)));
  };
  const edit = (f: (s: string, from: number, to: number) => Edit | null) => {
    const el = input.current;
    const s = textNow.current;
    const from = caret.current ?? el?.selectionStart ?? s.length;
    const to = caret.current ?? el?.selectionEnd ?? s.length;
    const r = f(s, from, to);
    if (!r) return haptic('error');
    textNow.current = r.text;
    caret.current = r.caret;
    setText(r.text);
    setBlocked(null);
    writing(r.text);
    setCapital(wantsCapital(r.text.slice(0, r.caret)));
  };
  useEffect(() => {
    const el = input.current;
    if (el && caret.current !== null) {
      el.setSelectionRange(caret.current, caret.current);
      if (caret.current === text.length) {
        el.scrollLeft = el.scrollWidth;
        el.scrollTop = el.scrollHeight;
      }
    }
    caret.current = null;
    if (!text) setCapital(true);
  }, [text]);
  /** buttons near the input keep the keyboard open (like in messengers) */
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();

  // slow-mode countdown
  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setTimeout(() => setWait(Math.max(0, SLOW_MS - (Date.now() - lastSent.current))), 250);
    return () => window.clearTimeout(id);
  }, [wait]);

  // close the message menu on any outside tap
  useEffect(() => {
    if (!menu) return;
    const off = () => setMenu(null);
    const tm = window.setTimeout(() => document.addEventListener('click', off, { once: true }), 0);
    return () => {
      window.clearTimeout(tm);
      document.removeEventListener('click', off);
    };
  }, [menu]);

  // open the message menu upward when the message is near the bottom of the list (so it is never cut off)
  const setMenu = (id: string | null, from?: Element | null) => {
    if (id && from && list.current) {
      const r = from.getBoundingClientRect();
      const l = list.current.getBoundingClientRect();
      const need = chief ? 330 : 220;
      setMenuUp(r.bottom + need > l.bottom && r.top - l.top > l.bottom - r.bottom);
    }
    setMenuId(id);
  };
  // a long menu (moderators) on a small screen: bring all of it into view
  useEffect(() => {
    if (menu) list.current?.querySelector('.achat-menu')?.scrollIntoView({ block: 'nearest' });
  }, [menu]);

  const startEdit = (m: ArenaMsg) => {
    setMenu(null);
    setReply(null);
    if (!editing) draft.current = textNow.current;
    setEditing(m);
    setBlocked(null);
    setText(m.body);
    caret.current = m.body.length;
    input.current?.focus();
  };
  const stopEdit = () => {
    setEditing(null);
    setBlocked(null);
    setText(draft.current);
    caret.current = draft.current.length;
    draft.current = '';
  };
  const remove = (m: ArenaMsg) => {
    setMenu(null);
    if (editing?.id === m.id) stopEdit();
    void deleteMessage(m.id).then((ok) => {
      if (ok) {
        setMsgs((l) => l.filter((x) => x.id !== m.id));
        toast('info', t('achat.deleted'));
      } else toast('error', t('achat.failed'));
    });
  };

  const errText = (e: SendError): string =>
    e === 'link' ? t('achat.noLinks') : e === 'card' ? t('achat.noCards') : e === 'duplicate' ? t('achat.dup') : e === 'muted' ? t('achat.muted')
      : e === 'restricted' ? t('achat.restricted') : t('achat.failed');
  const refuse = (why: string) => {
    setBlocked(why);
    setShake((n) => n + 1);
    haptic('error');
  };
  const send = async () => {
    const body = text.trim();
    if (!body || !me || sending) return;
    if (!editing && Date.now() - lastSent.current < SLOW_MS) {
      setWait(SLOW_MS - (Date.now() - lastSent.current));
      return;
    }
    // nothing that breaks the rules leaves the phone: card numbers, links, swear words / insults / begging / ads
    const why = hasCardNumber(body) ? t('achat.noCards') : !owner && (long ? hasUrl(body) : hasLink(body)) ? t('achat.noLinks') : isBlockedText(body) ? t('achat.blockedWhy') : null;
    if (why) return refuse(why);
    if (editing) {
      if (body === editing.body) return stopEdit();
      setSending(true);
      const r = await editMessage(editing.id, body, max);
      setSending(false);
      if (!r.ok) return refuse(errText(r.error));
      setMsgs((l) => l.map((x) => (x.id === r.message.id ? r.message : x)));
      stopEdit();
      return;
    }
    setSending(true);
    const r = await sendMessage(body, reply?.id ?? null, null, max);
    setSending(false);
    if (!r.ok) {
      if (r.error === 'slow') {
        lastSent.current = Date.now() - SLOW_MS + (r.waitMs ?? SLOW_MS);
        setWait(r.waitMs ?? SLOW_MS);
        return;
      }
      return refuse(errText(r.error));
    }
    lastSent.current = Date.now();
    setWait(SLOW_MS);
    atBottom.current = true;
    lastId.current = Math.max(lastId.current, Number(r.message.id));
    setMsgs((l) => mergeMessages(l, [r.message]));
    setText('');
    setReply(null);
    setEmoji(false);
  };

  // swipe a message to the left to answer it (as in Telegram)
  const drag = useRef<{ x: number; y: number; el: HTMLElement; dx: number; side: boolean } | null>(null);
  const startReply = (m: ArenaMsg) => {
    if (editing) stopEdit();
    setReply(m);
    setMenu(null);
    input.current?.focus();
  };
  const swipe = (m: ArenaMsg) => ({
    onTouchStart: (e: { touches: ArrayLike<{ clientX: number; clientY: number }>; currentTarget: HTMLElement }) => {
      drag.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, el: e.currentTarget, dx: 0, side: false };
    },
    onTouchMove: (e: { touches: ArrayLike<{ clientX: number; clientY: number }> }) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.touches[0].clientX - d.x;
      const dy = Math.abs(e.touches[0].clientY - d.y);
      if (!d.side) {
        if (dy > 10) return void (drag.current = null); // scrolling the list
        if (dx > -10) return;
        d.side = true;
      }
      d.dx = Math.max(0, Math.min(72, -dx));
      d.el.style.transform = `translateX(${-d.dx}px)`;
      d.el.style.setProperty('--sw', String(Math.min(1, d.dx / 52)));
    },
    onTouchEnd: () => {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      d.el.style.transform = '';
      d.el.style.removeProperty('--sw');
      if (d.dx > 52 && canWrite) {
        haptic('move');
        startReply(m);
      }
    },
    onTouchCancel: () => {
      drag.current?.el.style.removeProperty('--sw');
      if (drag.current) drag.current.el.style.transform = '';
      drag.current = null;
    },
  });

  /* ---------------- "O'yinga taklif": the same live invite as in the lobby (60 s, rated, 3 minutes each) */
  const [sent, setSent] = useState<{ id: string; name: string; to: string; at: number } | null>(null);
  const sentNow = useRef(sent);
  sentNow.current = sent;
  const [inviting, setInviting] = useState(false);
  const [now, setNow] = useState(Date.now());
  const left = sent ? Math.max(0, Math.ceil((CHALLENGE_TTL_MS - (now - sent.at)) / 1000)) : 0;
  useEffect(() => {
    if (!me || !signedIn) return;
    return watchSentChallenges(me.id, (row) => {
      const cur = sentNow.current;
      if (!cur || cur.id !== row.id || row.status === 'pending') return;
      sentNow.current = null;
      setSent(null);
      if (row.status === 'accepted' && row.match_id) {
        haptic('win');
        navigate(`/game?online=${row.match_id}`);
      } else if (row.status === 'declined') {
        haptic('error');
        toast('info', t('lobby.declined', { name: cur.name }));
      }
    });
  }, [me?.id, signedIn, t, toast]);
  useEffect(() => {
    if (!sent) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [sent]);
  const withdraw = () => {
    const cur = sentNow.current;
    sentNow.current = null;
    setSent(null);
    if (cur) void cancelChallenge(cur.id).catch(() => undefined);
  };
  useEffect(() => {
    if (!sent || left > 0) return;
    toast('info', t('lobby.expired', { name: sent.name }));
    withdraw();
  }, [sent, left]);
  // leaving the chat takes the invite back: nobody should accept a game that I would not see start
  useEffect(() => () => withdraw(), []);
  const invite = async (m: ArenaMsg) => {
    setMenu(null);
    if (!m.userId || inviting) return;
    setInviting(true);
    try {
      const r = await sendChallenge(m.userId);
      setNow(Date.now());
      setSent({ id: r.challenge_id, name: m.name, to: m.userId, at: Date.now() });
      haptic('move');
    } catch (e) {
      const msg = e instanceof SbError ? e.message : '';
      haptic('error');
      toast('error', t(/offline/.test(msg) ? 'lobby.err.offline' : /too many/.test(msg) ? 'lobby.err.tooFast' : 'lobby.err.send'));
    } finally {
      setInviting(false);
    }
  };

  const joinRoom = (m: ArenaMsg) => {
    setMenu(null);
    if (m.invite) navigate(`/event/room?code=${m.invite.code}`);
  };
  const report = (m: ArenaMsg) => {
    setMenu(null);
    void reportMessage(m.id);
    setReported(reportedIds());
    toast('info', t('achat.reported'));
  };
  const modHide = (m: ArenaMsg) => {
    setMenu(null);
    hideMessage(m.id, 'Arena chat: moderator').then(
      () => setMsgs((l) => l.filter((x) => x.id !== m.id)),
      () => toast('error', t('achat.failed')),
    );
  };

  const pin = (m: ArenaMsg, on: boolean) => {
    setMenu(null);
    void pinMessage(m.id, on).then((l) => {
      if (!l) return toast('error', t('achat.failed'));
      setPins(l);
      toast('success', t(on ? 'achat.pinnedOk' : 'achat.unpinnedOk'));
    });
  };
  const openHistory = (h: HistoryOpen) => {
    setMenu(null);
    input.current?.blur();
    setHistory(h);
  };

  const canWrite = signedIn && !!me;
  const canSend = !!text.trim() && !sending && (!!editing || wait <= 0);
  /** the messages are drawn again only when they change, not on every typed letter */
  const rows = useMemo(() => {
    const pinnedIds = new Set(pins.map((m) => m.id));
    const pinBtn = (m: ArenaMsg) => chief && !m.invite && (
      <button role="menuitem" onClick={() => pin(m, !pinnedIds.has(m.id))}>
        {pinnedIds.has(m.id) ? <LuPinOff /> : <LuPin />} {t(pinnedIds.has(m.id) ? 'achat.unpin' : 'achat.pin')}
      </button>
    );
    const shown = msgs;
    return shown.map((m, i) => {
          const prev = shown[i - 1];
          const newDay = !prev || dayOf(prev.at) !== dayOf(m.at);
          const day = newDay && (
            <div className="achat-day">
              <span>{dayOf(m.at) === dayOf(Date.now()) ? t('achat.today') : dayOf(m.at) === dayOf(Date.now() - 86_400_000) ? t('achat.yesterday') : new Date(m.at).toLocaleDateString('ru-RU')}</span>
            </div>
          );
          const mine = !!me && m.userId === me.id;
          /** continues the same player's previous message: no second avatar and name */
          const more = !newDay && prev.userId === m.userId && prev.name === m.name && m.at - prev.at < GROUP_MS;
          const quote = m.replyTo && (
            <span className={`achat-quote ${me && answersMe(m, me) ? 'achat-quote-me' : ''}`}>
              <b>{m.replyTo.name}</b> {m.replyTo.body}
            </span>
          );
          const time = <time className="achat-in-time">{m.edited && `${t('achat.edited')} `}{hhmm(m.at)}</time>;
          const live = inviteOpen(m);
          const inviteBtn = m.invite && (
            <div className={`achat-inv ${live ? '' : 'is-closed'}`}>
              <img src={`event/m-${m.invite.mode}.webp`} alt="" aria-hidden="true" />
              <span className="achat-inv-t">{t('achat.inviteTitle', { mode: t(MODE_TITLE[m.invite.mode] ?? 'tv.title'), code: m.invite.code })}</span>
              <button
                className="achat-inv-btn"
                disabled={!live}
                onClick={() => (mine ? navigate(`/event/room?mode=${m.invite!.mode}&host=${m.invite!.code}`) : joinRoom(m))}
              >
                <LuSwords aria-hidden="true" /> {!live ? t('achat.inviteClosed') : mine ? t('achat.inviteMine') : t('achat.inviteJoin')}
              </button>
            </div>
          );
          if (mine)
            return (
              <Fragment key={m.id}>
                {day}
                <div data-id={m.id} className={`achat-row achat-mine ${more ? 'is-more' : ''} ${menu === m.id ? 'achat-row-menu' : ''}`}>
                  <button
                    type="button"
                    className={`achat-bubble achat-bubble-mine ${editing?.id === m.id ? 'is-editing' : ''}`}
                    aria-haspopup="menu"
                    aria-expanded={menu === m.id}
                    onContextMenu={(e: { preventDefault: () => void }) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenu(menu === m.id ? null : m.id, e.currentTarget);
                    }}
                  >
                    {quote}
                    {m.body}
                    {time}
                  </button>
                  {menu === m.id && (
                    <div className={`achat-menu achat-menu-mine ${menuUp ? 'achat-menu-up' : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
                      {canEdit(m) && (
                        <button role="menuitem" onClick={() => startEdit(m)}>
                          <LuPencil /> {t('achat.edit')}
                        </button>
                      )}
                      {pinBtn(m)}
                      <button role="menuitem" className="achat-menu-bad" onClick={() => remove(m)}>
                        <LuTrash2 /> {t('achat.delete')}
                      </button>
                    </div>
                  )}
                  {inviteBtn}
                </div>
              </Fragment>
            );
          const lv = levelOf(m.rating).level;
          return (
            <Fragment key={m.id}>
              {day}
              <div data-id={m.id} className={`achat-row ${more ? 'is-more' : ''} ${menu === m.id ? 'achat-row-menu' : ''}`}>
                {more ? (
                  <span className="achat-av" />
                ) : (
                  <button className="achat-av" onClick={() => m.userId && navigate(`/profile/${m.userId}`)} aria-label={m.name}>
                    <ChatAvatar m={m} size={34} />
                  </button>
                )}
                <div className="achat-main">
                  {!more && (
                    <div className="achat-meta">
                      <span className="achat-name">{m.name}</span>
                      <WeekKing userId={m.userId} small />
                      {m.mod ? (
                        <span className="achat-lv achat-lv-mod">
                          <LuShieldCheck aria-hidden="true" /> {t('achat.moderator')}
                        </span>
                      ) : (
                        <span className="achat-lv">LV {lv}</span>
                      )}
                      <ChatBadge userId={m.userId} />
                    </div>
                  )}
                  <div className="achat-bubble-wrap" {...swipe(m)}>
                    {canWrite && <LuCornerUpLeft className="achat-swipe" aria-hidden="true" />}
                    {/* a tap opens the actions: answer, invite to a game, profile, report */}
                    <button
                      type="button"
                      className="achat-bubble"
                      aria-haspopup="menu"
                      aria-expanded={menu === m.id}
                      onContextMenu={(e: { preventDefault: () => void }) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenu(menu === m.id ? null : m.id, e.currentTarget.parentElement);
                      }}
                    >
                      {quote}
                      {m.body}
                      {time}
                    </button>
                    {menu === m.id && (
                      <div className={`achat-menu ${menuUp ? 'achat-menu-up' : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
                        {canWrite && (
                          <button role="menuitem" onClick={() => startReply(m)}>
                            <LuCornerUpLeft /> {t('achat.reply')}
                          </button>
                        )}
                        {/* not to a moderator: his account does not show whether he is online */}
                        {canWrite && m.userId && !m.mod && (
                          <button role="menuitem" disabled={inviting || sent?.to === m.userId} onClick={() => void invite(m)}>
                            <LuSwords /> {t('achat.invite')}
                          </button>
                        )}
                        {m.userId && (
                          <button role="menuitem" onClick={() => navigate(`/profile/${m.userId}`)}>
                            <LuUser /> {t('achat.profile')}
                          </button>
                        )}
                        {pinBtn(m)}
                        {chief && m.userId && (
                          <button role="menuitem" onClick={() => openHistory({ kind: 'all', user: { id: m.userId!, name: m.name } })}>
                            <LuMessagesSquare /> {t('achat.userMsgs')}
                          </button>
                        )}
                        {mod && (
                          <button role="menuitem" className="achat-menu-bad" onClick={() => modHide(m)}>
                            <LuEyeOff /> {t('achat.hide')}
                          </button>
                        )}
                        <button role="menuitem" className="achat-menu-bad" disabled={reported.has(m.id)} onClick={() => report(m)}>
                          <LuTriangleAlert /> {t(reported.has(m.id) ? 'achat.reportedOne' : 'achat.report')}
                        </button>
                      </div>
                    )}
                  </div>
                  {inviteBtn}
                </div>
              </div>
            </Fragment>
          );
        });
  }, [msgs, pins, reported, chief, menu, menuUp, me, canWrite, editing, mod, clock, inviting, sent?.to, t]);
  const status = typers.length === 0 ? null
    : typers.length === 1 ? t('achat.typing1', { a: typers[0].name })
    : typers.length === 2 ? t('achat.typing2', { a: typers[0].name, b: typers[1].name })
    : t('achat.typingN', { n: typers.length });

  return (
    <div className="page page-achat" ref={page}>
      {top &&
        createPortal(
          <button type="button" className="achat-topbar" onClick={() => setRules((v) => !v)} aria-expanded={rules}>
            <h1>
              {t('achat.title')} <LuInfo aria-hidden="true" />
            </h1>
            {status ? (
              <span className="achat-status is-typing">
                <span>{status}</span>
                <i className="achat-dots" aria-hidden="true"><i /><i /><i /></i>
              </span>
            ) : (
              online > 0 && (
                <span className="achat-status">
                  <span className="dot dot-on" /> <span>{t('achat.online', { n: online })}</span>
                </span>
              )
            )}
          </button>,
          top,
        )}

      {chief && (
        <div className="achat-mods">
          <button type="button" onClick={() => openHistory({ kind: 'all' })}>
            <LuHistory aria-hidden="true" /> {t('achat.history')}
          </button>
          <button
            type="button"
            onClick={() => {
              setNewReports(0);
              openHistory({ kind: 'reported' });
            }}
          >
            <LuTriangleAlert aria-hidden="true" /> {t('achat.reports')}
            {newReports > 0 && <b>{newReports > 99 ? '99+' : newReports}</b>}
          </button>
        </div>
      )}
      <ArenaPins pins={pins} canUnpin={chief} onUnpin={(m) => pin(m, false)} onGo={goTo} />

      {!rules && notice && (
        <div className="achat-notice">
          <LuInfo aria-hidden="true" />
          <span>{t('achat.notice')}</span>
          <button
            type="button"
            className="achat-notice-x"
            aria-label={t('common.close')}
            onClick={() => {
              writeString(NOTICE_KEY, '1');
              setNotice(false);
            }}
          >
            <LuX />
          </button>
        </div>
      )}
      {rules && (
        <div className="achat-rules">
          <b>{t('achat.rulesTitle')}</b>
          <ul>
            <li>{t('achat.rule1')}</li>
            <li>{t('achat.rule2')}</li>
            <li>{t('achat.rule3')}</li>
            <li>{t('achat.rule4')}</li>
            <li>{t('achat.rule5')}</li>
          </ul>
          <span className="muted">{t('achat.reportNote')}</span>
        </div>
      )}

      <div className="achat-list" ref={list} role="log" aria-live="polite">
        <div className="achat-list-in" ref={inner}>
          {loaded && rows.length === 0 && <div className="achat-sys">{t('achat.empty')}</div>}
          {rows}
        </div>
      </div>

      <div className="achat-compose" ref={compose}>
        {(answers.length > 0 || behind !== null) && (
          <div className="achat-jump">
            {answers.length > 0 && (
              <button type="button" className="achat-down achat-at" onMouseDown={keep} onClick={toAnswer} aria-label={t('achat.toAnswer', { n: answers.length })}>
                <LuAtSign aria-hidden="true" />
                <b>{answers.length > 99 ? '99+' : answers.length}</b>
              </button>
            )}
            {behind !== null && (
              <button type="button" className="achat-down" onMouseDown={keep} onClick={toNewest} aria-label={t('achat.toNew')}>
                {behind > 0 && <b>{behind > 99 ? '99+' : behind}</b>}
                <LuChevronDown aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        {sent && (
          <div className="achat-replying achat-wait" role="status">
            <LuSwords aria-hidden="true" />
            <span>{t('lobby.waitingFor', { name: sent.name, n: left })}</span>
            <button type="button" className="achat-wait-x" onMouseDown={keep} onClick={withdraw}>
              {t('lobby.withdraw')}
            </button>
          </div>
        )}
        {editing && (
          <div className="achat-replying">
            <LuPencil aria-hidden="true" />
            <span>
              <b>{t('achat.editing')}</b> {editing.body}
            </span>
            <button className="icon-btn" onMouseDown={keep} onClick={stopEdit} aria-label={t('common.close')}>
              <LuX />
            </button>
          </div>
        )}
        {reply && (
          <div className="achat-replying">
            <LuCornerUpLeft aria-hidden="true" />
            <span>
              <b>{reply.name}</b> {reply.body}
            </span>
            <button className="icon-btn" onMouseDown={keep} onClick={() => setReply(null)} aria-label={t('common.close')}>
              <LuX />
            </button>
          </div>
        )}
        {!game && emoji && (
          <div className="achat-quick">
            {QUICK_TEXT.map((k) => (
              <button key={k} type="button" onMouseDown={keep} onClick={() => setText((s) => `${s}${s && !s.endsWith(' ') ? ' ' : ''}${t(k)}`.slice(0, max))}>
                {t(k)}
              </button>
            ))}
          </div>
        )}
        {!game && emoji && (
          <div className="achat-emoji">
            {QUICK.map((e) => (
              <button key={e} type="button" onMouseDown={keep} onClick={() => setText((s) => (s + e).slice(0, max))}>
                {e}
              </button>
            ))}
          </div>
        )}
        {canWrite && blocked && (
          <div key={shake} className="achat-blocked" role="alert">
            <LuTriangleAlert className="achat-blocked-ico" aria-hidden="true" />
            <span>
              <b>{t('achat.blocked')}</b> {blocked}
            </span>
          </div>
        )}
        {canWrite ? (
          <form
            className={`achat-input ${long ? 'achat-input-long' : ''} ${blocked ? 'is-blocked' : ''}`}
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <button type="button" className="achat-emoji-btn" onMouseDown={keep} onClick={() => {
                if (!game) return setEmoji((v) => !v);
                setKbPage(kbOpen && kbPage === 'emoji' ? 'abc' : 'emoji');
                input.current?.focus();
              }} aria-label="Emoji">
              {game && kbOpen && kbPage === 'emoji' ? <LuKeyboard /> : <LuSmile />}
            </button>
            {long ? (
              <textarea
                ref={input}
                rows={1}
                onFocus={onFocus}
                onBlur={onBlur}
                value={text}
                maxLength={max}
                onChange={(e) => {
                  setText(e.target.value);
                  if (blocked) setBlocked(null);
                }}
                placeholder={wait > 0 ? t('achat.wait', { n: Math.ceil(wait / 1000) }) : t('achat.placeholder')}
                inputMode={game ? 'none' : 'text'}
                onSelect={lookCaret}
                autoComplete="off"
              />
            ) : (
              <input
                ref={input}
                onFocus={onFocus}
                onBlur={onBlur}
                value={text}
                maxLength={MAX_LEN}
                onChange={(e) => {
                  setText(e.target.value);
                  if (blocked) setBlocked(null);
                  writing(e.target.value);
                }}
                placeholder={wait > 0 ? t('achat.wait', { n: Math.ceil(wait / 1000) }) : t('achat.placeholder')}
                enterKeyHint="send"
                inputMode={game ? 'none' : 'text'}
                onSelect={lookCaret}
                autoComplete="off"
              />
            )}
            <button type="submit" className="achat-send" onMouseDown={keep} disabled={!canSend} aria-label={editing ? t('common.save') : t('achat.send')}>
              {editing ? <LuCheck /> : wait > 0 ? <span className="achat-send-n">{Math.ceil(wait / 1000)}</span> : <LuSend />}
            </button>
          </form>
        ) : (
          <div className="achat-input achat-input-off">{t('achat.signIn')}</div>
        )}
      </div>

      {canWrite && game && (
        <GameKeyboard
          open={kbOpen}
          page={kbPage}
          setPage={setKbPage}
          capital={capital}
          canSend={canSend}
          saving={!!editing}
          onLine={long ? () => edit((v, from, to) => insertAt(v, from, to, '\n', max)) : undefined}
          phrases={QUICK_TEXT.map((k) => t(k))}
          onText={(x) => edit((v, from, to) => insertAt(v, from, to, x, max))}
          onPhrase={(x) => edit((v, from, to) => insertAt(v, from, to, from > 0 && v[from - 1] !== ' ' ? ` ${x}` : x, max))}
          onBack={() => edit(eraseAt)}
          onSend={() => void send()}
          onHide={() => input.current?.blur()}
        />
      )}
      {history && <ChatHistory
          start={history} onClose={() => {
            setHistory(null);
            void chatMod().then((r) => r && setNewReports(r.reported));
          }}
        />}
    </div>
  );
}
