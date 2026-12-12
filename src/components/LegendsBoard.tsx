import { useMemo, useState } from 'react';
import { LuChartNoAxesColumnIncreasing, LuChevronRight, LuCrown, LuLock } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { Link } from '../router.tsx';
import { closestToLegend, legendBoard, legendOf, useLegends } from '../services/legends.ts';
import { LEGEND_RATING, legendClose, legendTag } from '../services/prestige.ts';
import { levelOf } from '../services/levels.ts';
import { Avatar } from './Avatar.tsx';
import { LegendAvatar, PrestigeProgress, PrestigeRules, PrestigeStars, prestigeTitleKey } from './Legend.tsx';
import { EmptyState } from './States.tsx';
import { Modal } from './Modal.tsx';
import { isWinter } from '../services/season.ts';

/** Rating → "Afsonalar" tab: Level 100 players by Prestige, then the players closest to Level 100. */
export function LegendsBoard() {
  return isWinter() ? <WinterLegends /> : <LegendsBoardDefault />;
}

function LegendsBoardDefault() {
  const { t, num } = useI18n();
  const { me, mode } = useAuth();
  const ver = useLegends();
  const legends = useMemo(() => legendBoard(), [ver]);
  const closest = useMemo(() => closestToLegend(undefined, 5), [ver]);
  const meLegend = legendOf(me?.id);

  return (
    <div className="lgb">
      <section className="card lgb-hero">
        <LuCrown className="lgb-hero-ico" aria-hidden="true" />
        <div>
          <h2 className="lgb-title">{t('lg.title')}</h2>
          <p className="lgb-sub">{t('lg.sub')}</p>
        </div>
        
      </section>

      {me && !meLegend && (
        <p className="lgb-locked">
          <LuLock aria-hidden="true" /> {t('lg.locked', { n: num(Math.max(0, LEGEND_RATING - me.rating)) })}
        </p>
      )}

      {legends.length === 0 ? (
        <EmptyState title={t('lg.empty')} />
      ) : (
        <ol className="lgb-list">
          {legends.map(({ player, state }, i) => (
            <li key={player.id}>
              <Link to={`/profile/${player.id}`} className={`lgb-card ${player.id === me?.id ? 'is-me' : ''}`}>
                <span className="lgb-rank">{i + 1}</span>
                <LegendAvatar player={player} state={state} size={56} />
                <span className="lgb-main">
                  <span className="lgb-name">{player.username}</span>
                  <span className="lgb-title-line">
                    {t('lg.tag', { no: legendTag(state.legendNo) })} · <b>{t(prestigeTitleKey(state.level))}</b>
                  </span>
                  <PrestigeStars level={state.level} />
                  <PrestigeProgress state={state} />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}

      <section className="card lgb-closest" aria-label={t('lg.closest')}>
        <div className="lgb-closest-head">
          <h3>{t('lg.closest')}</h3>
          <span className="muted small">{t('lg.closestHint')}</span>
        </div>
        <ul>
          {closest.map((p) => {
            const pct = Math.round(legendClose(p.rating) * 100);
            return (
              <li key={p.id}>
                <Link to={`/profile/${p.id}`} className="lgb-near">
                  <Avatar name={p.username} seed={p.avatar} size={34} userId={p.id} />
                  <span className="lgb-near-main">
                    <span className="lgb-near-name">
                      {p.username} <span className="muted small">· {t('level.short', { n: levelOf(p.rating).level })}</span>
                    </span>
                    <span className="pr-bar pr-bar-thin" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                      <span style={{ width: `${pct}%` }} />
                    </span>
                  </span>
                  <span className="lgb-near-pct">
                    <b>{pct}%</b>
                    <span className="muted small">{num(p.rating)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card lgb-rules">
        <PrestigeRules />
      </section>
    </div>
  );
}

/** Winter Season 02 look: purple "Afsonalar ligasi" hero, framed legend cards, closest players with plain numbers. */
function WinterLegends() {
  const { t, num } = useI18n();
  const { me, mode } = useAuth();
  const [rules, setRules] = useState(false);
  const ver = useLegends();
  const legends = useMemo(() => legendBoard(), [ver]);
  const closest = useMemo(() => closestToLegend(undefined, 5), [ver]);
  const meLegend = legendOf(me?.id);

  return (
    <div className="wlg">
      <section className="wlg-hero">
        <span className="wlg-hero-art" aria-hidden="true" />
        <div className="wlg-hero-text">
          <span className="wlg-kicker">{t('wlg.kicker')}</span>
          <h2 className="wlg-title">{t('lg.title')}</h2>
          <p className="wlg-sub">{t('lg.sub')}</p>
          <button type="button" className="wlg-about" onClick={() => setRules(true)}>
            {t('wlg.about')} <LuChevronRight aria-hidden="true" />
          </button>
        </div>
      </section>

      {me && !meLegend && (
        <div className="wlg-join">
          <LuChartNoAxesColumnIncreasing className="wlg-join-ico" aria-hidden="true" />
          <span>
            <b>{t('wlg.join')}</b>
            <span>{t('wlg.joinNeed', { n: num(Math.max(0, LEGEND_RATING - me.rating)) })}</span>
            <span className="wlg-bar wlg-join-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(legendClose(me.rating) * 100)}>
              <span style={{ width: `${Math.max(3, Math.round(legendClose(me.rating) * 100))}%` }} />
            </span>
          </span>
          <b className="wlg-join-pct">{Math.round(legendClose(me.rating) * 100)}%</b>
        </div>
      )}

      {legends.length === 0 ? (
        <EmptyState title={t('lg.empty')} />
      ) : (
        <ol className="wlg-list">
          {legends.map(({ player, state }, i) => (
            <li key={player.id}>
              <Link to={`/profile/${player.id}`} className={`wlg-card ${i === 0 ? 'wlg-card-1' : ''} ${player.id === me?.id ? 'is-me' : ''}`}>
                <LuCrown className="wlg-card-crown" aria-hidden="true" />
                {i === 0 && <img className="wlg-lion" src="winter/lg-lion.webp" alt="" aria-hidden="true" onError={hideImg} />}
                <span className="wlg-hex">{i + 1}</span>
                <LegendAvatar player={player} state={state} size={58} />
                <span className="wlg-main">
                  <span className="wlg-name">{player.username}</span>
                  <span className="wlg-tier">{t(prestigeTitleKey(state.level))}</span>
                  <PrestigeStars level={state.level} className="wlg-stars" />
                  <PrestigeProgress state={state} />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}

      <div className="wlg-near-head">
        <img src="winter/laurels.webp" alt="" aria-hidden="true" className="wlg-laurel" />
        <div>
          <h3>{t('lg.closest')}</h3>
          <span>{t('lg.closestHint')}</span>
        </div>
        <img src="winter/laurels.webp" alt="" aria-hidden="true" className="wlg-laurel wlg-laurel-r" />
      </div>
      <ol className="wlg-near">
        {closest.map((p, i) => {
          const pct = Math.round(legendClose(p.rating) * 100);
          return (
            <li key={p.id}>
              <Link to={`/profile/${p.id}`} className="wlg-near-row">
                <span className="wlg-near-n">{i + 1}</span>
                <Avatar name={p.username} seed={p.avatar} size={36} userId={p.id} />
                <span className="wlg-near-main">
                  <span className="wlg-near-name">
                    {p.username} <span>· {t('wlg.lv', { n: levelOf(p.rating).level })}</span>
                  </span>
                  <span className="wlg-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                    <span style={{ width: `${Math.max(3, pct)}%` }} />
                  </span>
                </span>
                <span className="wlg-near-pct">
                  <b>{pct}%</b>
                  <span>{num(p.rating)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>

      <Modal open={rules} onClose={() => setRules(false)} title={t('lg.how')}>
        <div className="wlg-rules">
          <PrestigeRules open />
        </div>
      </Modal>
    </div>
  );
}

const hideImg = (e: { currentTarget: HTMLImageElement }) => {
  e.currentTarget.style.display = "none";
};
