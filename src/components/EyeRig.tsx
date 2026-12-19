/**
 * Living stones of the Winter Fair. Two families:
 *  - "Ajdar ko'zi" (eye): iris + pupil, eyelid and scales with an opening — looks at a square, widens its pupil, blinks;
 *  - figures (deer, snow): a standing sculpture in two layers, body and head — the head turns to the move;
 *    a deer king's burning antlers are a third layer that flares up. They stand on the square, taller than a flat stone.
 * Everything moves with transforms only, and only for a moment after a move: a resting board draws no new frames.
 */
import type { CSSProperties } from 'react';

export type RigKind = 'eye' | 'deer' | 'snow';
const KINDS: Record<string, RigKind> = { 'wf-eye-stones': 'eye', 'wf-deer-stones': 'deer', 'wf-snow-stones': 'snow' };
export const rigOf = (slug: string): RigKind | null => KINDS[slug] ?? null;
const SIDE = Object.entries(KINDS).map(([slug, kind]) => ({ kind, w: new RegExp(`(^| )sk-(p|pw)-${slug}( |$)`), b: new RegExp(`(^| )sk-(p|pb)-${slug}( |$)`) }));
/** which sides of a board with these skin classes are living stones, and of what kind */
export const eyeSides = (skin: string): { w: RigKind | null; b: RigKind | null } => ({
  w: SIDE.find((s) => s.w.test(skin))?.kind ?? null,
  b: SIDE.find((s) => s.b.test(skin))?.kind ?? null,
});
/** classes the stone's wrapper needs */
export const rigClass = (kind: RigKind | null) => (!kind ? '' : kind === 'eye' ? 'has-rig' : `has-fig has-fig-${kind}`);

/** where an eye at (x, y) looks to see (tx, ty): a direction, weaker when the square is next to it */
export function gaze(x: number, y: number, tx: number, ty: number): { gx: number; gy: number } {
  const dx = tx - x;
  const dy = ty - y;
  const d = Math.hypot(dx, dy);
  if (d < 0.01) return { gx: 0, gy: 0 };
  const k = Math.min(1, 0.45 + d * 0.16) / d;
  return { gx: +(dx * k).toFixed(3), gy: +(dy * k).toFixed(3) };
}

export function EyeRig({ kind = 'eye', side, king, look, blink }: { kind?: RigKind; side: 'w' | 'b'; king: boolean; look?: { gx: number; gy: number } | null; blink?: boolean }) {
  const style = look ? ({ '--gx': look.gx, '--gy': look.gy } as CSSProperties) : undefined;
  const v = `${side}${king ? 'k' : 'm'}`;
  if (kind !== 'eye')
    return (
      <span className={`fig fig-${kind} fig-${kind}-${v} ${blink ? 'fig-alive' : ''}`} style={style}>
        {kind === 'snow' && <i className="fig-b" />}
        <i className="fig-a" />
        {kind === 'deer' && (
          <i className="fig-b">
            {king && <i className="fig-c" />}
          </i>
        )}
      </span>
    );
  return (
    <span className={`eye-rig er-${v} ${blink ? 'er-blink' : ''}`} style={style}>
      <i className="er-ball">
        <i className="er-pupil" />
      </i>
      <i className="er-glint" />
      <i className="er-lid" />
      <i className="er-face" />
    </span>
  );
}
