import type { Face } from '../cube/geometry';
import type { Turn } from '../cube/model';

/**
 * Turns that tell the app something instead of solving the cube. While a case is being set up or solved, a layer has
 * to go all the way round, which no algorithm does and which leaves the cube as it was. Afterwards, half is enough.
 */
export const ALL_THE_WAY = 4;
export const HALF_WAY = 2;

/** How likely a sign is to be done with each layer at the moment. */
export type Meaning = Record<Face, number>;
/** What the user calls a layer, and how certain that is, from 0 to 1. */
export interface Seen {
  face: Face;
  certainty: number;
  /** The sensor of the cube says so. */
  isMeasured: boolean;
}

/** During a case: the algorithm, over again or another case. The top is only turned while thinking. */
export const IN_CASE: Meaning = { D: 0.3, L: 0.25, R: 0.25, U: 0.14, F: 0.03, B: 0.03 };
/** Afterwards, mostly the next one or once more. */
export const AFTERWARDS: Meaning = { U: 0.55, D: 0.3, L: 0.06, R: 0.03, F: 0.03, B: 0.03 };
/** Only the top isn't lined up yet. */
export const LINING_UP: Meaning = { U: 0.9, D: 0.02, L: 0.02, R: 0.02, F: 0.02, B: 0.02 };
/** After a review, any side is a grade. */
export const GRADING: Meaning = { U: 0.45, R: 0.2, F: 0.12, L: 0.1, D: 0.1, B: 0.03 };

/** Turns that belong together follow each other within this time. */
const TOGETHER = 1000;

/** Counts quarter turns of the same layer in the same direction. */
export class Repeats {
  private last: Turn | null = null;
  private lastAt = 0;
  /** The layer, as the user calls it. */
  face: Face = 'U';
  count = 0;

  /**
   * @param seen what the user calls the layer
   * @param isMeasured the sensor says so, which gets better with every turn. Otherwise, the turns themselves may change
   *   how the app thinks the cube is held, so the first one decides.
   */
  add(turn: Turn, seen: Face, now = 0, isMeasured = true): this {
    const { last } = this;
    const goesOn = last?.face === turn.face && (last.amount === turn.amount || last.amount === 2 || turn.amount === 2) && now - this.lastAt <= TOGETHER;
    if (!goesOn) this.count = 0;
    if (!goesOn || isMeasured) this.face = seen;
    this.count += turn.amount === 2 ? 2 : 1;
    this.last = turn;
    this.lastAt = now;
    return this;
  }

  reset(): void {
    this.last = null;
    this.count = 0;
  }
}
