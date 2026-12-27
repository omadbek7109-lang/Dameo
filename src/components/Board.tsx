import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Crown } from './Crown.tsx';
import { DragonFx } from './DragonFx.tsx';
import { EyeRig, eyeSides, gaze, rigClass } from './EyeRig.tsx';
import { FxCanvas } from './FxCanvas.tsx';
import { ComboFx, type ComboTier } from './ComboFx.tsx';
import { isDark, rc, squareName, type Cell } from '../engine/index.ts';
import { useT } from '../i18n/index.tsx';
import { useCosmetics } from '../cosmetics/CosmeticsProvider.tsx';
import { everyActive } from '../services/telegram.ts';

interface Props {
  board: Cell[];
  ids: number[];
  flipped: boolean;
  selected: number | null;
  targets: number[];
  pathMarks: number[];
  mustMove: number[];
  hint: { from: number; to: number } | null;
  /** `path` (all landing squares) lets a capture play hop by hop: the stone lands on each square in turn */
  lastMove: { from: number; to: number; path?: number[] } | null;
  showLegal: boolean;
  disabled: boolean;
  shake: number;
  onSquare: (i: number) => void;
  /** skin classes override (shop previews); default = the player's equipped cosmetics */
  skin?: string;
  /** per-side move effect classes (real games: each player's effect plays only on their own moves) */
  fx?: { w?: string; b?: string };
  /** DAMEO Pass combo effect for the last move (several captures in one move) */
  combo?: { from: number; path: number[]; captures: number[]; tier: ComboTier; key: string } | null;
  /** Event "Tumanli o'yin": squares hidden in fog (true = hidden) */
  fog?: boolean[];
  /** the game is over and won: every living eye turns to the player */
  stare?: boolean;
  /** 3D view: the board leans back like on a table, the stones get real thickness */
  tilt?: boolean;
  /** Event "Bomba": squares that are bomb targets right now */
  bombTargets?: number[];
  /** Event "Sirli mina": squares with my own secret mines (only on my phone) */
  mines?: number[];
  /** Event "Sirli mina": my pieces that stand next to an enemy mine */
  warn?: number[];
}

const FILES = 'abcdefgh';
/** one hop of a capture: slide (CSS 0.3 s) + a short stop on the landing square */
const HOP_MS = 360;

type Piece = { id: number; cell: Cell; i: number };
/** a capture being shown hop by hop (purely visual: the game state is already final) */
interface HopAnim {
  key: string;
  id: number; // the moving stone
  from: number;
  stops: number[]; // landing squares in order
  step: number; // stop the stone is heading to (-1 = still on `from`)
  done: number; // hops finished
  caps: Array<Piece & { hop: number }>; // captured stones, removed when the hop over them finishes
  crownStep: number | null; // hop on which a man reaches the last row and gets its crown
  manCell: Cell;
}

/** which hop (from → path[0] → path[1] …) jumps over square `sq`; -1 if none */
function hopOver(from: number, path: number[], sq: number): number {
  const [sr, sc] = rc(sq);
  const hops = [from, ...path];
  for (let k = 0; k + 1 < hops.length; k++) {
    const [ar, ac] = rc(hops[k]);
    const [br, bc] = rc(hops[k + 1]);
    const n = Math.abs(br - ar);
    if (n === 0 || n !== Math.abs(bc - ac)) continue;
    const dr = Math.sign(br - ar);
    const dc = Math.sign(bc - ac);
    for (let t = 1; t < n; t++) if (ar + dr * t === sr && ac + dc * t === sc) return k;
  }
  return -1;
}

function BoardImpl({ board, ids, flipped, selected, targets, pathMarks, mustMove, hint, lastMove, showLegal, disabled, shake, onSquare, skin, fx, combo, fog, bombTargets, mines, warn, tilt, stare }: Props) {
  const t = useT();
  const cosmetics = useCosmetics();
  const skinClass = skin ?? cosmetics?.boardClass ?? '';
  const hasFx = /(^| )fx-/.test(skinClass);
  // effect for the last move: the mover's own effect (per side) or, without `fx`, the wrapper's
  const moverCell = lastMove ? board[lastMove.to] : 0;
  const lastFx: string | null = !lastMove ? null : fx ? ((moverCell > 0 ? fx.w : moverCell < 0 ? fx.b : undefined) ?? null) : hasFx ? '' : null;
  const pos = (i: number) => {
    const [r, c] = rc(i);
    return { x: flipped ? 7 - c : c, y: flipped ? 7 - r : r };
  };

  /** is the square shown at display position (row y, col x) a dark one? (flip-aware) */
  const coordDark = (y: number, x: number) => (((flipped ? 7 - y : y) + (flipped ? 7 - x : x)) % 2 === 1);

  const squares = useMemo(() => {
    const list: number[] = [];
    for (let i = 0; i < 64; i++) list.push(i);
    return flipped ? list.reverse() : list;
  }, [flipped]);

  const pieces = useMemo(() => {
    const out: Piece[] = [];
    for (let i = 0; i < 64; i++) if (board[i] !== 0 && ids[i] >= 0) out.push({ id: ids[i], cell: board[i], i });
    return out.sort((a, b) => a.id - b.id); // stable DOM order keeps CSS transitions attached to the right piece
  }, [board, ids]);

  // Captured stones stay ~0.7 s as a "ghost" so a Premium Stone can shatter (purely visual; the game state is untouched).
  // Only when a move removed a few pieces — never on a new game, an undo or a jump to another position.
  const prevPieces = useRef<Map<number, { id: number; cell: Cell; i: number }>>(new Map());
  const [gone, setGone] = useState<Array<{ id: number; cell: Cell; i: number; k: number }>>([]);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), []);
  useEffect(() => {
    const now = new Map(pieces.map((p) => [p.id, p]));
    const old = prevPieces.current;
    prevPieces.current = now;
    if (!lastMove || old.size === 0 || animRef.current) return; // a hop-by-hop capture removes its stones itself
    const lost = [...old.values()].filter((p) => !now.has(p.id));
    if (lost.length === 0 || lost.length > 12 || now.size !== old.size - lost.length) return;
    const k = Date.now();
    setGone(lost.map((p) => ({ ...p, k })));
    const id = window.setTimeout(() => {
      setGone((g) => g.filter((x) => x.k !== k));
      timers.current = timers.current.filter((x) => x !== id);
    }, 720);
    timers.current.push(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieces]);

  // a man that just became a king (same piece id, now ±2) gets the crowning moment for ~1.3 s
  const prevKings = useRef<Map<number, boolean>>(new Map());
  const [crowned, setCrowned] = useState<number | null>(null);
  useEffect(() => {
    const before = prevKings.current;
    const now = new Map(pieces.map((p) => [p.id, Math.abs(p.cell) === 2]));
    prevKings.current = now;
    if (!lastMove || before.size === 0) return;
    const fresh = pieces.find((p) => Math.abs(p.cell) === 2 && before.get(p.id) === false);
    if (!fresh || (animRef.current?.id === fresh.id && animRef.current.crownStep !== null)) return; // crowned on its hop
    setCrowned(fresh.id);
    const id = window.setTimeout(() => setCrowned((c) => (c === fresh.id ? null : c)), 1300);
    timers.current.push(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieces]);

  // Captures play hop by hop: the stone lands on every square of its path in turn, each jumped stone disappears when the
  // stone lands behind it, and a man gets its crown only on the hop that reaches the last row (so a multi-capture never
  // looks like a jump straight to the end). Quiet moves keep the normal single slide.
  const [anim, setAnim] = useState<HopAnim | null>(null);
  const animRef = useRef<HopAnim | null>(null);
  const animPrev = useRef<Map<number, Piece>>(new Map());
  useLayoutEffect(() => {
    const old = animPrev.current;
    const now = new Map(pieces.map((p) => [p.id, p]));
    animPrev.current = now;
    const stop = () => {
      animRef.current = null;
      setAnim(null);
    };
    const path = lastMove?.path;
    if (!lastMove || !path || path.length === 0 || old.size === 0) return stop();
    const moverId = ids[lastMove.to];
    const before = old.get(moverId);
    const after = now.get(moverId);
    if (moverId < 0 || !before || !after || before.i !== lastMove.from) return stop();
    const lost = [...old.values()].filter((p) => !now.has(p.id));
    if (lost.length === 0 || now.size !== old.size - lost.length) return stop();
    const caps = lost.map((p) => ({ ...p, hop: hopOver(lastMove.from, path, p.i) }));
    if (caps.some((c) => c.hop < 0)) return stop();
    let crownStep: number | null = null;
    if (Math.abs(before.cell) === 1 && Math.abs(after.cell) === 2) {
      const lastRow = before.cell > 0 ? 0 : 7;
      const k = path.findIndex((sq) => rc(sq)[0] === lastRow);
      crownStep = k >= 0 ? k : null;
    }
    const a: HopAnim = { key: `${lastMove.from}-${path.join('.')}-${moverId}`, id: moverId, from: lastMove.from, stops: path, step: -1, done: 0, caps, crownStep, manCell: before.cell };
    animRef.current = a;
    setAnim(a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieces]);
  useEffect(() => {
    if (!anim) return;
    if (anim.step < 0) {
      const id = window.setTimeout(() => setAnim((a) => (a && a.key === anim.key ? { ...a, step: 0 } : a)), 30);
      return () => clearTimeout(id);
    }
    const id = window.setTimeout(() => {
      const k = Date.now();
      const off = anim.caps.filter((c) => c.hop === anim.done);
      if (off.length > 0) {
        setGone((g) => [...g, ...off.map(({ id: pid, cell, i }) => ({ id: pid, cell, i, k }))]);
        const gid = window.setTimeout(() => setGone((g) => g.filter((x) => x.k !== k)), 720);
        timers.current.push(gid);
      }
      if (anim.crownStep === anim.done) {
        setCrowned(anim.id);
        const cid = window.setTimeout(() => setCrowned((c) => (c === anim.id ? null : c)), 1300);
        timers.current.push(cid);
      }
      const done = anim.done + 1;
      if (done >= anim.stops.length) {
        animRef.current = null;
        setAnim((a) => (a && a.key === anim.key ? null : a));
      } else setAnim((a) => (a && a.key === anim.key ? { ...a, done, step: done } : a));
    }, HOP_MS);
    return () => clearTimeout(id);
  }, [anim]);

  // what is drawn: the real position, except the stone being animated and the stones it has not jumped yet
  const shown = useMemo<Array<Piece & { moving?: boolean }>>(() => {
    if (!anim) return pieces;
    const out: Array<Piece & { moving?: boolean }> = pieces.map((p) => {
      if (p.id !== anim.id) return p;
      const i = anim.step < 0 ? anim.from : anim.stops[anim.step];
      const cell = anim.crownStep !== null && anim.done <= anim.crownStep ? anim.manCell : p.cell;
      return { ...p, i, cell, moving: true };
    });
    // A reload can put a captured stone back while its capture is still playing: never draw the same stone twice
    // (two elements with one React key leave a stuck "ghost" stone on the board).
    const live = new Set(pieces.map((p) => p.id));
    for (const c of anim.caps) if (c.hop >= anim.done && !live.has(c.id)) out.push({ id: c.id, cell: c.cell, i: c.i });
    return out.sort((a, b) => a.id - b.id);
  }, [pieces, anim]);

  // Premium Stones idle shine runs in short bursts, not non-stop: ~5 s after every move and ~4 s every 20 s.
  // In between the stones rest (no animation → the GPU draws nothing), so long sessions do not drain the battery.
  // live → rest (shine fades out, 0.6 s) → off (animations removed: zero redraws); any move wakes them again
  const [lively, setLively] = useState<'live' | 'rest' | 'off'>('live');
  const livelyT = useRef<number | undefined>(undefined);
  const livelyNow = useRef<'live' | 'rest' | 'off'>('live');
  livelyNow.current = lively;
  const wake = (ms: number) => {
    clearTimeout(livelyT.current);
    if (livelyNow.current === 'off') {
      // shown again at opacity 0 first, so the shine fades back in instead of popping
      setLively('rest');
      requestAnimationFrame(() => requestAnimationFrame(() => setLively('live')));
    } else setLively('live');
    livelyT.current = window.setTimeout(() => {
      setLively('rest');
      livelyT.current = window.setTimeout(() => setLively('off'), 650);
    }, ms);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => wake(5000), [lastMove?.from, lastMove?.to, selected]);
  useEffect(() => {
    const stop = everyActive(() => wake(4000), 20000);
    return () => {
      stop();
      clearTimeout(livelyT.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // living stones (Ajdar ko'zi): every eye follows the selected stone, else the last move; one blinks now and then
  const eyes = eyeSides(skinClass);
  const hasEyes = !!(eyes.w || eyes.b);
  const focusSq = anim ? (anim.step < 0 ? anim.from : anim.stops[anim.step]) : (selected ?? lastMove?.to ?? null);
  const focus = focusSq === null ? null : pos(focusSq);
  const toMove: 'w' | 'b' = moverCell > 0 ? 'b' : 'w';
  const [blink, setBlink] = useState<number | null>(null);
  const eyeIds = useRef<number[]>([]);
  eyeIds.current = hasEyes ? pieces.filter((p) => (p.cell > 0 ? eyes.w : eyes.b)).map((p) => p.id) : [];
  useEffect(() => {
    if (!hasEyes) return;
    let off: number | undefined;
    let left = 2; // two blinks after a move, then the board rests completely until the next one
    const stop = everyActive(() => {
      const l = eyeIds.current;
      if (l.length === 0 || left-- <= 0) return;
      setBlink(l[Math.floor(Math.random() * l.length)]);
      off = window.setTimeout(() => setBlink(null), 900);
    }, 4200);
    return () => {
      stop();
      clearTimeout(off);
      setBlink(null);
    };
  }, [hasEyes, lastMove]);

  // a quiet move that ended on the last row made a king (a king moving there looks the same: the previous cell decides)
  const cellBefore = useRef<{ key: string; crown: boolean }>({ key: '', crown: false });
  const lastKinds = useRef<Map<number, number>>(new Map());
  const moveKey = lastMove ? `${lastMove.from}-${lastMove.to}-${ids[lastMove.to]}` : '';
  if (cellBefore.current.key !== moveKey) cellBefore.current = { key: moveKey, crown: !!lastMove && Math.abs(moverCell) === 2 && lastKinds.current.get(ids[lastMove.to]) === 1 };
  const quietCrown = cellBefore.current.crown;
  useEffect(() => {
    lastKinds.current = new Map(pieces.map((p) => [p.id, Math.abs(p.cell)]));
  }, [pieces]);

  // move trail for the last move (only visible for Premium Stones, see stoneMaterials.ts)
  const trail = useMemo(() => {
    if (!lastMove || moverCell === 0) return null;
    const a = pos(lastMove.from);
    const b = pos(lastMove.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return { side: moverCell > 0 ? 'w' : 'b', x: (a.x + 0.5) * 12.5, y: (a.y + 0.5) * 12.5, len: Math.hypot(dx, dy) * 12.5, ang: Math.atan2(dy, dx) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMove, moverCell, flipped]);

  const label = (i: number) => {
    const c = board[i];
    const piece = c === 0 ? t('board.empty') : t(c > 0 ? (c === 2 ? 'board.whiteKing' : 'board.whiteMan') : c === -2 ? 'board.blackKing' : 'board.blackMan');
    return `${squareName(i)}, ${piece}`;
  };

  return (
    <div className={`board-wrap fx-premium ${skinClass} ${lively === 'live' ? '' : lively === 'rest' ? 'st-rest' : 'st-rest st-off'} ${hasEyes ? (stare ? 'eyes-stare' : `eyes-turn-${toMove}`) : ''} ${tilt ? 'b3d' : ''} ${(eyes.w && eyes.w !== 'eye') || (eyes.b && eyes.b !== 'eye') ? 'has-figs' : ''}`}>
      <div className={`board ${shake > 0 ? (shake % 2 ? 'board-shake' : 'board-shake board-shake-2') : ''} ${disabled ? 'board-disabled' : ''}`} role="grid" aria-label={t('board.label')}>
        {squares.map((i) => {
          const [r, c] = rc(i);
          const dark = isDark(r, c);
          const p = pos(i);
          const isTarget = showLegal && targets.includes(i);
          const isPath = pathMarks.includes(i);
          const cls = [
            'sq',
            dark ? 'sq-dark' : 'sq-light',
            selected === i ? 'sq-selected' : '',
            lastMove && (lastMove.from === i || lastMove.to === i) ? 'sq-last' : '',
            showLegal && mustMove.includes(i) && selected !== i ? 'sq-must' : '',
            hint && (hint.from === i || hint.to === i) ? 'sq-hint' : '',
            isTarget ? 'sq-target' : '',
            isPath ? 'sq-path' : '',
            fog?.[i] ? 'sq-fog' : '',
            bombTargets?.includes(i) ? 'sq-bomb' : '',
          ].join(' ');
          const style = { gridColumn: p.x + 1, gridRow: p.y + 1 };
          if (!dark) return <div key={i} className={cls} style={style} aria-hidden="true" />;
          return (
            <button key={i} className={cls} style={style} onClick={() => onSquare(i)} aria-label={label(i)} role="gridcell" aria-selected={selected === i}>
              {isTarget && <span className="mark" />}
              {isPath && <span className="mark mark-path" />}
              {lastFx !== null && lastMove && lastMove.to === i &&
                (lastFx ? (
                  <span className={`fx-host ${lastFx}`} key={`${lastMove.from}-${lastMove.to}`} aria-hidden="true">
                    <span className="fx-burst" />
                  </span>
                ) : (
                  <span className="fx-burst" key={`${lastMove.from}-${lastMove.to}`} aria-hidden="true" />
                ))}
            </button>
          );
        })}
        <div className="pieces" aria-hidden="true">
          {trail && lastMove && !(trail.side === 'w' ? eyes.w : eyes.b) && (
            <span
              key={`t${lastMove.from}-${lastMove.to}`}
              className={`mv-trail mv-trail-${trail.side}`}
              style={{ left: `${trail.x}%`, top: `${trail.y}%`, width: `${trail.len}%`, ['--a' as string]: `${trail.ang}rad` }}
            />
          )}
          {gone.map(({ id, cell, i, k }) => {
            const p = pos(i);
            return (
              <div key={`g${id}-${k}`} className={`piece piece-gone ${cell > 0 ? 'piece-w' : 'piece-b'} ${cell === 2 || cell === -2 ? 'piece-king' : ''} ${rigClass(cell > 0 ? eyes.w : eyes.b)}`} style={{ ['--x' as string]: p.x, ['--y' as string]: p.y }}>
                <span className="piece-edge" />
                <span className="piece-disc">
                  {(cell > 0 ? eyes.w : eyes.b) && <EyeRig kind={(cell > 0 ? eyes.w : eyes.b)!} side={cell > 0 ? 'w' : 'b'} king={Math.abs(cell) === 2} />}
                  <i className="pfx" />
                  <i className="p-gloss" />
                </span>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <i key={n} className="shard" />
                ))}
              </div>
            );
          })}
          {shown.map(({ id, cell, i, moving }: Piece & { moving?: boolean }) => {
            const p = pos(i);
            const white = cell > 0;
            const king = cell === 2 || cell === -2;
            const rig = white ? eyes.w : eyes.b;
            return (
              <div key={id} data-pid={id} className={`piece ${white ? 'piece-w' : 'piece-b'} ${king ? 'piece-king' : ''} ${selected === i ? 'piece-selected' : ''} ${crowned === id ? 'piece-crowned' : ''} ${moving ? 'piece-moving' : ''} ${rigClass(rig)}`} style={{ ['--x' as string]: p.x, ['--y' as string]: p.y, ...(rig && rig !== 'eye' ? { zIndex: (moving ? 20 : 4) + p.y } : null) }}>
                <span className="piece-edge" />
                <span className="piece-disc">
                  <i className="pfx" />
                  <i className="p-gloss" />
                  {rig ? <EyeRig kind={rig} side={white ? 'w' : 'b'} king={king} look={focus && !stare ? gaze(p.x, p.y, focus.x, focus.y) : null} blink={blink === id} /> : king && <Crown />}
                </span>
                {crowned === id && <span className="crown-burst" />}
              </div>
            );
          })}
          {mines?.map((i) => (
            <span key={`m${i}`} className="mine-mark" style={{ left: `${pos(i).x * 12.5}%`, top: `${pos(i).y * 12.5}%` }}><img src="event/i-mine.webp" alt="" /></span>
          ))}
          {warn?.map((i) => (
            <span key={`w${i}`} className="mine-mark is-warn" style={{ left: `${pos(i).x * 12.5}%`, top: `${pos(i).y * 12.5}%` }}><img src="event/i-warn.webp" alt="" /></span>
          ))}
        </div>
        {lastFx !== null && lastMove && moverCell !== 0 && (
          <FxCanvas fxClass={lastFx || skinClass} from={pos(lastMove.from)} to={pos(lastMove.to)} trigger={`${lastMove.from}-${lastMove.to}-${ids[lastMove.to]}`} />
        )}
        {hasEyes && lastMove && (moverCell > 0 ? eyes.w : moverCell < 0 && eyes.b) && (
          <DragonFx
            theme={(moverCell > 0 ? eyes.w : eyes.b)!}
            side={moverCell > 0 ? 'w' : 'b'}
            king={Math.abs(moverCell) === 2}
            from={pos(lastMove.from)}
            to={pos(lastMove.to)}
            id={ids[lastMove.to]}
            hops={animRef}
            posOf={pos}
            trigger={`${lastMove.from}-${lastMove.to}-${ids[lastMove.to]}${quietCrown ? '-crown' : ''}`}
            clawsOnly={lastFx !== null}
          />
        )}
        {combo && (
          <ComboFx
            key={combo.key}
            combo={{ path: [combo.from, ...combo.path].map(pos), caps: combo.captures.map(pos), n: combo.captures.length, tier: combo.tier, key: combo.key }}
          />
        )}
        {/* coordinates */}
        {Array.from({ length: 8 }, (_, k) => (
          <span key={`f${k}`} className={`coord coord-file ${coordDark(7, k) ? 'coord-on-dark' : 'coord-on-light'}`} style={{ gridColumn: `${k + 1} / ${k + 2}`, gridRow: '1 / 9' }}>
            {flipped ? FILES[7 - k] : FILES[k]}
          </span>
        ))}
        {Array.from({ length: 8 }, (_, k) => (
          <span key={`r${k}`} className={`coord coord-rank ${coordDark(k, 0) ? 'coord-on-dark' : 'coord-on-light'}`} style={{ gridRow: `${k + 1} / ${k + 2}`, gridColumn: '1 / 9' }}>
            {flipped ? k + 1 : 8 - k}
          </span>
        ))}
      </div>
    </div>
  );
}

export const Board = memo(BoardImpl);
