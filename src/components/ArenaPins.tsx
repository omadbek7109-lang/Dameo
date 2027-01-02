/**
 * Pinned messages of the Arena chat, under the header like in Telegram: a tap goes to the message and the next tap to
 * the pin before it. A message that is not loaded any more (older than the list) opens right here.
 * Moderators take a pin off with ✕; players only close the bar for themselves (a new pin opens it again).
 */
import { useEffect, useState } from 'react';
import { LuPin, LuX } from 'react-icons/lu';
import { useI18n } from '../i18n/index.tsx';
import { closePins, closedPins, type ArenaMsg } from '../services/arenaChat.ts';

interface Props {
  /** the newest pin first */
  pins: ArenaMsg[];
  canUnpin: boolean;
  onUnpin: (m: ArenaMsg) => void;
  /** false = the message is not in the list */
  onGo: (id: string) => boolean;
}

export function ArenaPins({ pins, canUnpin, onUnpin, onGo }: Props) {
  const { t } = useI18n();
  const [closed, setClosed] = useState(closedPins);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  const list = canUnpin ? pins : pins.filter((m) => !closed.includes(m.id));
  const first = list[0]?.id;
  useEffect(() => {
    setAt(0);
    setOpen(false);
    setAsk(false);
  }, [first, list.length]);
  const i = Math.min(at, list.length - 1);
  const m = list[i];
  if (!m) return null;
  const next = () => {
    setOpen(false);
    setAt((i + 1) % list.length);
  };
  const tap = () => {
    if (open) return next();
    if (onGo(m.id)) next();
    else setOpen(true);
  };
  return (
    <div className={`achat-pin ${open ? 'is-open' : ''}`}>
      {list.length > 1 && (
        <span className="achat-pin-steps" aria-hidden="true">
          {/* the oldest pin is at the top, as in the chat itself */}
          {list.map((x, n) => <i key={x.id} className={n === list.length - 1 - i ? 'is-on' : ''} />)}
        </span>
      )}
      {ask ? (
        <>
          <span className="achat-pin-ask">{t('achat.unpinAsk')}</span>
          <button type="button" className="achat-pin-yes" onClick={() => (setAsk(false), onUnpin(m))}>{t('achat.yes')}</button>
          <button type="button" className="achat-pin-no" onClick={() => setAsk(false)}>{t('achat.no')}</button>
        </>
      ) : (
        <>
          <button type="button" className="achat-pin-main" onClick={tap} aria-expanded={open}>
            <b>
              <LuPin aria-hidden="true" /> {t('achat.pinTitle')}
              {list.length > 1 && ` ${list.length - i}/${list.length}`}
            </b>
            <span>
              {open && <strong>{m.name}: </strong>}
              {m.body}
            </span>
          </button>
          <button type="button" className="achat-pin-x" aria-label={t(canUnpin ? 'achat.unpin' : 'achat.pinHide')} onClick={() => (canUnpin ? setAsk(true) : setClosed(closePins(list.map((x) => x.id))))}>
            <LuX />
          </button>
        </>
      )}
    </div>
  );
}
