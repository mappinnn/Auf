import { describe, expect, it } from 'vitest';
import { SETS } from '../src/algs/library';
import { applyTurns, type Facelets } from '../src/cube/model';
import { formatAlg, isRotation, parseAlg, resolve } from '../src/cube/notation';
import { Lesson } from '../src/train/lesson';
import { splitAlg } from '../src/train/parts';
import { randomTarget } from '../src/train/setup';

const HOLD = { up: 'D', front: 'F' } as const;
const all = SETS.flatMap(({ cases }) => cases.flatMap((item) => item.algs.map((alg) => ({ item, alg }))));

describe('the parts of an algorithm', () => {
  it('make up the whole of it and are never long', () => {
    for (const { alg } of all) {
      const parts = splitAlg(alg);
      expect(formatAlg(parts.flat())).toBe(formatAlg(parseAlg(alg)));
      parts.forEach((part, i) => {
        const turns = part.filter((move) => !isRotation(move)).length;
        expect(turns, alg).toBeGreaterThanOrEqual(2);
        expect(turns, alg).toBeLessThanOrEqual(6);
        // Turning the whole cube prepares what comes next.
        if (i < parts.length - 1) expect(isRotation(part.at(-1)!), alg).toBe(false);
      });
    }
  });

  it('end where a thought ends', () => {
    const split = (alg: string) => splitAlg(alg).map(formatAlg);
    expect(split("R U R' U' R' F R F'")).toEqual(["R U R' U'", "R' F R F'"]);
    expect(split("F R U R' U' F' f R U R' U' f'")).toEqual(["F R U R' U' F'", "f R U R' U' f'"]);
    expect(split("(R U' R') U2 (R U R')")).toEqual(["R U' R'", "U2 R U R'"]);
    expect(split("x R2 F R F' R U2 r' U r U2")).toHaveLength(2);
    expect(split("R U R'")).toEqual(["R U R'"]);
    // Turns of both hands at once belong together, even after something that many algorithms share.
    expect(split("R' U' R (U D') R2 U R' U R U' R U' R2 D").some((part) => / ?U$/.test(part))).toBe(false);
  });

  it('never come to their end early', () => {
    for (const { item, alg } of all) {
      const start = randomTarget(item, alg, HOLD, 0);
      const parts = splitAlg(alg);
      parts.forEach((_, i) => {
        const { turns } = resolve(parts.slice(0, i + 1).flat(), HOLD);
        const goal = applyTurns(start, turns);
        let facelets: Facelets = start;
        turns.slice(0, -1).forEach((turn) => {
          facelets = applyTurns(facelets, [turn]);
          expect(facelets === goal, `${item.id}: ${alg}`).toBe(false);
        });
      });
    }
  });
});

describe('a lesson', () => {
  const lesson = () => new Lesson("R U R' U' R' F R F'");

  it('shows a part, asks for it, and then goes on with everything so far', () => {
    const now = lesson();
    expect(now).toMatchObject({ part: 0, isShown: true, run: "R U R' U'", before: 0, isLast: false, times: 2 });
    now.complete(true);
    expect(now).toMatchObject({ isShown: false, right: 0 });
    now.complete(true);
    expect(now.isKnown).toBe(false);
    now.complete(true);
    expect(now.isKnown).toBe(true);
    expect(now.next()).toBe(true);
    expect(now).toMatchObject({ part: 1, isShown: true, right: 0, run: "R U R' U' R' F R F'", before: 4, isLast: true, times: 3 });
    for (let i = 0; i < 4; i++) now.complete(true);
    expect(now.isKnown).toBe(true);
    expect(now.next()).toBe(false);
  });

  it('wants the runs in a row, and shows the part again after a while', () => {
    const now = lesson();
    now.complete(true);
    now.complete(true);
    now.complete(false);
    expect(now).toMatchObject({ right: 0, isShown: false });
    now.complete(true);
    now.fail();
    expect(now).toMatchObject({ right: 0, isShown: false });
    now.fail();
    expect(now.isShown).toBe(true);
    // Going wrong while it is shown changes nothing.
    now.fail();
    now.fail();
    expect(now.isShown).toBe(true);
    now.complete(false);
    expect(now).toMatchObject({ isShown: false, right: 0 });
  });

  it('can be repeated with one more run', () => {
    const now = lesson();
    for (let i = 0; i < 3; i++) now.complete(true);
    now.repeat();
    expect(now.isKnown).toBe(false);
    now.complete(true);
    expect(now.isKnown).toBe(true);
  });
});
