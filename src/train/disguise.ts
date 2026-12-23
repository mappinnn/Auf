import { invert, isOpposite, type Turn } from '../cube/model';
import { holdMap, type Face, type Hold } from '../cube/geometry';

/**
 * Tells whether the setup of a case gives its algorithm away. Somebody who turns the algorithm
 * backwards knows the answer before the case is on the cube, and the same goes for doing it forwards,
 * mirrored or from another side, because the hands recognise the pattern.
 */

const SIDES: Hold[] = (['F', 'R', 'B', 'L'] as Face[]).map((front) => ({ up: 'U', front }));

const mirrored = (turns: Turn[]): Turn[] =>
  turns.map(({ face, amount }) => ({
    face: face === 'R' ? 'L' : face === 'L' ? 'R' : face,
    amount: (4 - amount) as Turn['amount'],
  }));

const ORDER = 'URFDLB';

/** One text per turn. Opposite layers can be turned in either order, so they always come in the same. */
function toText(turns: Turn[]): string[] {
  const list = turns.slice();
  for (let i = 1; i < list.length; i++) {
    if (isOpposite(list[i - 1].face, list[i].face) && ORDER.indexOf(list[i - 1].face) > ORDER.indexOf(list[i].face)) {
      [list[i - 1], list[i]] = [list[i], list[i - 1]];
    }
  }
  return list.map(({ face, amount }) => face + amount);
}

/** An algorithm in every way it can feel familiar: both directions, mirrored, and from all four sides. */
function looksOf(alg: Turn[]): string[][] {
  return SIDES.flatMap((side) => {
    const { toCube } = holdMap(side);
    const seen = alg.map(({ face, amount }) => ({ face: toCube[face], amount }));
    return [seen, mirrored(seen)].flatMap((turns) => [toText(turns), toText(invert(turns))]);
  });
}

function longestSharedRun(a: string[], b: string[]): number {
  let best = 0;
  let row = new Array<number>(b.length + 1).fill(0);
  for (const turn of a) {
    const next = new Array<number>(b.length + 1).fill(0);
    b.forEach((other, i) => {
      if (turn === other) best = Math.max(best, (next[i + 1] = row[i] + 1));
    });
    row = next;
  }
  return best;
}

/** Turns in a row that a setup may share with an algorithm. Nearly all share a few, like R U R'. */
const allowedRun = (length: number): number => (length <= 4 ? 2 : length <= 8 ? 3 : 4);

/** Makes a check for setups of a case that can be solved with any of the given algorithms. */
export function disguiseFor(algs: Turn[][]): (setup: Turn[]) => boolean {
  const all = algs.map((alg) => ({ looks: looksOf(alg), allowed: allowedRun(alg.length) }));
  return (setup) => {
    const text = toText(setup);
    return all.every(({ looks, allowed }) => looks.every((look) => longestSharedRun(text, look) <= allowed));
  };
}
