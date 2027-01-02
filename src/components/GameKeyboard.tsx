/**
 * DAMEO's own keyboard for the Arena chat. It is part of the page, so it slides up together with the
 * messages; the phone's keyboard resizes the whole Mini App in one jump. Keys work on touch-down.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { LuArrowBigUp, LuCheck, LuChevronDown, LuCornerDownLeft, LuDelete, LuSend, LuSmartphone } from 'react-icons/lu';
import { useI18n } from '../i18n/index.tsx';
import { EMOJI, LAYOUT, type KbPage, type Key } from '../services/gameKeys.ts';
import { haptic } from '../services/telegram.ts';

interface Props {
  open: boolean;
  page: KbPage;
  setPage: (p: KbPage) => void;
  /** the next letter starts a sentence */
  capital: boolean;
  canSend: boolean;
  /** a message is being edited: the send key saves it */
  saving: boolean;
  phrases: string[];
  /** a new line, for the accounts that may write long messages */
  onLine?: () => void;
  onText: (s: string) => void;
  onPhrase: (s: string) => void;
  onBack: () => void;
  onSend: () => void;
  onPhone: () => void;
  onHide: () => void;
}

const LABEL: Record<string, string> = { '#sym': '?123', '#abc': 'ABC', '#cyr': 'АБВ', '#emoji': '😊' };

export function GameKeyboard(p: Props) {
  const { t } = useI18n();
  /** 0 small letters, 1 one capital, 2 capitals until turned off */
  const [shift, setShift] = useState(0);
  useEffect(() => setShift((s) => (s === 2 ? 2 : p.capital ? 1 : 0)), [p.capital]);
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  const shiftAt = useRef(0);
  const rep = useRef(0);
  const stop = () => {
    window.clearTimeout(rep.current);
    if (pop.current) pop.current.style.opacity = '0';
  };
  useEffect(() => stop, []);

  const press = (k: string, held: boolean) => {
    haptic('move');
    if (k === '#shift') {
      const twice = Date.now() - shiftAt.current < 320;
      shiftAt.current = Date.now();
      setShift((s) => (twice ? 2 : s ? 0 : 1));
    } else if (k === '#back') {
      p.onBack();
      if (!held) return;
      const again = () => {
        p.onBack();
        rep.current = window.setTimeout(again, 55);
      };
      rep.current = window.setTimeout(again, 380);
    } else if (k === '#send') p.onSend();
    else if (k[0] === '#' && k.length > 1) p.setPage(k.slice(1) as KbPage);
    else {
      p.onText(shift && p.page !== 'emoji' ? k[0].toUpperCase() + k.slice(1) : k);
      if (shift === 1) setShift(0);
    }
  };
  /** the always-current handler for the memoised keys */
  const now = useRef(press);
  now.current = press;

  const down = (e: any) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-k]');
    if (!b || e.button > 0) return;
    stop();
    const k = b.dataset.k!;
    // the pressed letter shows above the finger
    if (pop.current && box.current && !(k[0] === '#' && k.length > 1) && k !== ' ') {
      const r = b.getBoundingClientRect();
      const o = box.current.getBoundingClientRect();
      pop.current.textContent = b.textContent;
      pop.current.style.transform = `translate(${Math.max(4, Math.min(o.width - 52, r.left - o.left + r.width / 2 - 24))}px, ${r.top - o.top - 54}px)`;
      pop.current.style.opacity = '1';
    }
    now.current(k, true);
  };
  /** screen readers press with a click only */
  const click = (e: any) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-k]');
    if (b && e.detail === 0) now.current(b.dataset.k!, false);
  };

  const up = shift > 0;
  const keys = useMemo(() => {
    if (p.page === 'emoji') return null;
    const one = (key: Key) => {
      const { k, w = 1 } = typeof key === 'string' ? { k: key } : key;
      const act = k[0] === '#' && k.length > 1;
      const letter = up ? k[0].toUpperCase() + k.slice(1) : k;
      const name = k === '#back' ? t('gk.back') : k === '#shift' ? t('gk.shift') : k === '#send' ? t('achat.send') : k === ' ' ? t('gk.space') : undefined;
      return (
        <button
          key={k}
          type="button"
          tabIndex={-1}
          data-k={k}
          aria-label={name}
          className={`gk-key ${act ? 'gk-act' : ''} ${k === '#send' ? `gk-send ${p.canSend ? '' : 'is-off'}` : ''} ${k === '#shift' && shift ? (shift === 2 ? 'is-on is-lock' : 'is-on') : ''}`}
          style={{ flexGrow: w }}
        >
          {k === '#back' ? <LuDelete /> : k === '#shift' ? <LuArrowBigUp /> : k === '#send' ? (p.saving ? <LuCheck /> : <LuSend />) : k === ' ' ? <i>DAMEO</i> : act ? LABEL[k] : letter}
        </button>
      );
    };
    return LAYOUT[p.page].map((row, i) => (
      <div className="gk-row" key={`${p.page}${i}`}>
        {row.map(one)}
      </div>
    ));
  }, [p.page, shift, up, p.canSend, p.saving, t]);

  return (
    <div
      ref={box}
      className={`gk ${p.open ? 'is-open' : ''}`}
      role="group"
      aria-label={t('gk.title')}
      aria-hidden={!p.open}
      onMouseDown={(e: any) => e.preventDefault()}
      onContextMenu={(e: any) => e.preventDefault()}
    >
      <div className="gk-strip">
        <div className="gk-phrases">
          {p.phrases.map((s) => (
            <button key={s} type="button" tabIndex={-1} onClick={() => p.onPhrase(s)}>
              {s}
            </button>
          ))}
        </div>
        {p.onLine && (
          <button type="button" className="gk-tool" tabIndex={-1} onClick={p.onLine} aria-label={t('gk.line')}>
            <LuCornerDownLeft />
          </button>
        )}
        <button type="button" className="gk-tool" tabIndex={-1} onClick={p.onPhone} aria-label={t('gk.phone')}>
          <LuSmartphone />
        </button>
        <button type="button" className="gk-tool" tabIndex={-1} onClick={p.onHide} aria-label={t('gk.hide')}>
          <LuChevronDown />
        </button>
      </div>
      {p.page === 'emoji' ? (
        <div className="gk-keys gk-emoji">
          <div className="gk-emoji-grid">
            {EMOJI.map((e) => (
              <button key={e} type="button" tabIndex={-1} onClick={() => now.current(e, false)}>
                {e}
              </button>
            ))}
          </div>
          <div className="gk-row" onPointerDown={down} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop} onClick={click}>
            <button type="button" tabIndex={-1} data-k="#abc" className="gk-key gk-act" style={{ flexGrow: 1.6 }}>ABC</button>
            <button type="button" tabIndex={-1} data-k=" " className="gk-key" style={{ flexGrow: 5 }} aria-label={t('gk.space')}><i>DAMEO</i></button>
            <button type="button" tabIndex={-1} data-k="#back" className="gk-key gk-act" style={{ flexGrow: 1.5 }} aria-label={t('gk.back')}><LuDelete /></button>
            <button type="button" tabIndex={-1} data-k="#send" className={`gk-key gk-act gk-send ${p.canSend ? '' : 'is-off'}`} style={{ flexGrow: 1.8 }} aria-label={t('achat.send')}>{p.saving ? <LuCheck /> : <LuSend />}</button>
          </div>
        </div>
      ) : (
        <div className="gk-keys" onPointerDown={down} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop} onClick={click}>
          {keys}
        </div>
      )}
      <span ref={pop} className="gk-pop" aria-hidden="true" />
    </div>
  );
}
