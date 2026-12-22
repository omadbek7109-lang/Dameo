// supabase/functions/_shared/bot/ai.ts
// strong bot (opening book + endgame knowledge) + noviceMove, generated from src/bot/ai.ts for scripts/vps/newcomers.sh
var { chooseMove, rankMoves, noviceMove } = (() => {
// - src/engine/rules.ts
var SIZE = 8;
var DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1]
];
var rc = (i) => [i / SIZE | 0, i % SIZE];
var idx = (r, c) => r * SIZE + c;
var inside = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
var colorOf = (cell) => cell > 0 ? "w" : cell < 0 ? "b" : null;
var isKing = (cell) => cell === 2 || cell === -2;
var opponent = (c) => c === "w" ? "b" : "w";
var forward = (c) => c === "w" ? -1 : 1;
var promotionRow = (c) => c === "w" ? 0 : SIZE - 1;
function positionKey(board, turn) {
  let s = turn;
  for (const c of board)
    s += c === 0 ? "." : c === 1 ? "w" : c === 2 ? "W" : c === -1 ? "b" : "B";
  return s;
}
function searchCaptures(ctx, pos, king, captured, path, promoted, out) {
  const { board, color, origin } = ctx;
  const [r0, c0] = rc(pos);
  let foundAny = false;
  const isEmpty = (i) => board[i] === 0 || i === origin;
  for (const [dr, dc] of DIRS) {
    if (king) {
      let r = r0 + dr;
      let c = c0 + dc;
      while (inside(r, c) && isEmpty(idx(r, c))) {
        r += dr;
        c += dc;
      }
      if (!inside(r, c))
        continue;
      const victim = idx(r, c);
      if (colorOf(board[victim]) !== opponent(color) || captured.includes(victim))
        continue;
      const landings = [];
      let lr = r + dr;
      let lc = c + dc;
      while (inside(lr, lc) && isEmpty(idx(lr, lc))) {
        landings.push(idx(lr, lc));
        lr += dr;
        lc += dc;
      }
      if (landings.length === 0)
        continue;
      foundAny = true;
      const nextCaptured = [...captured, victim];
      const continuing = [];
      for (const land of landings) {
        const canContinue = searchCaptures(ctx, land, true, nextCaptured, [...path, land], promoted, []);
        if (canContinue)
          continuing.push(land);
      }
      const chosen = continuing.length > 0 ? continuing : landings;
      for (const land of chosen) {
        searchCaptures(ctx, land, true, nextCaptured, [...path, land], promoted, out);
      }
    } else {
      const r1 = r0 + dr;
      const c1 = c0 + dc;
      const r2 = r0 + 2 * dr;
      const c2 = c0 + 2 * dc;
      if (!inside(r2, c2))
        continue;
      const victim = idx(r1, c1);
      const land = idx(r2, c2);
      if (colorOf(board[victim]) !== opponent(color) || captured.includes(victim))
        continue;
      if (!isEmpty(land))
        continue;
      foundAny = true;
      const nextCaptured = [...captured, victim];
      const becomesKing = r2 === promotionRow(color);
      searchCaptures(ctx, land, becomesKing, nextCaptured, [...path, land], promoted || becomesKing, out);
    }
  }
  if (!foundAny && captured.length > 0) {
    out.push({ from: origin, to: pos, path, captures: captured, promotes: promoted });
  }
  return foundAny;
}
function capturesFor(board, pos) {
  const cell = board[pos];
  const color = colorOf(cell);
  if (!color)
    return [];
  const out = [];
  searchCaptures({ board, color, origin: pos }, pos, isKing(cell), [], [], false, out);
  return out;
}
function quietFor(board, pos) {
  const cell = board[pos];
  const color = colorOf(cell);
  if (!color)
    return [];
  const [r0, c0] = rc(pos);
  const out = [];
  if (isKing(cell)) {
    for (const [dr, dc] of DIRS) {
      let r = r0 + dr;
      let c = c0 + dc;
      while (inside(r, c) && board[idx(r, c)] === 0) {
        out.push({ from: pos, to: idx(r, c), path: [idx(r, c)], captures: [], promotes: false });
        r += dr;
        c += dc;
      }
    }
  } else {
    const dr = forward(color);
    for (const dc of [-1, 1]) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (inside(r, c) && board[idx(r, c)] === 0) {
        out.push({
          from: pos,
          to: idx(r, c),
          path: [idx(r, c)],
          captures: [],
          promotes: r === promotionRow(color)
        });
      }
    }
  }
  return out;
}
function legalMovesFor(board, color) {
  const captures = [];
  for (let i = 0;i < 64; i++) {
    if (colorOf(board[i]) === color)
      captures.push(...capturesFor(board, i));
  }
  if (captures.length > 0)
    return captures;
  const quiet = [];
  for (let i = 0;i < 64; i++) {
    if (colorOf(board[i]) === color)
      quiet.push(...quietFor(board, i));
  }
  return quiet;
}
function applyToBoard(board, move) {
  const next = board.slice();
  const piece = next[move.from];
  next[move.from] = 0;
  for (const c of move.captures)
    next[c] = 0;
  const color = colorOf(piece);
  const reachedEnd = rc(move.to)[0] === promotionRow(color);
  const king = isKing(piece) || move.promotes || reachedEnd && !isKing(piece);
  next[move.to] = (king ? 2 : 1) * (color === "w" ? 1 : -1);
  return next;
}

// - src/bot/book.ts
var BOOK = {
  "b.b.b.b.bb.b.b.b....b.b.b..b............ww.w.w.w..w.w...ww.w.w.w.": ["10:17", "21:28", "19:28"],
  "b.b.b.b.bb.b.b.b....b.b.b..b............ww.w.w.w..w.w.w..w.w.w.w.": ["10:17", "23:30", "21:28"],
  "b.b.b.b.bb.b.b.b....b.b.b..b..........w..w.w.w.w..w...w.ww.w.w.w.": ["8:17", "21:30", "26:33"],
  "b.b.b.b.bb.b.b.b....b.b.b..b..........w..w.w.w.w..w.w...ww.w.w.w.": ["21:30", "10:17", "19:28"],
  "b.b.b.b.bb.b.b.b....b.b.b..b..........w.ww.w......w.w.w.ww.w.w.w.": ["8:17", "10:17", "23:30"],
  "b.b.b.b.bb.b.b.b....b.b.b..b........w...ww...w....w.w.w.ww.w.w.w.": ["10:17", "21:30", "21:28"],
  "b.b.b.b.bb.b.b.b....b.b.b..b......w.....ww...w....w.w.w.ww.w.w.w.": ["10:17", "21:28", "23:30"],
  "b.b.b.b.bb.b.b.b....b.b.b..b......w...w..w.....w..w.w.w.ww.w.w.w.": ["21:28", "21:30", "10:17"],
  "b.b.b.b.bb.b.b.b....b.b.b..b...w.........w.w...w..w.w.w.ww.w.w.w.": ["23:37", "21:39"],
  "b.b.b.b.bb.b.b.b....b.b.b..b...w.........w.w.w....w.w.w.ww.w.w.w.": ["21:39", "23:37"],
  "b.b.b.b.bb.b.b.b....b.b.b..b.w...........w.w...w..w.w.w.ww.w.w.w.": ["19:37", "21:35"],
  "b.b.b.b.bb.b.b.b....b.b.bb........w......w.w.w.w....w.w.ww.w.w.w.": ["8:17", "19:28", "10:17"],
  "b.b.b.b.bb.b.b.b....b.b.bb........w......w.w.w.w..w...w.ww.w.w.w.": ["8:17", "23:30", "10:17"],
  "b.b.b.b.bb.b.b.b....b.b.bb........w.....w..w.w....w.w.w.ww.w.w.w.": ["21:30", "21:28", "8:17"],
  "b.b.b.b.bb.b.b.b....b.b.bb........w...w....w...w..w.w.w.ww.w.w.w.": ["19:28", "10:17", "21:28"],
  "b.b.b.b.bb.b.b.b....b.b.bb........w...w....w.w....w.w.w.ww.w.w.w.": ["19:28", "19:26", "21:30"],
  "b.b.b.b.bb.b.b.b....b.b.bb........w.w......w...w..w.w.w.ww.w.w.w.": ["21:28", "19:26", "19:28"],
  "b.b.b.b.bb.b.b.b..b...b.b..b..........w..w.w.w.w..w...w.ww.w.w.w.": ["17:24", "21:30", "23:30"],
  "b.b.b.b.bb.b.b.b..b...b.b..b..........w..w.w.w.w..w.w...ww.w.w.w.": ["10:19", "21:28", "12:19"],
  "b.b.b.b.bb.b.b.b..b...b.b..b..........w..w.w.w.w..w.w.w..w.w.w.w.": ["21:30", "10:19", "12:19"],
  "b.b.b.b.bb.b.b.b..b...b.b..b..........w.ww.w......w.w.w.ww.w.w.w.": ["17:24", "10:19", "12:19"],
  "b.b.b.b.bb.b.b.b..b...b.b..b........w....w.w.w.w....w.w.ww.w.w.w.": ["21:30", "26:33", "12:19"],
  "b.b.b.b.bb.b.b.b..b...b.b..b........w....w.w.w.w..w...w.ww.w.w.w.": ["21:30", "23:30", "21:28"],
  "b.b.b.b.bb.b.b.b..b...b.b..b........w...ww...w....w.w.w.ww.w.w.w.": ["10:19", "17:24", "12:19"],
  "b.b.b.b.bb.b.b.b..b...b.b..b........w.w..w...w....w.w.w.ww.w.w.w.": ["21:30", "12:19", "17:24"],
  "b.b.b.b.bb.b.b.b..b...b.b..b......w...w..w.....w..w.w.w.ww.w.w.w.": ["17:24", "26:35", "10:19"],
  "b.b.b.b.bb.b.b.b..b...b.b..b......w...w..w...w....w.w.w.ww.w.w.w.": ["21:30", "17:24", "23:30"],
  "b.b.b.b.bb.b.b.b..b...b.b..b...w.........w.w...w..w.w.w.ww.w.w.w.": ["21:39", "23:37"],
  "b.b.b.b.bb.b.b.b..b...b.b..b...w.........w.w.w....w.w.w.ww.w.w.w.": ["23:37", "21:39"],
  "b.b.b.b.bb.b.b.b..b.b...b......b......w..w.w.w.w..w.w...ww.w.w.w.": ["17:26", "14:21", "19:26"],
  "b.b.b.b.bb.b.b.b..b.b...b......b......w..w.w.w.w..w.w.w..w.w.w.w.": ["30:39", "14:21", "12:21"],
  "b.b.b.b.bb.b.b.b..b.b...b......b....w....w.w.w.w..w...w.ww.w.w.w.": ["30:39", "14:21", "12:21"],
  "b.b.b.b.bb.b.b.b..b.b...b......b....w....w.w.w.w..w.w...ww.w.w.w.": ["19:26", "12:21", "17:24"],
  "b.b.b.b.bb.b.b.b..b.b...b......b....w...ww.w......w.w.w.ww.w.w.w.": ["17:26", "19:26", "17:24"],
  "b.b.b.b.bb.b.b.b..b.b...b......b....w.w..w...w....w.w.w.ww.w.w.w.": ["17:26", "19:26", "17:24"],
  "b.b.b.b.bb.b.b.b..b.b...b......b..w...w....w.w....w.w.w.ww.w.w.w.": ["19:28", "17:24", "19:26"],
  "b.b.b.b.bb.b.b.b..b.b...b......b..w...w..w...w....w.w.w.ww.w.w.w.": ["19:26", "12:21", "17:26"],
  "b.b.b.b.bb.b.b.b..b.b...b......b..w.w......w...w..w.w.w.ww.w.w.w.": ["17:26", "12:21", "30:39"],
  "b.b.b.b.bb.b.b.b..b.b...b......b..w.w....w.....w..w.w.w.ww.w.w.w.": ["19:26", "17:26", "30:39"],
  "b.b.b.b.bb.b.b.b..b.b...b..w...b.........w.w...w..w.w.w.ww.w.w.w.": ["17:35", "19:33"],
  "b.b.b.b.bb.b.b.b..b.b.b........b........ww.w.w.w..w.w...ww.w.w.w.": ["14:23", "21:28", "30:37"],
  "b.b.b.b.bb.b.b.b..b.b.b........b........ww.w.w.w..w.w.w..w.w.w.w.": ["14:23", "19:28", "30:37"],
  "b.b.b.b.bb.b.b.b..b.b.b........b....w...ww...w....w.w.w.ww.w.w.w.": ["14:23", "19:28", "17:26"],
  "b.b.b.b.bb.b.b.b..b.b.b........b....w...ww.w......w.w.w.ww.w.w.w.": ["19:28", "17:24", "19:26"],
  "b.b.b.b.bb.b.b.b..b.b.b........b..w......w.w.w.w....w.w.ww.w.w.w.": ["17:24", "19:28", "30:39"],
  "b.b.b.b.bb.b.b.b..b.b.b........b..w.....w..w.w....w.w.w.ww.w.w.w.": ["19:28", "17:26", "30:37"],
  "b.b.b.b.bb.b.b.b..b.b.b........b..w.....ww...w....w.w.w.ww.w.w.w.": ["19:26", "19:28", "14:23"],
  "b.b.b.b.bb.b.b.b..b.b.b........b..w...w....w.w....w.w.w.ww.w.w.w.": ["14:23", "19:26", "17:26"],
  "b.b.b.b.bb.b.b.b..b.b.b........b..w.w........w.w..w.w.w.ww.w.w.w.": ["17:26", "30:39", "14:23"],
  "b.b.b.b.bb.b.b.b..b.b.b........b..w.w......w...w..w.w.w.ww.w.w.w.": ["17:26", "19:26", "30:39"],
  "b.b.b.b.bb.b.b.b..b.b.b....w...b...........w.w.w..w.w.w.ww.w.w.w.": ["17:35", "19:33"],
  "b.b.b.b.bb.b.b.b..b.b.b..w.....b...........w.w.w..w.w.w.ww.w.w.w.": ["30:39", "14:23", "21:28"],
  "b.b.b.b.bb.b.b.b..b.b.b.b...............ww.w.w....w.w.w.ww.w.w.w.": ["23:30", "17:26", "17:24"],
  "b.b.b.b.bb.b.b.b..b.b.b.b.............w..w.w...w..w.w.w.ww.w.w.w.": ["19:26", "17:26", "19:28"],
  "b.b.b.b.bb.b.b.b..b.b.b.b.............w..w.w.w....w.w.w.ww.w.w.w.": ["21:30", "19:26", "17:24"],
  "b.b.b.b.bb.b.b.b..b.b.b.b...........w....w...w.w..w.w.w.ww.w.w.w.": ["19:26", "17:26", "19:28"],
  "b.b.b.b.bb.b.b.b..b.b.b.b...........w....w.w...w..w.w.w.ww.w.w.w.": ["21:30", "17:26", "19:26"],
  "b.b.b.b.bb.b.b.b..b.b.b.b.........w........w.w.w..w.w.w.ww.w.w.w.": ["17:24", "23:30", "17:26"],
  "b.b.b.b.bb.b.b.b..b.b.b.b.........w......w...w.w..w.w.w.ww.w.w.w.": ["17:24", "19:26", "19:28"],
  "b.b.b.b.bb.b.b.b..b.w.b.b................w...w.w..w.w.w.ww.w.w.w.": ["12:26", "10:28"],
  "b.b.b.b.bb.b.b.b..w.b.b.b................w...w.w..w.w.w.ww.w.w.w.": ["8:26", "10:24"],
  "b.b.b.b.bb.b.b.b..w.b.b.b................w.w...w..w.w.w.ww.w.w.w.": ["10:24", "8:26"],
  "w.b.b.b.b..b.b.b..b.b.b.bw.b.............w...w.w..w.w.w.ww.w.w.w.": ["49:42", "44:37", "51:42"],
  "w.b.b.b.bb...b.b..b.b.b.b....b......w....w.w.w.w....w.w.ww.w.w.w.": ["44:37", "46:37", "56:49"],
  "w.b.b.b.bb...b.b..b.b.b.b....b....w......w.w.w.w....w.w.ww.w.w.w.": ["44:37", "56:49", "33:26"],
  "w.b.b.b.bb...b.b..b.b.b.b..b........w.w..w...w....w.w.w.ww.w.w.w.": ["51:42", "55:46", "49:42"],
  "w.b.b.b.bb.b...b..b.b.b.b......b....w.w..w...w....w.w.w.ww.w.w.w.": ["35:28", "37:28", "53:46"],
  "w.b.b.b.bb.b...b..b.b.b.b....b......w....w.w.w.w....w.w.ww.w.w.w.": ["44:37", "46:39", "56:49"],
  "w.b.b.b.bb.b...b..b.b.b.b....b....w......w.w.w.w....w.w.ww.w.w.w.": ["33:24", "56:49", "58:49"],
  "w.b.b.b.bb.b...b..b.b.b.b....b....w...w..w.....w..w.w.w.ww.w.w.w.": ["33:24", "53:44", "51:44"],
  "w.b.b.b.bb.b...b..b.b.b.b..b........w.w..w...w....w.w.w.ww.w.w.w.": ["37:28", "35:28", "40:33"],
  "w.b.b.b.bb.b.b....b.b.b.b......b....w...ww...w....w.w.w.ww.w.w.w.": ["55:46", "51:42", "53:46"],
  "w.b.b.b.bb.b.b....b.b.b.b......b....w.w..w...w....w.w.w.ww.w.w.w.": ["35:26", "51:42", "49:42"],
  "w.b.b.b.bb.b.b....b.b.b.b......b..w...w..w...w....w.w.w.ww.w.w.w.": ["33:26", "53:46", "37:28"],
  "w.b.b.b.bb.b.b....b.b.b.b....b....w...w..w.....w..w.w.w.ww.w.w.w.": ["33:24", "49:42", "51:42"],
  "w.b.b.b.bb.b.b.b......b.bb...b......w....w.w.w.w....w.w.ww.w.w.w.": ["58:49", "46:37", "42:33"],
  "w.b.b.b.bb.b.b.b......b.bb...b....w......w.w.w.w....w.w.ww.w.w.w.": ["44:35", "58:49", "46:37"],
  "w.b.b.b.bb.b.b.b......b.bw.b.b...........w...w.w..w.w.w.ww.w.w.w.": ["46:37", "40:33", "44:37"],
  "w.b.b.b.bb.b.b.b....b...b..b.b....w...w..w.....w..w.w.w.ww.w.w.w.": ["49:42", "53:44", "46:39"],
  "w.b.b.b.bb.b.b.b....b...bb.....b....w.w..w...w....w.w.w.ww.w.w.w.": ["53:46", "35:26", "49:42"],
  "w.b.b.b.bb.b.b.b....b...bb...b....w...w..w.....w..w.w.w.ww.w.w.w.": ["53:44", "49:42", "51:44"],
  "w.b.b.b.bb.b.b.b....b...bw.b...b.........w...w.w..w.w.w.ww.w.w.w.": ["44:37", "44:35", "46:37"],
  "w.b.b.b.bb.b.b.b....b...bw.b.b...........w...w.w..w.w.w.ww.w.w.w.": ["44:35", "46:37", "24:17"],
  "w.b.b.b.bb.b.b.b....b.b..b.....b....w...ww...w....w.w.w.ww.w.w.w.": ["35:26", "53:46", "55:46"],
  "w.b.b.b.bb.b.b.b....b.b..w.b...b.........w...w.w..w.w.w.ww.w.w.w.": ["44:35", "49:42", "46:37"],
  "w.b.b.b.bb.b.b.b....b.b.b...............ww.b.w....w.w.w.ww.w.w.w.": ["51:33", "49:35"],
  "w.b.b.b.bb.b.b.b....b.b.b..b......w......w...w.w..w.w.w.ww.w.w.w.": ["33:24", "51:42", "44:37"],
  "w.b.b.b.bb.b.b.b....b.b.bb..........w....w...w.w..w.w.w.ww.w.w.w.": ["35:26", "51:42", "46:39"],
  "w.b.b.b.bb.b.b.b....b.b.bb........w......w...w.w..w.w.w.ww.w.w.w.": ["46:39", "49:42", "33:26"],
  "w.b.b.b.bb.b.b.b....b.b.bw........b......w...w.w..w.w.w.ww.w.w.w.": ["40:26", "24:42"],
  "w.b.b.b.bb.b.b.b..b.....b....b.b....w.w..w...w....w.w.w.ww.w.w.w.": ["35:21-39", "37:19"],
  "w.b.b.b.bb.b.b.b..b.....b....b.b..w......w.w.w.w....w.w.ww.w.w.w.": ["44:37", "46:39", "33:24"],
  "w.b.b.b.bb.b.b.b..b.....b..b...b....w.w..w...w....w.w.w.ww.w.w.w.": ["53:46", "51:42", "37:28"],
  "w.b.b.b.bb.b.b.b..b.....b..b.b......w.w..w...w....w.w.w.ww.w.w.w.": ["37:19-33"],
  "w.b.b.b.bb.b.b.b..b.....b..b.b....w...w..w.....w..w.w.w.ww.w.w.w.": ["33:19", "37:19"],
  "w.b.b.b.bb.b.b.b..b...b......b.b....w....w.w.w.w....w.w.ww.w.w.w.": ["46:37", "58:49", "56:49"],
  "w.b.b.b.bb.b.b.b..b...b......b.b....w...ww...w....w.w.w.ww.w.w.w.": ["55:46", "53:46", "49:42"],
  "w.b.b.b.bb.b.b.b..b...b......b.b..w......w.w.w.w....w.w.ww.w.w.w.": ["46:37", "58:49", "44:35"],
  "w.b.b.b.bb.b.b.b..b...b......b.b..w...w..w...w....w.w.w.ww.w.w.w.": ["37:23", "37:19"],
  "w.b.b.b.bb.b.b.b..b...b....b...b....w...ww...w....w.w.w.ww.w.w.w.": ["55:46", "51:42", "49:42"],
  "w.b.b.b.bb.b.b.b..b...b....b...b..w...w..w...w....w.w.w.ww.w.w.w.": ["37:23", "33:19"],
  "w.b.b.b.bb.b.b.b..b...b.b...........w.b..w.w.w.w....w.w.ww.w.w.w.": ["46:28", "44:30"],
  "w.b.b.b.bb.b.b.b..b...b.b.........w...b..w.w.w.w....w.w.ww.w.w.w.": ["46:28", "44:30"],
  "w.b.b.b.bb.b.b.b..b...b.b.........w.b....w.w.w.w....w.w.ww.w.w.w.": ["42:28", "44:26"],
  "w.b.b.b.bb.b.b.b..b...b.b....b......w....w...w.w..w.w.w.ww.w.w.w.": ["49:42", "46:37", "44:37"],
  "w.b.b.b.bb.b.b.b..b...b.b....b....w......w...w.w..w.w.w.ww.w.w.w.": ["49:42", "46:37", "33:24"],
  "w.b.b.b.bb.b.b.b..b...b.b..b........w....w...w.w..w.w.w.ww.w.w.w.": ["46:37", "46:39", "35:28"],
  "w.b.b.b.bb.b.b.b..b.b........b.b....w...ww...w....w.w.w.ww.w.w.w.": ["35:21", "39:21"],
  "w.b.b.b.bb.b.b.b..b.b...b...........w.w.bw...w....w.w.w.ww.w.w.w.": ["35:26", "35:28", "49:42"],
  "w.b.b.b.bb.b.b.b..b.b...b.........w......w...b.w..w.w.w.ww.w.w.w.": ["51:37", "53:35"],
  "w.b.b.b.bb.b.b.b..b.b...b.........w.b.w..w.....w..w.w.w.ww.w.w.w.": ["33:26", "33:24", "53:44"],
  "w.b.b.b.bb.b.b.b..b.b...b......b....w....w...w.w..w.w.w.ww.w.w.w.": ["46:37", "35:26", "49:42"],
  "w.b.b.b.bb.b.b.b..b.b...b......b..w......w...w.w..w.w.w.ww.w.w.w.": ["44:37", "33:26", "46:39"],
  "w.b.b.b.bb.b.b.b..b.b...b....b....w......w...w.w..w.w.w.ww.w.w.w.": ["44:37", "46:37", "49:42"],
  "w.b.b.b.bb.b.b.b..b.b.b...........w...w.bw...w....w.w.w.ww.w.w.w.": ["37:30", "33:24", "55:46"],
  "w.b.b.b.bb.b.b.b..b.b.b........b....w....w...w.w..w.w.w.ww.w.w.w.": ["46:39", "49:42", "51:42"],
  "w.b.b.b.bb.b.b.b..b.b.b........b..w......w...w.w..w.w.w.ww.w.w.w.": ["46:37", "49:42", "44:35"],
  "w.b.b.b.bb.b.b.b..b.b.b.b................w.w.w.w..w.w.w.ww.w.w.w.": ["42:33", "42:35", "40:33"]
};

// - src/bot/ai.ts
var MAN = 100;
var KING = 320;
var WIN = 1e5;
var onMainDiagonal = (i) => {
  const [r, c] = rc(i);
  return r + c === 7;
};
function evaluate(board, me) {
  let wMen = 0;
  let bMen = 0;
  let wKings = 0;
  let bKings = 0;
  for (const cell of board) {
    if (cell === 1)
      wMen++;
    else if (cell === -1)
      bMen++;
    else if (cell === 2)
      wKings++;
    else if (cell === -2)
      bKings++;
  }
  const total = wMen + bMen + wKings + bKings;
  const endgame = total <= 8;
  const sign = me === "w" ? 1 : -1;
  if (wMen === 0 && bMen === 0) {
    const loneOnDiag = (king) => board.some((c, i) => c === king && onMainDiagonal(i));
    if (wKings === 1 && bKings === 1)
      return 0;
    if (wKings === 2 && bKings === 1 || wKings === 1 && bKings === 2)
      return 0;
    if (wKings === 3 && bKings === 1)
      return loneOnDiag(-2) ? 0 : sign * (900 + mainDiagHold(board, 2));
    if (wKings === 1 && bKings === 3)
      return loneOnDiag(2) ? 0 : -sign * (900 + mainDiagHold(board, -2));
  }
  let score = 0;
  for (let i = 0;i < 64; i++) {
    const cell = board[i];
    if (cell === 0)
      continue;
    const color = colorOf(cell);
    const [r, c] = rc(i);
    let v;
    if (isKing(cell)) {
      v = KING;
      v += 6 - (Math.abs(3.5 - r) + Math.abs(3.5 - c));
      if (r + c === 7)
        v += endgame ? 22 : 6;
    } else {
      const progress = color === "w" ? 7 - r : r;
      v = MAN + progress * (endgame ? 9 : 5);
      if (progress === 0 && !endgame)
        v += 12;
      if (c >= 2 && c <= 5 && progress >= 2 && progress <= 5)
        v += 3;
      if (endgame && progress === 6)
        v += 15;
    }
    score += color === me ? v : -v;
  }
  if (endgame) {
    const wMat = wMen * MAN + wKings * KING;
    const bMat = bMen * MAN + bKings * KING;
    const lead = me === "w" ? wMat - bMat : bMat - wMat;
    if (lead >= MAN)
      score += Math.round((16 - total) * lead / 60);
    else if (lead <= -MAN)
      score -= Math.round((16 - total) * -lead / 60);
  }
  return score;
}
function mainDiagHold(board, king) {
  let n = 0;
  for (let i = 0;i < 64; i++)
    if (board[i] === king && onMainDiagonal(i))
      n++;
  return n * 30;
}
var ZOB = (() => {
  let s = 2654435769;
  const t = new Uint32Array(64 * 5 * 2 + 4);
  for (let i = 0;i < t.length; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    t[i] = s >>> 0;
  }
  return t;
})();
function hashOf(board, color) {
  let a = color === "w" ? ZOB[640] : ZOB[642];
  let b = color === "w" ? ZOB[641] : ZOB[643];
  for (let i = 0;i < 64; i++) {
    const c = board[i];
    if (c === 0)
      continue;
    const k = (i * 5 + (c + 2)) * 2;
    a ^= ZOB[k];
    b ^= ZOB[k + 1];
  }
  return (a >>> 0) * 2097152 + (b & 2097151);
}
var moveKey = (m) => m.from * 4096 + m.to * 64 + m.path.length * 8 + Math.min(7, m.captures.length);
var TT_MAX = 300000;
function orderMoves(moves, first = -1) {
  return moves.map((m) => ({ m, k: (moveKey(m) === first ? 1000 : 0) + m.captures.length * 10 + (m.promotes ? 8 : 0) })).sort((a, b) => b.k - a.k).map((x) => x.m);
}

class Searcher {
  deadline;
  tt;
  nodes = 0;
  aborted = false;
  constructor(deadline, tt = null) {
    this.deadline = deadline;
    this.tt = tt;
  }
  negamax(board, color, depth, alpha, beta, ply) {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline)
      this.aborted = true;
    if (this.aborted)
      return 0;
    const moves = legalMovesFor(board, color);
    if (moves.length === 0)
      return -WIN + ply;
    if (depth <= 0 && !(moves[0].captures.length > 0 && ply < 24))
      return evaluate(board, color);
    const tt = this.tt;
    let key = 0;
    let first = -1;
    const alpha0 = alpha;
    if (tt) {
      key = hashOf(board, color);
      const e = tt.get(key);
      if (e) {
        first = e.m;
        if (e.d >= depth && Math.abs(e.v) < WIN / 2) {
          if (e.f === 0)
            return e.v;
          if (e.f === 1 && e.v > alpha)
            alpha = e.v;
          else if (e.f === 2 && e.v < beta)
            beta = e.v;
          if (alpha >= beta)
            return e.v;
        }
      }
    }
    let best = -Infinity;
    let bestKey = -1;
    for (const m of orderMoves(moves, first)) {
      const next = applyToBoard(board, m);
      const v = -this.negamax(next, color === "w" ? "b" : "w", depth - 1, -beta, -alpha, ply + 1);
      if (this.aborted)
        return 0;
      if (v > best) {
        best = v;
        bestKey = moveKey(m);
      }
      if (best > alpha)
        alpha = best;
      if (alpha >= beta)
        break;
    }
    if (tt) {
      if (tt.size > TT_MAX)
        tt.clear();
      tt.set(key, { d: depth, v: best, f: best <= alpha0 ? 2 : best >= beta ? 1 : 0, m: bestKey });
    }
    return best;
  }
}
function scoreRoot(board, color, moves, depth, s) {
  const out = [];
  let alpha = -Infinity;
  for (const m of moves) {
    const v = -s.negamax(applyToBoard(board, m), color === "w" ? "b" : "w", depth - 1, -Infinity, -alpha + 0, 1);
    if (s.aborted)
      return null;
    out.push({ m, v });
    if (v > alpha)
      alpha = v;
  }
  return out;
}
var pieceCount = (board) => board.reduce((n, c) => n + (c === 0 ? 0 : 1), 0);
function rankMoves(board, color, timeMs) {
  const moves = legalMovesFor(board, color);
  if (moves.length <= 1)
    return moves.map((m) => ({ m, v: 0, depth: 0 }));
  const deadline = Date.now() + timeMs;
  const tt = new Map;
  const maxDepth = pieceCount(board) <= 8 ? 30 : 16;
  let ordered = orderMoves(moves);
  let last = ordered.map((m) => ({ m, v: 0, depth: 0 }));
  for (let depth = 2;depth <= maxDepth; depth++) {
    const s = new Searcher(deadline, tt);
    const scored = scoreRoot(board, color, ordered, depth, s);
    if (!scored)
      break;
    scored.sort((a, b) => b.v - a.v);
    last = scored.map((x) => ({ ...x, depth }));
    ordered = scored.map((x) => x.m);
    if (scored[0].v > WIN / 2)
      break;
    if (Date.now() > deadline)
      break;
  }
  return last;
}
function bookMove(state, rnd) {
  const entry = BOOK[positionKey(state.board, state.turn)];
  if (!entry || entry.length === 0)
    return null;
  const pick = entry.length > 1 && rnd() < 0.3 ? entry[1 + Math.floor(rnd() * (entry.length - 1))] : entry[0];
  const legal = legalMovesFor(state.board, state.turn);
  return legal.find((m) => `${m.from}:${m.path.join("-")}` === pick) ?? legal.find((m) => `${m.from}:${m.path.join("-")}` === entry[0]) ?? null;
}
function chooseMove(state, level, opts = {}) {
  const rnd = opts.random ?? Math.random;
  const color = state.turn;
  const moves = legalMovesFor(state.board, color);
  if (moves.length === 0)
    return null;
  if (moves.length === 1)
    return moves[0];
  if (level === "easy") {
    if (rnd() < 0.7)
      return moves[Math.floor(rnd() * moves.length)];
    const s = new Searcher(Infinity);
    const scored = scoreRoot(state.board, color, orderMoves(moves), 1, s);
    scored.sort((a, b) => b.v - a.v);
    return scored[0].m;
  }
  if (level === "medium") {
    const s = new Searcher(Date.now() + (opts.timeMs ?? 600));
    const scored = scoreRoot(state.board, color, orderMoves(moves), 3, s);
    if (!scored)
      return moves[Math.floor(rnd() * moves.length)];
    const top = Math.max(...scored.map((x) => x.v));
    const near = scored.filter((x) => top - x.v <= 8);
    return near[Math.floor(rnd() * near.length)].m;
  }
  if (opts.book !== false) {
    const b = bookMove(state, rnd);
    if (b)
      return b;
  }
  return rankMoves(state.board, color, opts.timeMs ?? 700)[0].m;
}
function noviceMove(state, skill, rnd = Math.random) {
  const color = state.turn;
  const moves = legalMovesFor(state.board, color);
  if (moves.length <= 1)
    return moves[0] ?? null;
  const k = Math.max(0, Math.min(8, Math.round(skill)));
  if (rnd() < 0.25 + k * 0.06) {
    const b = bookMove(state, rnd);
    if (b)
      return b;
  }
  const overlooks = rnd() < (8 - k) * 0.035 + (k === 0 ? 0.15 : 0);
  const depth = overlooks ? 1 : k <= 2 ? 2 : k <= 5 ? 3 : 4;
  const noise = 6 + (8 - k) * 7;
  const other = color === "w" ? "b" : "w";
  const s = new Searcher(Date.now() + 350);
  let best = null;
  let bestV = -Infinity;
  for (const m of orderMoves(moves)) {
    const v = -s.negamax(applyToBoard(state.board, m), other, depth - 1, -Infinity, Infinity, overlooks ? 24 : 1);
    if (s.aborted)
      break;
    const felt = v + (rnd() + rnd() + rnd() - 1.5) * 2 * noise;
    if (felt > bestV) {
      bestV = felt;
      best = m;
    }
  }
  return best ?? moves[Math.floor(rnd() * moves.length)];
}
function hintFor(state) {
  return chooseMove(state, "hard", { timeMs: 350 });
}
return { chooseMove, rankMoves, noviceMove };
})();
