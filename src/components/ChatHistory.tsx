/** Moderators: every Arena chat message, also the removed ones (who removed it, the text before an edit, reports). */
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.tsx';
import { LuEyeOff, LuLoader, LuSearch, LuTriangleAlert, LuX } from 'react-icons/lu';
import { useI18n } from '../i18n/index.tsx';
import { HISTORY_PAGE, hideMessage, loadHistory, reportsLooked, type HistoryKind, type HistoryMsg } from '../services/arenaChat.ts';
import { Avatar } from './Avatar.tsx';
import { Modal } from './Modal.tsx';
import { useToast } from './Toast.tsx';

export interface HistoryOpen {
  kind: HistoryKind;
  /** only this player's messages */
  user?: { id: string; name: string };
}

const KINDS = [['all', 'achat.hAll'], ['reported', 'achat.reports'], ['hidden', 'achat.hHidden']] as const;

export function ChatHistory({ start, onClose }: { start: HistoryOpen; onClose: () => void }) {
  const { t, dateTime } = useI18n();
  const { toast } = useToast();
  const { me } = useAuth();
  /** the message whose "hide" was tapped once */
  const [sure, setSure] = useState<string | null>(null);
  const [kind, setKind] = useState<HistoryKind>(start.kind);
  const [user, setUser] = useState(start.user ?? null);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<HistoryMsg[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** only the newest request may fill the list */
  const turn = useRef(0);

  useEffect(() => {
    const id = window.setTimeout(() => setQuery(text.trim()), 400);
    return () => window.clearTimeout(id);
  }, [text]);

  const load = async (before: string | null) => {
    const mine = ++turn.current;
    setBusy(true);
    setFailed(false);
    if (!before) setRows(null);
    try {
      const page = await loadHistory({ before, kind, userId: user?.id, query });
      if (mine !== turn.current) return;
      setRows((l) => (before && l ? [...l, ...page] : page));
      setMore(page.length === HISTORY_PAGE);
      if (kind === 'reported') reportsLooked();
    } catch {
      if (mine === turn.current) setFailed(true);
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  };
  useEffect(() => {
    void load(null);
    return () => void turn.current++;
  }, [kind, user?.id, query]);

  const hide = (m: HistoryMsg) => {
    if (sure !== m.id) return setSure(m.id);
    setSure(null);
    hideMessage(m.id, 'Arena chat: moderator').then(
      () => setRows((l) => l && l.map((x) => (x.id === m.id ? { ...x, hidden: true, why: 'mod' as const, hiddenBy: me?.username ?? null } : x))),
      () => toast('error', t('achat.failed')),
    );
  };

  const why = (m: HistoryMsg) =>
    m.why === 'author' ? t('achat.whyAuthor') : m.why === 'mod' ? t('achat.whyMod', { n: m.hiddenBy ?? '?' }) : m.why === 'reports' ? t('achat.whyReports') : t('achat.whyNone');

  return (
    <Modal open onClose={onClose} title={t('achat.history')} wide>
      <div className="chist">
        <label className="chist-search">
          <LuSearch aria-hidden="true" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('achat.hSearch')} maxLength={60} autoComplete="off" enterKeyHint="search" />
        </label>
        <div className="chist-tabs">
          {KINDS.map(([k, label]) => (
            <button key={k} type="button" className={k === kind ? 'is-on' : ''} aria-pressed={k === kind} onClick={() => setKind(k)}>
              {t(label)}
            </button>
          ))}
        </div>
        {user && (
          <button type="button" className="chist-user" onClick={() => setUser(null)}>
            {user.name} <LuX aria-hidden="true" />
          </button>
        )}
        {failed ? (
          <p className="chist-empty">{t('achat.failed')}</p>
        ) : !rows ? (
          <p className="chist-empty"><LuLoader className="spin" /></p>
        ) : rows.length === 0 ? (
          <p className="chist-empty">{t('achat.hEmpty')}</p>
        ) : (
          <ul className="chist-list">
            {rows.map((m) => (
              <li key={m.id} className={m.hidden ? 'is-hidden' : ''}>
                <div className="chist-head">
                  <button type="button" className="chist-who" onClick={() => m.userId && setUser({ id: m.userId, name: m.name })}>
                    <Avatar name={m.name} seed={m.avatar} size={28} />
                    <b>{m.name}</b>
                  </button>
                  <time>{dateTime(m.at)}</time>
                </div>
                {m.replyTo && <span className="chist-quote"><b>{m.replyTo.name}</b> {m.replyTo.body}</span>}
                <p>{m.body}</p>
                {m.firstBody && <p className="chist-first"><b>{t('achat.hBefore')}</b> {m.firstBody}</p>}
                {(m.hidden || m.reports > 0) && (
                  <div className="chist-marks">
                    {m.hidden && <span><LuEyeOff aria-hidden="true" /> {why(m)}</span>}
                    {m.reports > 0 && <span className="is-bad"><LuTriangleAlert aria-hidden="true" /> {t('achat.hReports', { n: m.reports })}</span>}
                  </div>
                )}
                {!m.hidden && (
                  <button type="button" className={`chist-hide ${sure === m.id ? 'is-sure' : ''}`} onClick={() => hide(m)}>
                    <LuEyeOff aria-hidden="true" /> {t(sure === m.id ? 'achat.hideSure' : 'achat.hide')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {rows && more && !failed && (
          <button type="button" className="btn btn-secondary btn-block" disabled={busy} onClick={() => void load(rows[rows.length - 1].id)}>
            {busy && <LuLoader className="spin" />} {t('achat.hMore')}
          </button>
        )}
      </div>
    </Modal>
  );
}
