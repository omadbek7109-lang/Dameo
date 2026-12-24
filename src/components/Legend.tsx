import { LuCrown, LuFlame, LuGift, LuStar, LuSwords, LuCalendarDays } from 'react-icons/lu';
import type { Player } from '../types/models.ts';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { LEGEND_ART, LEGEND_ART_BY_ID } from '../services/legends.ts';
import { activeDaysIn30, gateProgress, legendTag, levelProgress, nextTier, PRESTIGE_MAX, TIERS, type PrestigeState } from '../services/prestige.ts';
import { Avatar } from './Avatar.tsx';
import { PrestigeBadge } from './PrestigeBadge.tsx';

/** frame artwork geometry: the avatar circle sits at (0.499, 0.472) of the square art, radius 0.327 of its width */
const ART = { cx: 0.499, cy: 0.472, r: 0.327 };

export const prestigeTitleKey = (level: number): TKey => (level <= 0 ? 'lg.t.afsona' : (`lg.t.${TIERS[level - 1].key}` as TKey));

/**
 * Avatar inside the Afsona frame. The box is `size × 1.53` square; the avatar is `size`.
 * #001 (mercury) and the players in LEGEND_ART_BY_ID wear their own drawn frames; every other Afsona gets the frame drawn in code with their name on the ribbon.
 */
export function LegendAvatar({ player, state, size: outer = 84 }: { player: Pick<Player, 'id' | 'username' | 'avatar'>; state: PrestigeState; size?: number }) {
  const { t } = useI18n();
  const own = LEGEND_ART_BY_ID[player.id];
  const geo = own ?? ART;
  const art = own?.src ?? LEGEND_ART[state.legendNo];
  // the box is the same for every frame, so cards keep their layout; the avatar fits the hole of the art
  const box = Math.round(outer / (2 * ART.r));
  const size = own ? Math.round(box * 2 * geo.r) : outer;
  const left = Math.round(box * geo.cx - size / 2);
  const top = Math.round(box * geo.cy - size / 2);
  return (
    <span className={`lgf ${art ? 'lgf-art' : 'lgf-code'} lgf-p${state.level}`} style={{ width: box, height: box, ['--s' as string]: `${size}px` }} aria-label={`${player.username}`} role="img">
      <span className="lgf-av" style={{ left, top, width: size, height: size }}>
        <Avatar name={player.username} seed={player.avatar} size={size} />
      </span>
      {art ? (
        <img className="lgf-img" src={art} alt="" width={box} height={box} decoding="async" loading="lazy" />
      ) : (
        <>
          <span className="lgf-ring" style={{ left: left - size * 0.09, top: top - size * 0.09, width: size * 1.18, height: size * 1.18 }} aria-hidden="true" />
          <LuCrown className="lgf-crown" style={{ top: top - size * 0.3, width: size * 0.34, height: size * 0.34 }} aria-hidden="true" />
          <span className="lgf-ribbon" style={{ top: top + size * 0.9, fontSize: Math.max(9, Math.round(size * 0.17)) }} aria-hidden="true">
            {player.username}
          </span>
        </>
      )}
      {state.level > 0 && <PrestigeStars level={state.level} className="lgf-stars" />}
    </span>
  );
}

export function PrestigeStars({ level, className = '' }: { level: number; className?: string }) {
  return (
    <span className={`pr-stars ${className}`} aria-hidden="true">
      {Array.from({ length: PRESTIGE_MAX }, (_, i) => (
        <LuStar key={i} className={i < level ? 'on' : ''} />
      ))}
    </span>
  );
}

/** "Afsona #001 · Titan" chip */
export function LegendChip({ state }: { state: PrestigeState }) {
  const { t } = useI18n();
  return (
    <span className={`lg-chip lg-chip-p${state.level}`}>
      <PrestigeBadge level={state.level} size={18} /> {t(prestigeTitleKey(state.level))}
    </span>
  );
}

/** PO bar toward the next Prestige level + its extra condition */
export function PrestigeProgress({ state, now = Date.now() }: { state: PrestigeState; now?: number }) {
  const { t, num } = useI18n();
  const tier = nextTier(state);
  if (!tier) return <div className="pr-prog pr-prog-max"><LuCrown aria-hidden="true" /> {t('lg.poMax')}</div>;
  const gate = gateProgress(state, tier.gate, now);
  const pct = Math.round(levelProgress(state) * 100);
  return (
    <div className="pr-prog">
      <div className="pr-prog-head">
        <span>{t('lg.next', { name: t(prestigeTitleKey(tier.level)) })}</span>
        <b>{t('lg.po', { n: num(state.points), need: num(tier.need) })}</b>
      </div>
      <div className="pr-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ width: `${pct}%` }} />
      </div>
      {tier.gate !== 'none' && (
        <div className={`pr-gate ${gate.done ? 'is-done' : ''}`}>
          {gate.done ? '✓ ' : ''}
          {t(`lg.gate.${tier.gate}` as TKey)}
          {tier.gate !== 'seasonTop3' && ` (${gate.have}/${gate.want})`}
        </div>
      )}
    </div>
  );
}

/** Profile showcase for an Afsona (replaces the plain "Level 100 · max" card). */
export function PrestigeCard({ player, state }: { player: Player; state: PrestigeState }) {
  const { t, num } = useI18n();
  const now = Date.now();
  return (
    <section className="card pf2-card pr-card" aria-label={t('lg.card')}>
      <div className="pr-card-top">
        <LegendAvatar player={player} state={state} size={92} />
        <div className="pr-card-id">
          <span className="pr-card-kicker">{t('lg.tag', { no: legendTag(state.legendNo) })}</span>
          <h2 className="pr-card-title">{t(prestigeTitleKey(state.level))}</h2>
          <PrestigeStars level={state.level} />
          <span className="pr-card-lv">{t('lg.lockedLevel')}</span>
        </div>
      </div>
      <PrestigeProgress state={state} now={now} />
      <ul className="pr-facts">
        <li><LuFlame aria-hidden="true" /> <span>{t('lg.bestStreak')}</span> <b>{num(state.bestStreak)}</b></li>
        <li><LuSwords aria-hidden="true" /> <span>{t('lg.top10')}</span> <b>{num(state.top10Beaten.length)}</b></li>
        <li><LuCalendarDays aria-hidden="true" /> <span>{t('lg.days')}</span> <b>{num(activeDaysIn30(state, now))}</b></li>
      </ul>
      <p className="pr-prize"><LuGift aria-hidden="true" /> {t('lg.prize')}</p>
      <PrestigeRules />
    </section>
  );
}

export function PrestigeRules({ open = false }: { open?: boolean } = {}) {
  const { t, num } = useI18n();
  return (
    <details className="how pr-how" open={open || undefined}>
      <summary>{t('lg.how')}</summary>
      <ol className="pr-rules">
        <li>{t('lg.rule1')}</li>
        <li>{t('lg.rule2')}</li>
        <li>{t('lg.rule3')}</li>
        <li>{t('lg.rule4')}</li>
        <li>{t('lg.rule5')}</li>
      </ol>
      <ul className="pr-tiers">
        {TIERS.map((x) => (
          <li key={x.key}>
            <PrestigeBadge level={x.level} size={26} />
            <b>
              {t(prestigeTitleKey(x.level))} <small className="muted">· {['', 'I', 'II', 'III', 'IV', 'V', 'VI'][x.level]}</small>
            </b>
            <span>{t('lg.tierPo', { n: num(x.need) })}</span>
            {x.gate !== 'none' && <em>{t(`lg.gate.${x.gate}` as TKey)}</em>}
            <span className="pr-reward">
              <LuGift aria-hidden="true" /> {t(`lg.reward${x.level}` as TKey)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
