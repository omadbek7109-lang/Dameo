import { LuCrown } from 'react-icons/lu';
import { Link } from '../router.tsx';
import { Avatar } from './Avatar.tsx';

export interface PodiumEntry {
  id: string;
  username: string;
  avatar?: string | null;
  value: string;
}

/** Winter Season 02: the Top-3 on the snowy podium (winter/podium.webp) */
export function WinterPodium({ top }: { top: PodiumEntry[] }) {
  if (top.length < 3) return null;
  const slots = [
    { p: top[1], n: 2, cls: 'wlb-pod-2' },
    { p: top[0], n: 1, cls: 'wlb-pod-1' },
    { p: top[2], n: 3, cls: 'wlb-pod-3' },
  ];
  return (
    <section className="wlb-podium">
      <img className="wlb-podium-img" src="winter/podium.webp" alt="" aria-hidden="true" />
      {slots.map(({ p, n, cls }) => (
        <Link key={p.id} to={`/profile/${p.id}`} className={`wlb-pod ${cls}`}>
          {n === 1 && <LuCrown className="wlb-pod-crown" aria-hidden="true" />}
          <Avatar userId={p.id} name={p.username} seed={p.avatar ?? undefined} size={n === 1 ? 62 : 50} ring={n === 1 ? 'gold' : n === 2 ? 'silver' : 'bronze'} />
          <span className="wlb-pod-name">{p.username}</span>
          <span className="wlb-pod-val">{p.value}</span>
        </Link>
      ))}
    </section>
  );
}
