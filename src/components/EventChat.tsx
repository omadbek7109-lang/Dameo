import { useEffect, useMemo, useRef, useState } from 'react';
import { LuBan, LuBell, LuBellOff, LuFlag } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { hasCardNumber, hasLink } from '../services/arenaChat.ts';
import { isBlockedText } from '../services/chatFilter.ts';
import { roomChatSend, type OnlineCtx } from '../services/eventRoom.ts';
import { blockUser, chatErrorKey, type ChatMsg } from '../services/live.ts';
import { reportCreate } from '../services/shop.ts';
import { playSound } from '../services/sound.ts';
import { SbError } from '../services/supabase.ts';
import { useSettings } from '../settings/SettingsProvider.tsx';
import { ChatPanel } from './ChatPanel.tsx';
import { useToast } from './Toast.tsx';

/**
 * Chat with the opponent in an online Event game (migration 0079). A button in the game's header; a new message shows
 * for a few seconds under it, so nobody has to open the chat in the middle of a question.
 */
export function EventChat({ online }: { online: OnlineCtx }) {
  const { t } = useI18n();
  const { me } = useAuth();
  const { toast } = useToast();
  const { settings } = useSettings();
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState<ChatMsg | null>(null);
  const [blocked, setBlocked] = useState(false);
  // mute (this game only): the opponent's messages are dropped while it is on; tapping the red button turns it off
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const openRef = useRef(open);
  openRef.current = open;
  const myId = me?.id ?? null;
  const hidden = settings.chatHidden || blocked;

  useEffect(
    () =>
      online.room.on((ev, p) => {
        if (ev !== 'chat' || typeof p.b !== 'string' || typeof p.uid !== 'string') return;
        const mine = p.uid === myId;
        if (!mine && mutedRef.current) return;
        // an altered app could skip the word filter when sending: the same rules hold when a message arrives
        if (!mine && p.k !== 'emoji' && (isBlockedText(p.b) || hasLink(p.b) || hasCardNumber(p.b))) return;
        const m: ChatMsg = { id: Number(p.id), user_id: p.uid, kind: p.k === 'emoji' ? 'emoji' : 'text', body: p.b, created_at: '' };
        setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m]));
        if (!mine && !openRef.current) setPeek(m);
      }),
    [online, myId],
  );
  useEffect(() => {
    if (!peek) return;
    const id = window.setTimeout(() => setPeek(null), 4500);
    return () => window.clearTimeout(id);
  }, [peek]);
  const opp = useMemo(() => msgs.find((m) => m.user_id !== myId)?.user_id ?? null, [msgs, myId]);
  const names = useMemo(() => (opp ? { [opp]: online.oppName } : {}), [opp, online.oppName]);

  if (!myId || hidden) return null;
  return (
    <>
      <ChatPanel
        inlineButton
        title={t('ev.chat')}
        messages={msgs}
        myId={myId}
        names={names}
        open={open}
        setOpen={(v) => {
          setOpen(v);
          setPeek(null);
        }}
        canWrite
        onIncoming={() => playSound('notify')}
        onSend={async (kind, body) => {
          try {
            await roomChatSend(online.code, kind, body);
          } catch (e) {
            toast('error', t(chatErrorKey(e instanceof SbError ? e.message : '')));
            throw e;
          }
        }}
        headerExtra={
          <span className="chat-tools">
            {opp && (
              <>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('chat.block')}
                  onClick={async () => {
                    if (!window.confirm(t('chat.blockTitle', { name: online.oppName }))) return;
                    try {
                      await blockUser(opp, true);
                      setBlocked(true);
                      toast('success', t('chat.blocked'));
                    } catch {
                      toast('error', t('chat.err.generic'));
                    }
                  }}
                >
                  <LuBan />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('chat.report')}
                  onClick={async () => {
                    // the room's messages are kept for a day only, so the report carries his last ones
                    const said = msgs.filter((m) => m.user_id === opp).slice(-5).map((m) => `«${m.body}»`).join(' ');
                    try {
                      await reportCreate('chat', `Event chat (room ${online.code}): ${said}`.slice(0, 950), opp);
                      toast('success', t('report.sent'));
                    } catch {
                      toast('error', t('report.failed'));
                    }
                  }}
                >
                  <LuFlag />
                </button>
              </>
            )}
            <button
              type="button"
              className={`icon-btn ${muted ? 'chat-muted' : ''}`}
              aria-label={t(muted ? 'chat.unmute' : 'chat.mute')}
              aria-pressed={muted}
              onClick={() => {
                setMuted(!muted);
                setPeek(null);
                toast('info', t(muted ? 'chat.unmutedToast' : 'chat.mutedToast'));
              }}
            >
              {muted ? <LuBellOff /> : <LuBell />}
            </button>
          </span>
        }
      />
      {peek && !open && (
        <button type="button" className="ev-chat-peek" onClick={() => (setOpen(true), setPeek(null))}>
          <b>{online.oppName}</b> {peek.body}
        </button>
      )}
    </>
  );
}
