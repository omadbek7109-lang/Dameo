import { describe, expect, test } from 'bun:test';
import { SeyfMatch, afterGuess, afterTimeout, afterX2, botGuess, fitting, newState, reliable, score, unknownPlaces, type Guess, type SeyfLevel } from './seyf.ts';

const g = (c: string, code: string): Guess => ({ c, ...score(c, code) });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Seyf rules', () => {
  test('answers count a repeated digit only as often as it is in the code', () => {
    expect(score('1111', '1222')).toEqual({ a: 1, b: 0 });
    expect(score('4173', '4725')).toEqual({ a: 1, b: 1 });
    expect(score('1122', '2211')).toEqual({ a: 0, b: 4 });
    expect(score('1111', '1111')).toEqual({ a: 4, b: 0 });
    expect(score('1200', '0012')).toEqual({ a: 0, b: 4 });
  });
  test('Lupa opens only what the answers do not settle', () => {
    expect(unknownPlaces([])).toEqual([0, 1, 2, 3]);
    expect(unknownPlaces([g('1111', '1111')])).toEqual([]);
  });
  test('the starter opens the safe: the other side has one last try', () => {
    let s = afterGuess(newState('me'), g('1234', '1234'));
    expect([s.solved, s.turn, s.result]).toEqual(['me', 'op', null]);
    expect(afterGuess(s, g('0000', '5555')).result).toBe('me');
    expect(afterTimeout(s).result).toBe('me');
    expect(afterGuess(s, g('5555', '5555')).result).toBe('draw');
    s = afterGuess(newState('me'), g('0000', '1234'));
    expect(afterGuess(s, g('5555', '5555')).result).toBe('op'); // the second player opens first → wins at once
  });
  test('2x yurish: the opponent misses one turn, but never his last try', () => {
    let s = afterX2(newState('me'));
    s = afterGuess(s, g('0000', '1234'));
    expect(s.turn).toBe('me');
    s = afterGuess(s, g('0001', '1234'));
    expect(s.turn).toBe('op');
    s = afterGuess(afterX2(newState('me')), g('1234', '1234'));
    expect([s.turn, s.solved]).toEqual(['op', 'me']);
  });
  test('bots: always a possible code, every level gets there', () => {
    const avg: Record<string, number> = {};
    for (const lvl of ['easy', 'medium', 'hard'] as SeyfLevel[]) {
      let n = 0;
      for (const code of ['1111', '7747', '0285', '5382', '9900', '0123']) {
        const log: Guess[] = [];
        while (!log.some((x) => x.a === 4) && log.length < 80) log.push(g(botGuess(log, lvl, null), code));
        expect(log.at(-1)!.a).toBe(4);
        n += log.length;
      }
      avg[lvl] = n / 6;
    }
    expect(avg.hard).toBeLessThan(avg.easy);
    expect(fitting([g('1234', '1235')]).includes('1235')).toBe(true);
  });
});

/** two phones; `loss` = share of messages that never arrive */
function pair(loss: number) {
  const L: Array<Set<(e: string, p: any) => void>> = [new Set(), new Set()];
  return [0, 1].map((me) => ({
    send(e: string, p: any = {}) {
      if (Math.random() < loss) return;
      const m = JSON.parse(JSON.stringify(p));
      setTimeout(() => L[1 - me].forEach((f) => f(e, m)), Math.random() * 6);
    },
    on(cb: (e: string, p: any) => void) {
      L[me].add(cb);
      return () => L[me].delete(cb);
    },
  }));
}

describe('Seyf online', () => {
  test('a lossy link still delivers everything once and in order', async () => {
    const [a, b] = pair(0.4);
    const got: number[] = [];
    const la = reliable(a, () => {}, 10);
    const lb = reliable(b, (e) => got.push(e.n), 10);
    for (let n = 1; n <= 30; n++) la.send({ n });
    for (let i = 0; i < 200 && got.length < 30; i++) await wait(10);
    la.close();
    lb.close();
    expect(got).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });

  const play = async (loss: number, lie = false) => {
    const rooms = pair(loss);
    let paid = [0, 0];
    let coins = [0, 0];
    const M = rooms.map(
      (room, i) =>
        new SeyfMatch({ room, first: i === 0 ? 'me' : 'op', speed: 60, pay: () => (paid[i]++, true), payPower: () => coins[i]++, change: () => {}, sound: () => {} }),
    );
    if (lie) {
      // phone 1 always answers "nothing is right"
      const link = (M[1] as any).link;
      const send = link.send;
      link.send = (e: any) => send(e.t === 'r' ? { t: 'r', a: 0, b: 0 } : e);
    }
    const codes = ['1111', '7747'];
    M.forEach((m, i) => {
      for (const d of codes[i]) m.type(d);
      m.ok();
    });
    for (let t = 0; t < 4000 && !M.every((m) => m.phase === 'over' && m.opCode); t++) {
      M.forEach((m, i) => {
        if (!m.myTurn) return;
        if (i === 0 && m.s.log.me.length === 1 && m.canX2()) m.useX2();
        if (i === 1 && m.s.log.me.length === 1 && m.canLupa()) m.useLupa();
        if (i === 1 && m.s.log.me.length === 2 && Math.random() < 0.5) return; // sometimes thinks longer
        const c = lie ? (i === 1 ? codes[0] : '7700') : (fitting(m.s.log.me, m.s.lupa.me)[0] ?? '9999');
        m.erase(), m.erase(), m.erase(), m.erase();
        if (lie && i === 1 && m.s.log.me.length < 2) for (const d of '0000') m.type(d);
        else for (const d of c) m.type(d);
        m.ok();
      });
      await wait(3);
    }
    await wait(30);
    M.forEach((m) => m.destroy());
    return { M, paid, coins };
  };
  test('two phones agree on every step and on the result, also on a bad connection', async () => {
    for (const loss of [0, 0.3]) {
      const { M, paid, coins } = await play(loss);
      const [a, b] = M;
      expect([a.phase, b.phase]).toEqual(['over', 'over']);
      expect(a.s.log.me).toEqual(b.s.log.op);
      expect(a.s.log.op).toEqual(b.s.log.me);
      const flip = { me: 'op', op: 'me', draw: 'draw' } as const;
      expect(b.s.result).toBe(flip[a.s.result!]);
      expect([a.opCode, b.opCode]).toEqual(['7747', '1111']);
      expect([a.cheat, b.cheat]).toEqual([false, false]);
      expect(paid).toEqual([1, 1]);
      expect(coins[0]).toBe(a.s.x2.me ? 1 : 0);
      expect(coins[1]).toBe(b.s.lupa.me ? 1 : 0);
    }
  });
  test('a phone that answers wrongly is found out at the end and loses', async () => {
    const { M } = await play(0, true);
    expect(M[0].cheat).toBe(true);
    expect(M[0].s.result).toBe('me');
    expect(M[1].cheat).toBe(false);
  });
  test('the opponent sees my guess digit by digit, but never the code I lock', async () => {
    const rooms = pair(0);
    const sent: any[] = [];
    rooms.forEach((r, i) => {
      const send = r.send;
      r.send = (e: string, p?: any) => (sent.push([i, e, p]), send(e, p));
    });
    const [a, b] = rooms.map((room, i) => new SeyfMatch({ room, first: i === 0 ? 'me' : 'op', speed: 20, pay: () => true, payPower: () => {}, change: () => {}, sound: () => {} }));
    for (const d of '1840') a.type(d);
    for (const d of '7747') b.type(d);
    await wait(20);
    expect(JSON.stringify(sent)).not.toMatch(/1840|7747|184|774/);
    expect([a.input, b.input]).toEqual(['1840', '7747']);
    a.ok(), b.ok();
    for (let i = 0; i < 100 && !(a.phase === 'play' && b.phase === 'play'); i++) await wait(5);
    a.type('1');
    await wait(15);
    expect(b.input).toBe('1');
    a.type('6'), a.type('7'), a.erase();
    await wait(15);
    expect(b.input).toBe('16');
    b.type('9'); // not his turn: nothing happens on either phone
    await wait(15);
    expect([a.input, b.input]).toEqual(['16', '16']);
    a.type('7'), a.type('2'), a.ok();
    for (let i = 0; i < 200 && !b.myTurn; i++) await wait(5);
    b.type('5'); // may reach the other phone while the last answer is still on its screen
    await wait(120);
    expect(a.input).toBe('5');
    a.destroy(), b.destroy();
  });
  test('the opponent leaves → win', () => {
    const [r] = pair(0);
    const m = new SeyfMatch({ room: r, first: 'me', pay: () => true, payPower: () => {}, change: () => {}, sound: () => {} });
    m.left();
    expect([m.phase, m.s.result, m.gone]).toEqual(['over', 'me', true]);
    m.destroy();
  });
});
