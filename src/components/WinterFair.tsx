import { useEffect, useState } from 'react';
import { LuBot, LuBox, LuCheck, LuClock, LuLock } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useCosmetics } from '../cosmetics/CosmeticsProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { countdown, FAIR, FAIR_ITEMS, FAIR_OFFERS, FAIR_PIECE_ITEMS, fairEndsAt, fairState, fairTryBoard, type FairKind, type FairOffer } from '../services/fair.ts';
import { equipCosmetic, getPass, PASS_EVENT } from '../services/pass/index.ts';
import { buyFairCoins, buyFairStars } from '../services/fairBuy.ts';
import { coins, equipItem, shopCatalog } from '../services/shop.ts';
import { haptic } from '../services/telegram.ts';
import { FairFrame3D } from './FairFrame3D.tsx';
import { FairStone3D } from './FairStone3D.tsx';
import { Modal } from './Modal.tsx';
import { adminMe } from '../services/admin.ts';
import { useToast } from './Toast.tsx';

/** the fair window's tiles open a section: /shop?cat=fair&tab=board */
function askedTab(): FairKind | null {
  const v = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('tab');
  return v === 'piece' || v === 'board' || v === 'frame' ? v : null;
}

/** both prices of an item: Stars first, coins as the dearer way */
function FairPrice({ o }: { o: FairOffer }) {
  return (
    <span className="fair-prices">
      <strong className="fair-stars">⭐ {o.stars}</strong>
      <span className="fair-coins">🪙 {coins(o.price)}</span>
    </span>
  );
}

interface Mine {
  owned: Set<string>; // `${kind}:${id}`
  board: string | null;
  piece: string | null;
  frame: string | null;
}
async function loadMine(): Promise<Mine> {
  const [cat, pass] = await Promise.all([shopCatalog(), getPass().catch(() => null)]);
  const owned = new Set<string>();
  for (const i of cat.items) if (i.collection === 'fair' && i.owned) owned.add(`${i.slot}:${i.slug}`);
  for (const o of pass?.owned ?? []) if (o.kind === 'frame') owned.add(`frame:${o.id}`);
  return { owned, board: cat.equipped?.board ?? null, piece: cat.equipped?.piece ?? null, frame: pass?.equipped?.frame ?? null };
}

/** ❄️ Qishki yarmarka — the Shop tab: 3 days only, then the items are never sold again. */
export function WinterFair({ onChanged }: { onChanged: () => void | Promise<void> }) {
  const { t, lang } = useI18n();
  const { toast } = useToast();
  const { signedIn } = useAuth();
  const cos = useCosmetics();
  const [now, setNow] = useState(Date.now());
  const [mine, setMine] = useState<Mine | null>(null);
  const [pick, setPick] = useState<FairOffer | null>(null);
  const [view, setView] = useState<FairOffer | null>(null);
  const [tab, setTab] = useState<FairKind>(() => askedTab() ?? 'piece');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false); // the owner may try buying before the fair opens (the server allows only him)

  useEffect(() => {
    const on = () => askedTab() && setTab(askedTab()!);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const refresh = () => void loadMine().then(setMine).catch(() => undefined);
  useEffect(() => {
    refresh();
    window.addEventListener(PASS_EVENT, refresh);
    return () => window.removeEventListener(PASS_EVENT, refresh);
  }, [signedIn]);

  const state = fairState(now);
  useEffect(() => {
    if (state === 'soon' && signedIn) void adminMe().then((a) => setPreview(a?.role === 'super_admin'), () => undefined);
  }, [state, signedIn]);
  const open = state === 'open' || (state === 'soon' && preview);
  const name = (o: FairOffer) => (lang === 'uz' ? o.name_uz : o.name_en);
  const has = (o: FairOffer) => !!mine?.owned.has(`${o.kind}:${o.id}`);
  const worn = (o: FairOffer) => mine?.[o.kind] === o.id;

  const buy = async (o: FairOffer, pay: 'stars' | 'coins') => {
    setBusy(true);
    try {
      const r = pay === 'stars' ? await buyFairStars(o, lang) : await buyFairCoins(o);
      if (r.ok || r.error === 'owned') {
        haptic('win');
        toast('success', t('fair.bought', { name: name(o) }));
        setPick(null);
      } else if (r.error === 'pending') {
        toast('info', t('fair.pending'));
        setPick(null);
      } else if (r.error !== 'cancelled') {
        toast('error', t(r.error === 'no_coins' ? 'fair.noCoins' : r.error === 'closed' ? 'fair.closedErr' : r.error === 'no_telegram' ? 'fair.noTg' : 'fair.failed'));
      }
      if (r.ok || r.error === 'owned' || r.error === 'pending') {
        await onChanged();
        await cos?.refreshWallet();
        refresh();
      }
    } finally {
      setBusy(false);
    }
  };
  const wear = async (o: FairOffer) => {
    const off = worn(o);
    if (o.kind !== 'frame') {
      const ok = await equipItem(o.kind, off ? null : o.id).then(() => true).catch(() => false);
      const item = [...FAIR_ITEMS, ...FAIR_PIECE_ITEMS].find((i) => i.slug === o.id);
      // games read the worn skin from the cosmetics context: update it at once
      if (ok) cos?.setEquipped(o.kind, off || !item ? null : { slug: item.slug, style: item.style });
      // a set is worn together with its board
      const board = !off && o.kind === 'piece' ? FAIR_ITEMS.find((i) => i.slug === fairTryBoard(o.id)) : null;
      if (ok && board && (await equipItem('board', board.slug).then(() => true).catch(() => false))) cos?.setEquipped('board', { slug: board.slug, style: board.style });
    }
    else await equipCosmetic('frame', off ? null : o.id).catch(() => undefined);
    haptic('move');
    await onChanged();
    refresh();
  };

  const lockLabel = state === 'soon' ? t('fair.soonBtn') : t('fair.testClosed');
  const buyBtn = (o: FairOffer) => (
    <button className="btn btn-sm btn-block btn-primary" disabled={!open || !signedIn} onClick={() => setPick(o)}>
      {open ? t('fair.buy') : <><LuLock /> {lockLabel}</>}
    </button>
  );
  const wearBtn = (o: FairOffer) => (
    <button className={`btn btn-sm btn-block ${worn(o) ? 'btn-secondary' : 'btn-primary'}`} onClick={() => void wear(o)}>
      {worn(o) ? t('fair.worn') : t('fair.wear')}
    </button>
  );
  const mineTag = (
    <span className="fair-mine">
      <LuCheck /> {t('fair.owned')}
    </span>
  );
  const dim = (o: FairOffer) => (state === 'closed' && !has(o) ? 'is-closed' : '');

  /** boards and frames: every one costs the same, so the price stands once above the grid */
  const card = (o: FairOffer) => (
    <article key={`${o.kind}:${o.id}`} className={`fair-card fair-${o.rarity} ${dim(o)}`}>
      <button className={`fair-art fair-art-${o.kind}`} onClick={() => setView(o)} aria-label={`${name(o)}: ${t('fair.view')}`}>
        <img src={o.image} alt="" loading="lazy" />
        {o.kind === 'frame' && (
          <span className="fair-3d">
            <LuBox /> 3D
          </span>
        )}
      </button>
      <div className="fair-info">
        <h3 className="fair-name">{name(o)}</h3>
        {has(o) ? mineTag : null}
        {has(o) ? wearBtn(o) : buyBtn(o)}
      </div>
    </article>
  );

  const setBoard = (o: FairOffer) => (o.kind === 'piece' ? FAIR_OFFERS.find((b) => b.kind === 'board' && b.id === fairTryBoard(o.id)) : undefined);
  const tryIt = (o: FairOffer) => navigate(`/game?mode=bot&level=easy&try=${o.id}`);
  const pieceCard = (o: FairOffer) => {
    const board = setBoard(o);
    return (
      <article key={o.id} className={`fair-card fair-piece fair-${o.rarity} ${dim(o)}`}>
        <button className="fair-art fair-art-piece" onClick={() => setView(o)} aria-label={t('fair.view')}>
          <img src={o.image} alt="" />
          <span className="fair-3d">
            <LuBox /> {t('fair.view')}
          </span>
        </button>
        <div className="fair-set">
          {board && <img src={board.image} alt="" />}
          <div className="fair-set-txt">
            <h3 className="fair-name">{name(o)}</h3>
            {board && <span>{t('fair.plusBoard', { name: name(board) })}</span>}
          </div>
          {has(o) ? mineTag : <FairPrice o={o} />}
        </div>
        <div className="fair-two">
          <button className="btn btn-sm btn-block btn-secondary" onClick={() => tryIt(o)}>
            <LuBot /> {t('fair.tryShort')}
          </button>
          {has(o) ? wearBtn(o) : buyBtn(o)}
        </div>
      </article>
    );
  };

  const list = FAIR_OFFERS.filter((o) => o.kind === tab);
  const TABS: Array<[FairKind, string]> = [
    ['piece', t('fair.sets')],
    ['board', t('fair.boards')],
    ['frame', t('fair.frames')],
  ];
  return (
    <section className="fair" aria-label={t('fair.title')}>
      <div className={`fair-hero ${state === 'closed' ? 'is-off' : ''}`}>
        <img className="fair-hero-art" src="promo/fair-scene.webp" alt="" />
        {state !== 'closed' && <img className="fair-hero-title" src="promo/fair-title.webp" alt={t('fair.title')} />}
        <div className="fair-hero-txt">
          {state === 'closed' && <h2 className="fair-title">{t('fair.closedTitle')}</h2>}
          {state === 'closed' && <p className="fair-sub">{t('fair.closedSub')}</p>}
          {state !== 'closed' && (
            <div className="fair-timer" role="timer">
              <LuClock aria-hidden="true" /> {state === 'open' ? t('fair.endsIn') : t('fair.startsIn')} <b>{countdown((state === 'open' ? fairEndsAt(now) : FAIR.start) - now, t('fair.day'))}</b>
            </div>
          )}
          {state !== 'closed' && <p className="fair-sub">{t('fair.heroSub')}</p>}
        </div>
      </div>

      <div className="fair-tabs" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label} <small>{FAIR_OFFERS.filter((o) => o.kind === k).length}</small>
          </button>
        ))}
      </div>

      {tab === 'piece' ? (
        list.map(pieceCard)
      ) : (
        <>
          <div className="fair-each">
            <span>{t('fair.each')}</span> <FairPrice o={list[0]} />
          </div>
          <div className={`fair-grid ${list.length % 2 ? 'is-odd' : ''}`}>{list.map(card)}</div>
        </>
      )}

      <Modal open={!!view} onClose={() => setView(null)} title={view ? name(view) : ''} wide>
        {view?.kind === 'frame' && (
          <FairFrame3D id={view.id} image={view.image}>
            {has(view) ? (
              <button className={`btn btn-block ${worn(view) ? 'btn-secondary' : 'btn-primary'}`} onClick={() => void wear(view)}>
                {worn(view) ? t('fair.worn') : t('fair.wear')}
              </button>
            ) : (
              <button
                className="btn btn-primary btn-block"
                disabled={!open || !signedIn}
                onClick={() => {
                  setPick(view);
                  setView(null);
                }}
              >
                {open ? <>{t('fair.buy')} · {view.stars} ⭐ {t('fair.or')} {coins(view.price)} 🪙</> : <><LuLock /> {lockLabel}</>}
              </button>
            )}
          </FairFrame3D>
        )}
        {view?.kind === 'board' && (
          <div className="fair-big">
            <img src={view.image} alt="" />
            {has(view) ? (
              wearBtn(view)
            ) : (
              <button
                className="btn btn-primary btn-block"
                disabled={!open || !signedIn}
                onClick={() => {
                  setPick(view);
                  setView(null);
                }}
              >
                {open ? <>{t('fair.buy')} · {view.stars} ⭐ {t('fair.or')} {coins(view.price)} 🪙</> : <><LuLock /> {lockLabel}</>}
              </button>
            )}
          </div>
        )}
        {view?.kind === 'piece' && (
          <FairStone3D slug={view.id}>
            <button className="btn btn-primary btn-block" onClick={() => tryIt(view)}>
              <LuBot /> {t('fair.try')}
            </button>
          </FairStone3D>
        )}
      </Modal>
      <Modal open={!!pick} onClose={() => !busy && setPick(null)} title={t('fair.title')}>
        {pick && (
          <div className="fair-confirm">
            <div className={`fair-art fair-art-${pick.kind}`}>
              <img src={pick.image} alt="" />
            </div>
            <p>{t('fair.choose', { name: name(pick) })}</p>
            {setBoard(pick) && (
              <div className="fair-set">
                <img src={setBoard(pick)!.image} alt="" />
                <span>{t('fair.withBoard', { name: name(setBoard(pick)!) })}</span>
              </div>
            )}
            <button className="btn btn-primary btn-block" disabled={busy} onClick={() => void buy(pick, 'stars')}>
              ⭐ {t('fair.payStars', { stars: pick.stars })}
            </button>
            <button className="btn btn-secondary btn-block" disabled={busy} onClick={() => void buy(pick, 'coins')}>
              🪙 {t('fair.payCoins', { price: coins(pick.price) })}
            </button>
          </div>
        )}
      </Modal>
    </section>
  );
}
