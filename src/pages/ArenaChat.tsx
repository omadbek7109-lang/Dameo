import { WeekKing } from '../components/WeekKing.tsx';
import { useEffect, useRef, useState } from 'react';
import { LuCornerUpLeft, LuEyeOff, LuInfo, LuEllipsisVertical, LuSend, LuShieldCheck, LuSmile, LuSwords, LuTrash2, LuTriangleAlert, LuUser, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { BadgeArt, PassFrame, useWorn } from '../components/PassArt.tsx';
import { useToast } from '../components/Toast.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { isBlockedText } from '../services/chatFilter.ts';
import { haptic } from '../services/telegram.ts';
import { levelOf } from '../services/levels.ts';
import {
  MAX_LEN, SLOW_MS, deleteMessage, hasCardNumber, hasLink, hasUrl, hideMessage, inviteOpen, loadRecent, mergeMessages, myLimit, onChat, onlineCount, reportMessage, reportedIds, sendMessage,
  type ArenaMsg, type SendError,
} from '../services/arenaChat.ts';
import { adminMe } from '../services/admin.ts';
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
  const [hidden, setHidden] = useState<Set<string>>(() => reportedIds());
  const [text, setText] = useState('');
  /** why the last message could not be sent (red notice above the input); cleared when the text changes */
  const [blocked, setBlocked] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [reply, setReply] = useState<ArenaMsg | null>(null);
  const [menu, setMenuId] = useState<string | null>(null);
  const [menuUp, setMenuUp] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [rules, setRules] = useState(false);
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

  // the last messages, then live ones (+ a slow poll for anything missed, and on coming back to the app)
  const lastId = useRef(0);
  useEffect(() => {
    let alive = true;
    const pull = async () => {
      const more = await loadRecent(lastId.current).catch(() => null);
      if (!alive || !more) return;
      setLoaded(true);
      if (more.length) {
        lastId.current = Math.max(lastId.current, ...more.map((m) => Number(m.id)));
        setMsgs((l) => mergeMessages(l, more));
      }
    };
    void pull();
    const sub = onChat(
      (m) => {
        lastId.current = Math.max(lastId.current, Number(m.id));
        setMsgs((l) => mergeMessages(l, [m]));
      },
      (id) => setMsgs((l) => l.filter((x) => x.id !== id)),
      (open) => open && void pull(),
      (rc) => setMsgs((l) => l.map((x) => (x.invite?.code === rc ? { ...x, invite: { ...x.invite, open: false } } : x))),
    );
    const poll = window.setInterval(() => document.visibilityState === 'visible' && void pull(), 20_000);
    const vis = () => document.visibilityState === 'visible' && void pull();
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
    return () => {
      alive = false;
      sub.close();
      window.clearInterval(poll);
      window.clearInterval(onT);
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);

  // keep the newest message in view (only if the reader is already near the bottom of the list)
  const atBottom = useRef(true);
  useEffect(() => {
    const el = list.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [msgs.length]);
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

  // typing mode: while the keyboard is open the tab bar, the title and the notice step aside and the input
  // sits right above the keyboard (Android shrinks the page; iOS / Telegram only the visual viewport → --kb)
  const [typing, setTyping] = useState(false);
  const blurT = useRef(0);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('achat-typing', typing);
    const vv = window.visualViewport;
    const fit = () => {
      const kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      root.style.setProperty('--kb', `${Math.round(kb)}px`);
      if (list.current && atBottom.current) requestAnimationFrame(() => list.current && (list.current.scrollTop = list.current.scrollHeight));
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
    setTyping(true);
  };
  const onBlur = () => {
    window.clearTimeout(blurT.current);
    blurT.current = window.setTimeout(() => setTyping(false), 180);
  };
  /** buttons near the input keep the keyboard open (like in messengers) */
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();

  // the long-message box grows with its text (CSS limits it)
  useEffect(() => {
    const el = input.current;
    if (!long || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text, long]);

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
      setMenuUp(r.bottom + 170 > l.bottom);
    }
    setMenuId(id);
  };

  const errText = (e: SendError): string =>
    e === 'link' ? t('achat.noLinks') : e === 'card' ? t('achat.noCards') : e === 'duplicate' ? t('achat.dup') : e === 'muted' ? t('achat.muted')
      : e === 'restricted' ? t('achat.restricted') : t('achat.failed');
  const send = async () => {
    const body = text.trim();
    if (!body || !me || sending) return;
    if (Date.now() - lastSent.current < SLOW_MS) {
      setWait(SLOW_MS - (Date.now() - lastSent.current));
      return;
    }
    // nothing that breaks the rules leaves the phone: card numbers, links, swear words / insults / begging / ads
    const why = hasCardNumber(body) ? t('achat.noCards') : !owner && (long ? hasUrl(body) : hasLink(body)) ? t('achat.noLinks') : isBlockedText(body) ? t('achat.blockedWhy') : null;
    if (why) {
      setBlocked(why);
      setShake((n) => n + 1);
      haptic('error');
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
      setBlocked(errText(r.error));
      setShake((n) => n + 1);
      haptic('error');
      return;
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

  const joinRoom = (m: ArenaMsg) => {
    setMenu(null);
    if (m.invite) navigate(`/event/room?code=${m.invite.code}`);
  };
  const report = (m: ArenaMsg) => {
    setMenu(null);
    void reportMessage(m.id);
    setHidden(reportedIds());
    toast('info', t('achat.reported'));
  };
  const modHide = (m: ArenaMsg) => {
    setMenu(null);
    hideMessage(m.id, 'Arena chat: moderator').then(
      () => setMsgs((l) => l.filter((x) => x.id !== m.id)),
      () => toast('error', t('achat.failed')),
    );
  };

  const shown = msgs.filter((m) => !hidden.has(m.id));
  const canWrite = signedIn && !!me;

  return (
    <div className="page page-achat">
      <div className="achat-head">
        <h1 className="achat-title">{t('achat.title')}</h1>
        {online > 0 ? (
          <span className="achat-online">
            <span className="dot dot-on" /> {t('achat.online', { n: online })}
          </span>
        ) : (
          <span />
        )}
        <button className="icon-btn achat-info" onClick={() => setRules((v) => !v)} aria-label={t('achat.rulesTitle')} aria-expanded={rules}>
          <LuInfo />
        </button>
      </div>

      {!rules && (
        <div className="achat-notice">
          <LuInfo aria-hidden="true" />
          <span>{t('achat.notice')}</span>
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
        {loaded && shown.length === 0 && <div className="achat-sys">{t('achat.empty')}</div>}
        {shown.map((m) => {
          const mine = !!me && m.userId === me.id;
          const lv = levelOf(m.rating).level;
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
              <div key={m.id} className={`achat-row achat-mine ${menu === m.id ? 'achat-row-menu' : ''}`}>
                <span className="achat-time">{hhmm(m.at)}</span>
                <button
                  className="achat-more"
                  aria-label={t('achat.actions')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenu(menu === m.id ? null : m.id, e.currentTarget.parentElement);
                  }}
                >
                  <LuEllipsisVertical />
                </button>
                {menu === m.id && (
                  <div className={`achat-menu achat-menu-mine ${menuUp ? 'achat-menu-up' : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
                    <button
                      role="menuitem"
                      className="achat-menu-bad"
                      onClick={() => {
                        setMenu(null);
                        void deleteMessage(m.id).then((ok) => {
                          if (ok) {
                            setMsgs((l) => l.filter((x) => x.id !== m.id));
                            toast('info', t('achat.deleted'));
                          } else toast('error', t('achat.failed'));
                        });
                      }}
                    >
                      <LuTrash2 /> {t('achat.delete')}
                    </button>
                  </div>
                )}
                <div className="achat-bubble achat-bubble-mine">
                  {m.replyTo && (
                    <span className="achat-quote">
                      <b>@{m.replyTo.name}</b> {m.replyTo.body}
                    </span>
                  )}
                  {m.body}
                </div>
                {inviteBtn}
              </div>
            );
          return (
            <div key={m.id} className={`achat-row ${menu === m.id ? 'achat-row-menu' : ''}`}>
              <button className="achat-av" onClick={() => m.userId && navigate(`/profile/${m.userId}`)} aria-label={m.name}>
                <ChatAvatar m={m} size={34} />
              </button>
              <div className="achat-main">
                <div className="achat-meta">
                  <span className="achat-name">{m.name}</span>
                  <WeekKing userId={m.userId} />
                  {m.mod ? (
                    <span className="achat-lv achat-lv-mod">
                      <LuShieldCheck aria-hidden="true" /> {t('achat.moderator')}
                    </span>
                  ) : (
                    <span className="achat-lv">LV {lv}</span>
                  )}
                  <ChatBadge userId={m.userId} />
                  <span className="achat-time">{hhmm(m.at)}</span>
                </div>
                <div className="achat-bubble-wrap">
                  <div
                    className="achat-bubble"
                    onContextMenu={(e: { preventDefault: () => void; currentTarget: Element }) => {
                      e.preventDefault();
                      setMenu(m.id, e.currentTarget);
                    }}
                  >
                    {m.replyTo && (
                      <span className={`achat-quote ${me && m.replyTo.name === me.username ? 'achat-quote-me' : ''}`}>
                        <b>@{m.replyTo.name}</b> {m.replyTo.body}
                      </span>
                    )}
                    {m.body}
                  </div>
                  <button
                    className="achat-more"
                    aria-label={t('achat.actions')}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenu(menu === m.id ? null : m.id, e.currentTarget.parentElement);
                    }}
                  >
                    <LuEllipsisVertical />
                  </button>
                  {menu === m.id && (
                    <div className={`achat-menu ${menuUp ? 'achat-menu-up' : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
                      <button
                        role="menuitem"
                        onClick={() => {
                          setReply(m);
                          setMenu(null);
                          input.current?.focus();
                        }}
                      >
                        <LuCornerUpLeft /> {t('achat.reply')}
                      </button>
                      {m.userId && (
                        <button role="menuitem" onClick={() => navigate(`/profile/${m.userId}`)}>
                          <LuUser /> {t('achat.profile')}
                        </button>
                      )}
                      {mod && (
                        <button role="menuitem" className="achat-menu-bad" onClick={() => modHide(m)}>
                          <LuEyeOff /> {t('achat.hide')}
                        </button>
                      )}
                      <button role="menuitem" className="achat-menu-bad" onClick={() => report(m)}>
                        <LuTriangleAlert /> {t('achat.report')}
                      </button>
                    </div>
                  )}
                </div>
                {inviteBtn}
              </div>
            </div>
          );
        })}
      </div>

      <div className="achat-compose">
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
        {emoji && (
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
            <button type="button" className="achat-emoji-btn" onMouseDown={keep} onClick={() => setEmoji((v) => !v)} aria-label="Emoji">
              <LuSmile />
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
                }}
                placeholder={wait > 0 ? t('achat.wait', { n: Math.ceil(wait / 1000) }) : t('achat.placeholder')}
                enterKeyHint="send"
              />
            )}
            <button type="submit" className="achat-send" onMouseDown={keep} disabled={!text.trim() || wait > 0 || sending} aria-label={t('achat.send')}>
              {wait > 0 ? <span className="achat-send-n">{Math.ceil(wait / 1000)}</span> : <LuSend />}
            </button>
          </form>
        ) : (
          <div className="achat-input achat-input-off">{t('achat.signIn')}</div>
        )}
      </div>
    </div>
  );
}
