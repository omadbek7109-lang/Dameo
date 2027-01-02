import { isIceFire } from '../services/season.ts';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LuClock, LuLoader, LuPlus, LuShoppingCart, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { TICKET_PACKS, buyPack, useTickets, type TicketPack } from '../services/eventTickets.ts';
import { haptic, openTelegramUrl, tg } from '../services/telegram.ts';
import { useToast } from './Toast.tsx';

const som = (n: number) => `${n.toLocaleString('ru-RU').replace(/ /g, ' ')} so'm`;

export function TicketIcon({ size = 22 }: { size?: number }) {
  return <img className="tk-ico" src={isIceFire() ? 's3/ticket.webp' : 'event/ticket.webp'} alt="" width={size} height={Math.round(size * 0.78)} aria-hidden="true" />;
}

/** "🎟 100 +" counter — tap opens the ticket shop */
export function TicketPill({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();
  const n = useTickets();
  return (
    <button type="button" className="tk-pill" onClick={onClick} aria-label={t('tk.buy')}>
      <TicketIcon size={28} />
      <b>{n}</b>
      <span className="tk-pill-plus" aria-hidden="true">
        <LuPlus />
      </span>
    </button>
  );
}

/** full-screen dimmed layer, rendered on <body> so it sits above the header and the bottom bar */
export function Overlay({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return createPortal(
    <div className="tk-over" onClick={onClose}>
      {children}
    </div>,
    document.body,
  );
}

function useEsc(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
}

/**
 * two ways to pay: Stars (automatic, inside the app) or so'm through the @dameo_moderator ACCOUNT.
 * The app never shows a card number or the word "karta": the button only opens a chat with the moderator
 * with a prefilled order (what, price, order code, player id); payment details and confirmation happen there.
 * Stars: Telegram's payment sheet; the tickets come when the bot confirms the payment.
 */
const MODERATOR = 'dameo_moderator';
function PayStep({ title, order, busy, onPaid, onBack }: { title: string; order: string; busy: boolean; onPaid: () => void; onBack: () => void }) {
  const { t } = useI18n();
  const { me } = useAuth();
  const [code, setCode] = useState<string | null>(null);
  const toAdmin = () => {
    const c = code ?? String(1000 + Math.floor(Math.random() * 9000));
    setCode(c);
    const uid = tg?.initDataUnsafe?.user?.id;
    const text = t('tk.adminMsg', { o: order, c, id: `${uid ? String(uid) : '—'}${me?.username ? ` (@${me.username})` : ''}` });
    const url = `https://t.me/${MODERATOR}?text=${encodeURIComponent(text)}`;
    if (!openTelegramUrl(url)) window.open(url, '_blank', 'noopener');
  };
  return (
    <div className="tk-pay">
      <p className="tk-pay-title">{title}</p>
      <button type="button" className="tk-pay-btn" onClick={onPaid} disabled={busy}>
        {busy ? <LuLoader className="spin" /> : '⭐'} {t('tk.payStars')}
      </button>
      <button type="button" className="tk-pay-btn tk-pay-card" onClick={toAdmin}>
        💬 {t('tk.payAdmin')}
        <small>@{MODERATOR}</small>
      </button>
      {code && <p className="tk-code">{t('tk.adminSent', { c: code })}</p>}
      <button type="button" className="tk-later" onClick={onBack}>
        {t('tk.back')}
      </button>
    </div>
  );
}

/** ticket shop: 50 / 100 / 250 packs */
export function TicketShop({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { toast } = useToast();
  const n = useTickets();
  const [pick, setPick] = useState<TicketPack | null>(null);
  const [busy, setBusy] = useState(false);
  useEsc(open, onClose);
  useEffect(() => {
    if (!open) setPick(null);
  }, [open]);
  if (!open) return null;
  const paid = async () => {
    if (!pick || busy) return;
    setBusy(true);
    const r = await buyPack(pick.id, lang);
    setBusy(false);
    if (r.ok) {
      haptic('win');
      toast('success', t('tk.added', { n: pick.tickets }));
      setPick(null);
      onClose();
    } else if (r.error === 'pending') toast('info', t('tk.pending'));
    else if (r.error === 'no_telegram') toast('error', t('tk.onlyTg'));
    else if (r.error === 'failed') toast('error', t('tk.failed'));
  };
  return (
    <Overlay onClose={onClose}>
      <div className="tk-sheet" role="dialog" aria-modal="true" aria-label={t('tk.shopTitle')} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="tk-x" onClick={onClose} aria-label={t('common.close')}>
          <LuX />
        </button>
        <div className="tk-sheet-head">
          <h2>{t('tk.shopTitle')}</h2>
          <span className="tk-have">
            <TicketIcon /> {t('tk.have', { n })}
          </span>
        </div>
        {pick ? (
          <PayStep
            title={t('tk.packLine', { n: pick.tickets, p: som(pick.som), s: pick.stars })}
            order={t('tk.orderPack', { n: pick.tickets, p: som(pick.som) })}
            busy={busy}
            onPaid={paid}
            onBack={() => setPick(null)}
          />
        ) : (
          <>
            <p className="tk-sub">{t('tk.shopSub')}</p>
            <div className="tk-packs">
              {TICKET_PACKS.map((p) => (
                <button key={p.id} type="button" className={`tk-pack ${p.best ? 'is-best' : ''} ${p.main ? 'is-main' : ''}`} onClick={() => setPick(p)}>
                  {p.best && <span className="tk-ribbon">{isIceFire() ? '' : '👑 '}{t('tk.best')}</span>}
                  <b className="tk-pack-n">{p.tickets}</b>
                  <span className="tk-pack-l">{t('tk.tickets')}</span>
                  <img src={isIceFire() ? `s3/tickets-${p.tickets}.webp` : `event/pack-${p.tickets}.webp`} alt="" aria-hidden="true" />
                  <span className="tk-price">{som(p.som)}</span>
                  <small className="tk-stars">⭐ {p.stars}</small>
                </button>
              ))}
            </div>
            <p className="tk-info">{isIceFire() ? '' : 'ℹ️ '}{t('tk.info')}</p>
          </>
        )}
      </div>
    </Overlay>
  );
}

/** "Chiptalar tugadi!" — shown when a mode costs more than the player has */
export function OutOfTickets({ open, onClose, onShop }: { open: boolean; onClose: () => void; onShop: () => void }) {
  const { t } = useI18n();
  useEsc(open, onClose);
  if (!open) return null;
  return (
    <Overlay onClose={onClose}>
      <div className="tk-out" role="dialog" aria-modal="true" aria-label={t('tk.outTitle')} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="tk-x" onClick={onClose} aria-label={t('common.close')}>
          <LuX />
        </button>
        <img className="tk-out-art" src={isIceFire() ? 's3/tickets-50.webp' : 'event/ticket.webp'} alt="" aria-hidden="true" />
        <h2 className="tk-out-title">{t('tk.outTitle')}</h2>
        <div className="tk-out-offer">
          <img src={isIceFire() ? 's3/tickets-100.webp' : 'event/pack-100.webp'} alt="" aria-hidden="true" />
          <span>
            {t('tk.outOffer1')}
            <br />
            {t('tk.outOffer2')} <b>{som(5_900)}</b>
          </span>
        </div>
        <button type="button" className="tk-buy" onClick={onShop}>
          <LuShoppingCart /> {t('tk.buyNow')}
        </button>
        <button type="button" className="tk-later" onClick={onClose}>
          <LuClock /> {t('tk.later')}
        </button>
      </div>
    </Overlay>
  );
}
