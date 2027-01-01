import { describe, expect, it } from 'vitest';
import { describeMove, explainLetters } from '../src/cube/letters';
import { applyTurns, SOLVED } from '../src/cube/model';
import { parseAlg, resolve } from '../src/cube/notation';
import { SETS } from '../src/algs/library';

describe('the letters in words', () => {
  it('tells the direction from where somebody has to look', () => {
    expect(explainLetters(["R'"])).toBe("R': turn the right side anticlockwise.");
    expect(explainLetters(["y'", 'L'])).toBe("y': turn the whole cube to the right. L: turn the left side clockwise, seen from the left.");
    expect(explainLetters(['f2'])).toBe('f2: turn the front two layers halfway round.');
    expect(explainLetters(['M'])).toBe('M: turn the middle layer between left and right down.');
  });

  it('knows every letter of the library', () => {
    const letters = new Set(SETS.flatMap(({ cases }) => cases.flatMap(({ algs }) => algs.flatMap((alg) => parseAlg(alg)))).map(({ name, amount }) => `${name}${['', '', '2', "'"][amount]}`));
    expect(letters.size).toBeGreaterThan(20);
    for (const letter of letters) expect(explainLetters([letter])).not.toMatch(/undefined/);
  });

  it('says the right way for the whole cube and the middle layers', () => {
    const hold = { up: 'U', front: 'F' } as const;
    // "To the left" brings the right side to the front, "away from you" the front to the top, "clockwise" the left to the top.
    expect([resolve(parseAlg('y'), hold).hold, describeMove({ name: 'y', amount: 1 })]).toEqual([{ up: 'U', front: 'R' }, 'the whole cube to the left']);
    expect([resolve(parseAlg('x'), hold).hold, describeMove({ name: 'x', amount: 1 })]).toEqual([{ up: 'F', front: 'D' }, 'the whole cube away from you']);
    expect([resolve(parseAlg('z'), hold).hold, describeMove({ name: 'z', amount: 1 })]).toEqual([{ up: 'L', front: 'F' }, 'the whole cube clockwise']);
    /** The colour that a middle layer brings to a side. The cube turns in the hands meanwhile, so it is compared with its centres. */
    const brings = (alg: string) => {
      const { turns, hold: after } = resolve(parseAlg(alg), hold);
      return [applyTurns(SOLVED, turns), after] as const;
    };
    // M goes down in front: the former front is below then. So the cube is held with its back on top.
    expect([brings('M')[1].up, describeMove({ name: 'M', amount: 1 })]).toEqual(['B', 'the middle layer between left and right down']);
    expect([brings('E')[1].front, describeMove({ name: 'E', amount: 1 })]).toEqual(['L', 'the middle layer between top and bottom to the right']);
    expect([brings('S')[1].up, describeMove({ name: 'S', amount: 1 })]).toEqual(['L', 'the middle layer between front and back clockwise']);
  });
});
