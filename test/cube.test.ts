import { describe, expect, it } from 'vitest';
import { FACES, HOLDS, rotateHold, type Hold } from '../src/cube/geometry';
import { applyTurns, asMade, formatTurns, parseTurns, seenFrom, SOLVED } from '../src/cube/model';
import { formatAlg, NotationError, parseAlg, performAlg, resolve } from '../src/cube/notation';
import { isMixed } from '../src/cube/pieces';
import { isReached } from '../src/cube/stages';
import { isRealCube } from '../src/cube/validate';
import Cube from '../src/vendor/cubejs/cube.js';

const HOLD: Hold = { up: 'U', front: 'F' };
const turnsOf = (alg: string, hold = HOLD) => formatTurns(resolve(parseAlg(alg), hold).turns);
const perform = (alg: string, hold = HOLD) => performAlg(SOLVED, parseAlg(alg), hold);

describe('turning the cube', () => {
  it('matches the independent cubejs library on long random sequences', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 50; round++) {
      const text = Array.from({ length: 40 }, () => FACES[random(6)] + ['', '2', "'"][random(3)]).join(' ');
      expect(applyTurns(SOLVED, parseTurns(text))).toBe(new Cube().move(text).asString());
    }
  });

  it('looks solved from every side when it is solved', () => {
    for (const hold of HOLDS) expect(seenFrom(SOLVED, hold)).toBe(SOLVED);
  });

  it('gives every way to hold a cube a consistent view', () => {
    for (const hold of HOLDS) {
      const seen = seenFrom(perform("R U R' F2 D", hold), hold);
      expect(seen).toBe(perform("R U R' F2 D"));
    }
  });

  it('tells impossible cubes apart', () => {
    expect(isRealCube(SOLVED)).toBe(true);
    const swapped = [...SOLVED];
    [swapped[10], swapped[19]] = [swapped[19], swapped[10]]; // two edges change places
    expect(isRealCube(swapped.join(''))).toBe(false);
  });
});

describe('the turns of a cube that tells quarter turns', () => {
  const made = (quarters: string) => formatTurns(asMade(parseTurns(quarters)));

  it('are put together to half turns', () => {
    expect(made("R R U' U' F")).toBe('R2 U2 F');
    // Both sides of a middle layer at the same time.
    expect(made("R L' R L' U")).toBe('R2 L2 U');
    expect(made('R U R')).toBe('R U R');
    expect(made("R R R'")).toBe("R2 R'");
  });

  it('stay when they are taken back', () => {
    expect(made("R R' U")).toBe("R R' U");
    expect(made("L U B B' U' L'")).toBe("L U B B' U' L'");
  });
});

describe('a mixed cube', () => {
  const after = (turns: string) => isMixed(applyTurns(SOLVED, parseTurns(turns)));

  it('is far from solved', () => {
    expect(after("R U2 F' L D B2 R' F L2 U' B D' R F2 L' U R2 B' D L")).toBe(true);
    for (const turns of ['', 'R', "R U'", "R U F'", "R U F' L"]) expect(after(turns)).toBe(false);
    // One algorithm is left, or the first two layers are.
    expect(after("R U R' U R U2 R'")).toBe(false);
    expect(after("R U R' U' L' U' L U B U B' U' F U2 F'")).toBe(false);
  });

  it('has no cross', () => {
    // The cross at the bottom stays, whatever is done with the pairs.
    const slots = "R U R' U' F' U' F U L U L' U2 B U' B' ";
    expect(after(slots.repeat(5) + "R U' R' U L' U L")).toBe(false);
  });
});

describe('notation', () => {
  it('reads brackets, repeats, wide turns and typographic quotes', () => {
    expect(formatAlg(parseAlg("(U R U’ R')3"))).toBe("U R U' R' U R U' R' U R U' R'");
    expect(formatAlg(parseAlg("Rw U2' [r’ F] R3"))).toBe("r U2 r' F R'");
    // The keyboard of a phone writes capital letters.
    expect(formatAlg(parseAlg("Y R U X2 Z'"))).toBe("y R U x2 z'");
  });

  it('explains what is wrong', () => {
    for (const bad of ['R U Q', '(R U', 'R U)', "R'' U", 'R4', '((R))']) {
      expect(() => parseAlg(bad), bad).toThrow(NotationError);
    }
  });

  it('knows what a cube reports for wide turns and slices', () => {
    expect(turnsOf('r')).toBe('L');
    expect(turnsOf('M')).toBe("R L'");
    expect(turnsOf('S')).toBe("F' B");
    expect(turnsOf('E')).toBe("U D'");
    // After x the front face is where the top was.
    expect(turnsOf('x U')).toBe('F');
    expect(turnsOf('y R')).toBe('B');
    expect(turnsOf('z U')).toBe('L');
    expect(turnsOf('r U')).toBe('L F');
  });

  it('agrees with well-known identities', () => {
    // Wide turn = opposite face plus rotation, slice = the difference of the two.
    expect(turnsOf("r R' M")).toBe("L R' R L'");
    expect(perform("R U R' U' R U R' U' R U R' U' R U R' U' R U R' U' R U R' U'")).toBe(SOLVED);
    // The H permutation twice.
    expect(perform('M2 U M2 U2 M2 U M2 M2 U M2 U2 M2 U M2')).toBe(SOLVED);
    // Conjugating with a rotation.
    expect(perform("y L' U' L y'")).toBe(perform("F' U' F"));
  });

  it('rotations have order four and return to the start', () => {
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(rotateHold(HOLD, axis, 4)).toEqual(HOLD);
      expect(rotateHold(HOLD, axis, 1)).not.toEqual(HOLD);
    }
  });
});

describe('stages', () => {
  it('accepts a last layer that only needs a final turn', () => {
    expect(isReached(perform('U'), 'pll', 'D')).toBe(true);
    expect(isReached(perform('R'), 'f2l', 'D')).toBe(false);
  });

  it('knows how far common algorithms leave the cube', () => {
    const tPerm = perform("R U R' U' R' F R2 U' R' U' R U R' F'");
    expect(isReached(tPerm, 'oll', 'D')).toBe(true);
    expect(isReached(tPerm, 'pll-corners', 'D')).toBe(false);
    const uPerm = perform('M2 U M U2 M\' U M2');
    expect(isReached(uPerm, 'pll-corners', 'D')).toBe(true);
    expect(isReached(uPerm, 'pll', 'D')).toBe(false);
    const sune = perform("R U R' U R U2 R'");
    expect(isReached(sune, 'oll-edges', 'D')).toBe(true);
    expect(isReached(sune, 'oll', 'D')).toBe(false);
  });
});
