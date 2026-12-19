import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Cell } from '../engine/index.ts';
import { useI18n } from '../i18n/index.tsx';
import { FAIR_ITEMS, FAIR_PIECE_ITEMS, fairTryBoard } from '../services/fair.ts';
import { registerSkins, skinClasses } from '../services/skins.ts';
import { everyActive } from '../services/telegram.ts';
import { Board } from './Board.tsx';
import { rigOf } from './EyeRig.tsx';
import { StonePiece, StoneSpin } from './StonesShop.tsx';

type PtrEv = { clientX: number; clientY: number; pointerId: number; currentTarget: EventTarget | null };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** a short scene: select → move → reply → capture, with a king on each side so both looks are on the board */
const START: Array<[number, Cell]> = [
  [1, -1], [5, -1], [12, -1], [14, -2], [21, -1], [42, 1], [44, 1], [49, 2], [51, 1], [56, 1], [60, 1],
];
const STEPS: Array<{ sel?: number; mv?: [number, number, number?] }> = [{}, { sel: 44 }, { mv: [44, 35] }, {}, { sel: 21 }, { mv: [21, 28] }, {}, { mv: [35, 21, 28] }, {}, {}];

/** Winter Fair: a stone set on its board in 3D. Drag: left/right turns the board, up/down changes the angle. */
export function FairStone3D({ slug, children }: { slug: string; children?: ReactNode }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'board' | 'spin' | 'man' | 'king'>('board');
  const [ang, setAng] = useState({ rx: 34, rz: -10 });
  const [step, setStep] = useState(0);
  const drag = useRef<{ x: number; y: number; rx: number; rz: number } | null>(null);
  const item = FAIR_PIECE_ITEMS.find((i) => i.slug === slug);
  const cls = useMemo(() => {
    const board = fairTryBoard(slug);
    registerSkins([...FAIR_PIECE_ITEMS, ...FAIR_ITEMS].filter((i) => i.slug === slug || i.slug === board).map((i) => ({ slug: i.slug, slot: i.slot, style: i.style })));
    return skinClasses({ piece: slug, board });
  }, [slug]);
  useEffect(() => (tab === 'board' ? everyActive(() => setStep((s) => (s + 1) % STEPS.length), 1300) : undefined), [tab]);
  const scene = useMemo(() => {
    const board = Array<Cell>(64).fill(0 as Cell);
    const ids = Array<number>(64).fill(-1);
    for (const [i, c] of START) {
      board[i] = c;
      ids[i] = i;
    }
    let last: { from: number; to: number; path: number[] } | null = null;
    for (let k = 0; k <= step; k++) {
      const m = STEPS[k].mv;
      if (!m) continue;
      const [from, to, cap] = m;
      board[to] = board[from];
      ids[to] = ids[from];
      board[from] = 0 as Cell;
      ids[from] = -1;
      if (cap !== undefined) {
        board[cap] = 0 as Cell;
        ids[cap] = -1;
      }
      last = { from, to, path: [to] };
    }
    return { board, ids, last, sel: STEPS[step].sel ?? null };
  }, [step]);
  const down = (e: PtrEv) => {
    drag.current = { x: e.clientX, y: e.clientY, ...ang };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const move = (e: PtrEv) => {
    const d = drag.current;
    if (d) setAng({ rx: clamp(d.rx - (e.clientY - d.y) * 0.25, 8, 52), rz: clamp(d.rz - (e.clientX - d.x) * 0.3, -40, 40) });
  };
  const up = () => {
    drag.current = null;
  };
  return (
    <div className="fs3d">
      <div className="seg" role="tablist">
        {([['board', t('fair.v3d')], rigOf(slug) === 'eye' ? ['spin', t('fair.vspin')] : ['man', t('fair.vman')], ['king', t('fair.vking')]] as Array<[typeof tab, string]>).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`seg-btn ${tab === id ? 'seg-on' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="st-stage fs3d-stage">
        {tab === 'board' ? (
          <div
            className="fs3d-board"
            style={{ '--rx': `${ang.rx}deg`, '--rz': `${ang.rz}deg` } as CSSProperties}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          >
            <Board board={scene.board} ids={scene.ids} flipped={false} selected={scene.sel} targets={[]} pathMarks={[]} mustMove={[]} hint={null} lastMove={scene.last} showLegal={false} disabled shake={0} onSquare={() => {}} skin={cls} tilt />
            <span className="fs3d-hint">{t('fair.drag')}</span>
          </div>
        ) : tab === 'spin' ? (
          <StoneSpin slug={slug} style={item?.style} />
        ) : (
          <span className="st-pair">
            <StonePiece slug={slug} side="w" king={tab === 'king'} size={128} />
            <StonePiece slug={slug} side="b" king={tab === 'king'} size={128} />
          </span>
        )}
      </div>
      {children}
    </div>
  );
}
