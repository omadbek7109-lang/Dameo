import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n/index.tsx';
import { navigate, setLeaveGuard } from '../router.tsx';
import { haptic, tg } from '../services/telegram.ts';

/**
 * "O'yinni tark etasizmi?" for the Event games (owner, 31 Dec 2026: one wrong tap on the back arrow ended the game).
 * While `active`, every way to another page asks first — the arrow, the logo, the menu, the balance — and Telegram itself
 * asks before its own "Close" button shuts the app. A finished game is left without questions.
 */
export function LeaveGuard({ active, text }: { active: boolean; text: string }) {
  const { t } = useI18n();
  const [to, setTo] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    setLeaveGuard((target) => {
      haptic('move');
      setTo(target);
    });
    try {
      tg?.enableClosingConfirmation?.();
    } catch {
      /* older clients */
    }
    return () => {
      setLeaveGuard(null);
      setTo(null); // the game ended while the question was open
      try {
        tg?.disableClosingConfirmation?.();
      } catch {
        /* older clients */
      }
    };
  }, [active]);
  useEffect(() => {
    if (to === null) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setTo(null);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [to]);

  if (!active || to === null) return null;
  return createPortal(
    <div className="lvg" onClick={() => setTo(null)}>
      <div role="alertdialog" aria-modal="true" aria-label={t('lv.title')} onClick={(e) => e.stopPropagation()}>
        <h2>{t('lv.title')}</h2>
        <p>{text}</p>
        <button type="button" className="lvg-stay" autoFocus onClick={() => setTo(null)}>
          {t('lv.stay')}
        </button>
        <button
          type="button"
          className="lvg-go"
          onClick={() => {
            setLeaveGuard(null);
            navigate(to);
          }}
        >
          {t('lv.go')}
        </button>
      </div>
    </div>,
    document.body,
  );
}
