/**
 * "Play against the bot" and practice: how long the bot takes before its move shows on the board. It finds the move in a
 * moment; shown at once it felt like playing a machine gun (owner, 3 Dec 2026 and 2 Jan 2027). Random, so never the same.
 * Virtual opponents in the rated search have their own pace on the server (./virtual.ts).
 */
import { legalMovesFor } from '../engine/rules.ts';
import type { GameState } from '../engine/types.ts';

/** one hop of a capture is drawn in about this time; the bot starts to think after it has seen the whole move */
const HOP_MS = 360;

export function botPause(state: GameState, rnd: () => number = Math.random): number {
  const moves = legalMovesFor(state.board, state.turn);
  const last = state.history[state.history.length - 1];
  const seen = last ? HOP_MS * (last.path.length - 1) : 0;
  let t: number;
  if (moves.length <= 1) t = 750 + rnd() * 600; // only one move: quick, but not at once
  else if (state.history.length < 4) t = 950 + rnd() * 750; // the opening
  else {
    t = 1300 + rnd() * 1500;
    if (moves.some((m) => m.captures.length > 0)) t *= 1.15;
    else if (moves.length >= 9) t *= 1.1;
  }
  return Math.round(seen + t);
}
