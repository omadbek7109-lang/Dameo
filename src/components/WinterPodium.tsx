import { LuCrown } from 'react-icons/lu';
import { Link } from '../router.tsx';
import { Avatar } from './Avatar.tsx';
import { isIceFire } from '../services/season.ts';
import { useFrames } from '../cosmetics/FramesProvider.tsx';

export interface PodiumEntry {
  id: string;
  username: string;
  avatar?: string | null;
  value: string;
}

/** Winter Season 02: the Top-3 on the snowy podium (winter/podium.webp) */
export function WinterPodium({ top }: { top: PodiumEntry[] }) {
  const frames = useFrames();
  if (top.length < 3) return null;
  const slots = [
    { p: top[1], n: 2, cls: 'wlb-pod-2' },
    { p: top[0], n: 1, cls: 'wlb-pod-1' },
    { p: top[2], n: 3, cls: 'wlb-pod-3' },
  ];
  return (
    <section className={`wlb-podium ${isIceFire() ? 's3-podium' : ''}`}>
      <img className="wlb-podium-img" src={isIceFire() ? 's3/podium.webp' : 'winter/podium.webp'} alt="" aria-hidden="true" />
      {slots.map(({ p, n, cls }) => (
        <Link key={p.id} to={`/profile/${p.id}`} className={`wlb-pod ${cls}`}>
          {/* a frame has its own crown: the gold line crown is only for a #1 without one */}
          {n === 1 && !isIceFire() && !frames?.frameOf(p.id) && <LuCrown className="wlb-pod-crown" aria-hidden="true" />}
          <Avatar userId={p.id} name={p.username} seed={p.avatar ?? undefined} size={n === 1 ? 62 : 50} ring={n === 1 ? 'gold' : n === 2 ? 'silver' : 'bronze'} />
          <span className="wlb-pod-plate">
            <span className="wlb-pod-name">{p.username}</span>
            <span className="wlb-pod-val">{p.value}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}
