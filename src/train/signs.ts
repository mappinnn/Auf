import type { Face } from '../cube/geometry';
import type { Turn } from '../cube/model';

/**
 * Turns that tell the app something instead of solving the cube. While a case is being set up or solved, a layer has
 * to go all the way round, which no algorithm does and which leaves the cube as it was. Afterwards, half is enough.
 */
export const ALL_THE_WAY = 4;
export const HALF_WAY = 2;

/** Turns that belong together follow each other within this time. */
const TOGETHER = 1000;

/** Counts quarter turns of the same layer in the same direction. */
export class Repeats {
  private last: Turn | null = null;
  private lastAt = 0;
  /** The layer, as the user calls it. Turning may change how the app thinks the cube is held, so the first turn decides. */
  face: Face = 'U';
  count = 0;

  /** @param seen what the user calls the layer */
  add(turn: Turn, seen: Face, now = 0): this {
    const { last } = this;
    const goesOn = last?.face === turn.face && (last.amount === turn.amount || last.amount === 2 || turn.amount === 2) && now - this.lastAt <= TOGETHER;
    if (!goesOn) {
      this.count = 0;
      this.face = seen;
    }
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
