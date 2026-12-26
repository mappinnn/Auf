import { describe, expect, it } from 'vitest';
import { FACES } from '../src/cube/geometry';
import { appendTurn, applyTurns, formatTurns, invert, parseTurns, simplify, SOLVED } from '../src/cube/model';
import { isRealCube } from '../src/cube/validate';
import { findRoute, findRoutes, randomScramble } from '../src/scramble/solver';
import { ScrambleTracker } from '../src/scramble/tracker';

const after = (alg: string, from = SOLVED) => applyTurns(from, parseTurns(alg));

function track(scramble: string, done: string, from = SOLVED) {
  const tracker = new ScrambleTracker(from, parseTurns(scramble));
  let facelets = from;
  for (const turn of parseTurns(done)) {
    facelets = applyTurns(facelets, [turn]);
    tracker.turn(turn, facelets);
  }
  return { done: tracker.done, fix: formatTurns(tracker.fix), complete: tracker.complete };
}

describe('turns', () => {
  it('merges turns that belong together', () => {
    expect(formatTurns(simplify(parseTurns("R R U U' L R' R R")))).toBe("R' L");
    expect(formatTurns(simplify(parseTurns('R L R')))).toBe('R2 L');
    expect(appendTurn(parseTurns('R'), parseTurns("R'")[0])).toEqual([]);
  });

  it('inverts a sequence', () => {
    expect(formatTurns(invert(parseTurns("R U2 F'")))).toBe("F U2 R'");
  });

  it('recognises impossible cubes', () => {
    expect(isRealCube(SOLVED)).toBe(true);
    expect(isRealCube(after("R U2 F' L D B2"))).toBe(true);
    expect(isRealCube('U'.repeat(54))).toBe(false);
    const flippedEdge = [...SOLVED];
    [flippedEdge[5], flippedEdge[10]] = [flippedEdge[10], flippedEdge[5]];
    expect(isRealCube(flippedEdge.join(''))).toBe(false);
  });
});

describe('solver', () => {
  it('creates scrambles that lead to their target', () => {
    for (let i = 0; i < 25; i++) {
      const { turns, target } = randomScramble();
      expect(applyTurns(SOLVED, turns)).toBe(target);
      expect(turns.length).toBeLessThanOrEqual(22);
    }
  });

  it('finds different ways to one position, the shortest first', () => {
    // For a few positions the solver knows hardly more than one way, so this looks at several.
    const ways = [1, 2, 3, 4].map(() => {
      const { target } = randomScramble();
      const routes = findRoutes(SOLVED, [target], 6, 60_000);
      expect(routes.length).toBe(6);
      routes.forEach((route) => expect(applyTurns(SOLVED, route)).toBe(target));
      expect(routes.map(({ length }) => length)).toEqual(routes.map(({ length }) => length).sort((a, b) => a - b));
      return new Set(routes.map(formatTurns)).size;
    });
    expect(Math.max(...ways)).toBeGreaterThan(2);
  });

  it('finds a way between any two positions', () => {
    for (let i = 0; i < 25; i++) {
      const [from, to] = [randomScramble().target, randomScramble().target];
      expect(applyTurns(from, findRoute(from, to))).toBe(to);
    }
    expect(findRoute(SOLVED, SOLVED)).toEqual([]);
  });

  it('takes the shortest way to something near, and never goes on after the goal', () => {
    const { target } = randomScramble();
    const turns = FACES.flatMap((face) => ([1, 2, 3] as const).map((amount) => ({ face, amount })));
    for (const turn of turns) expect(findRoute(applyTurns(target, [turn]), target)).toEqual(invert([turn]));
    for (let i = 0; i < 18; i++) {
      const length = 2 + (i % 9);
      const from = applyTurns(target, simplify(Array.from({ length }, () => turns[Math.floor(Math.random() * 18)])));
      if (from === target) continue; // the turns cancelled each other
      const shortest = findRoute(from, target);
      if (length <= 3) expect(shortest.length).toBeLessThanOrEqual(length);
      for (const route of [shortest, ...findRoutes(from, [target], 2, 60_000)]) {
        expect(applyTurns(from, route)).toBe(target);
        for (let n = 0; n < route.length; n++) expect(applyTurns(from, route.slice(0, n)) === target).toBe(false);
      }
    }
  });
});

describe('following a scramble', () => {
  it('counts turns and accepts half turns in both directions', () => {
    expect(track("R U2 F'", 'R')).toEqual({ done: 1, fix: '', complete: false });
    expect(track("R U2 F'", 'R U')).toEqual({ done: 1, fix: '', complete: false });
    expect(track("R U2 F'", "R U' U' F'")).toEqual({ done: 3, fix: '', complete: true });
  });

  it('accepts opposite layers in the other order', () => {
    expect(track("U D' R", "D'")).toMatchObject({ done: 0, fix: '' });
    expect(track("U D' R", "D' U")).toMatchObject({ done: 2, fix: '' });
  });

  it('shows how to get back on track', () => {
    expect(track('R U', 'R F').fix).toBe("F'");
    expect(track('R U', "R F D'").fix).toBe("D F'");
    expect(track('R U', "R'").fix).toBe('R2');
    expect(track('R U', 'R R').fix).toBe("R'");
    expect(track('R U', "R F F'")).toMatchObject({ done: 1, fix: '' });
  });
});

describe('the next turn', () => {
  function follow(scramble: string, done: string) {
    const turns = parseTurns(scramble);
    const tracker = new ScrambleTracker(SOLVED, turns);
    let facelets = SOLVED;
    for (const turn of parseTurns(done)) {
      facelets = applyTurns(facelets, [turn]);
      tracker.turn(turn, facelets);
    }
    return { next: turns[tracker.next] && formatTurns([turns[tracker.next]]), halfway: tracker.halfway };
  }

  it('fits opposite layers in either order', () => {
    expect(follow("U2 D' F", '')).toEqual({ next: 'U2', halfway: false });
    expect(follow("U2 D' F", "D'")).toEqual({ next: 'U2', halfway: false });
    expect(follow("U2 D' F", "D' U")).toEqual({ next: 'U2', halfway: true });
    expect(follow("U2 D' F", "D' U U")).toEqual({ next: 'F', halfway: false });
    expect(follow('R2 L2 U', 'L R R')).toEqual({ next: 'L2', halfway: true });
    expect(follow('R2 L2 U', 'R')).toEqual({ next: 'R2', halfway: true });
    expect(follow('R U2', 'R U')).toEqual({ next: 'U2', halfway: true });
  });

  it('always leads to the end, whatever somebody does in between', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 500; i++) {
      // Many opposite layers, because they are the hard part.
      const names = [...'RLUDFB'];
      const turns = simplify(
        Array.from({ length: 12 }, () => names[Math.floor(random() * 6)]).flatMap((face, n) =>
          parseTurns([face, `${face}2`, `${face}'`][(n + i) % 3]),
        ),
      );
      const target = applyTurns(SOLVED, turns);
      const tracker = new ScrambleTracker(SOLVED, turns);
      let facelets = SOLVED;
      let steps = 0;
      while (!tracker.complete && steps++ < 120) {
        const open = tracker.fix[0] ?? turns[tracker.next];
        const other = turns[tracker.next + 1];
        // Now and then, a wrong turn or the turn after the next one first.
        const face = random() < 0.05 ? 'F' : random() < 0.2 && other ? other.face : open.face;
        const amount = face === open.face && open.amount !== 2 ? open.amount : 1;
        const turn = { face, amount } as const;
        facelets = applyTurns(facelets, [turn]);
        tracker.turn(turn, facelets);
      }
      expect(tracker.complete, formatTurns(turns)).toBe(true);
      expect(facelets).toBe(target);
    }
  });
});

describe('remaining turns', () => {
  it('always lead from where the cube is to the end of the scramble', () => {
    const scramble = parseTurns("R U2 L R' F D2 B'");
    const target = applyTurns(SOLVED, scramble);
    for (const done of ['', 'R', 'R U', "R U'", 'R2', "R U2 R' L", 'R F', 'R U2 L R', 'B D F U', "R U2 L R' F D"]) {
      const tracker = new ScrambleTracker(SOLVED, scramble);
      let facelets = SOLVED;
      for (const turn of parseTurns(done)) {
        facelets = applyTurns(facelets, [turn]);
        tracker.turn(turn, facelets);
      }
      expect(applyTurns(facelets, tracker.remaining), done).toBe(target);
    }
  });
});
