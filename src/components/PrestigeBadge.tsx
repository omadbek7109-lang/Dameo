import { legendOf } from '../services/legends.ts';
import { LEGEND_RATING } from '../services/prestige.ts';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

/** Level 100 is the top: instead of "Lv 100" a player shows MAX, and from Prestige I on — the Prestige badge (I–VI). */
export function PrestigeBadge({ level, size = 22, className = '' }: { level: number; size?: number; className?: string }) {
  const label = level > 0 ? `Prestige ${ROMAN[level]}` : 'MAX';
  return (
    <img
      className={`prestige-badge ${className}`}
      src={`badges/${level > 0 ? `p${Math.min(6, level)}` : 'max'}.webp`}
      width={size}
      height={size}
      alt={label}
      title={label}
      decoding="async"
    />
  );
}

/** the badge after a name (games, watch, chat …): only for Level-100 players, nothing for everyone else */
export function NameMark({ userId, rating, size = 20 }: { userId?: string | null; rating?: number; size?: number }) {
  const st = legendOf(userId);
  if (!st && !(rating !== undefined && rating >= LEGEND_RATING)) return null;
  return <PrestigeBadge level={st?.level ?? 0} size={size} className="name-mark" />;
}
