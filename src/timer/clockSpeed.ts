/** A turn on both clocks: the cube's own one, and this computer's when the packet arrived. In milliseconds. */
export interface Moment {
  cube: number;
  host: number;
}

/** With fewer turns, or less time between the first and the last one, late packets say more than the two clocks. */
const FEWEST = 10;
const SHORTEST = 10_000;
/** No cube is that far off, so something else is wrong. */
const FURTHEST = 0.05;

const lateness = ({ cube, host }: Moment) => host - cube;
const slope = (a: Moment, b: Moment) => (lateness(b) - lateness(a)) / (b.cube - a.cube);

/**
 * How many real milliseconds pass during one on the cube's clock, which runs a little fast or slow. Null if these turns
 * can't tell.
 *
 * A packet can only be late, never early. So the two clocks are compared along the line that lies below all turns and
 * touches the ones that came on time, no matter how late the others were.
 */
export function speedOf(turns: Moment[]): number | null {
  if (turns.length < FEWEST || turns.at(-1)!.cube - turns[0].cube < SHORTEST) return null;
  const below: Moment[] = [];
  for (const next of turns) {
    if (below.at(-1)?.cube === next.cube) {
      if (lateness(below.at(-1)!) <= lateness(next)) continue;
      below.pop();
    }
    while (below.length > 1 && slope(below.at(-2)!, below.at(-1)!) >= slope(below.at(-1)!, next)) below.pop();
    below.push(next);
  }
  const middle = turns.reduce((sum, { cube }) => sum + cube, 0) / turns.length;
  const after = below.findIndex(({ cube }) => cube > middle);
  if (after < 1) return null;
  const off = slope(below[after - 1], below[after]);
  return Math.abs(off) < FURTHEST ? 1 + off : null;
}

/** The speed changes with the temperature, so only the last minutes count. */
const REMEMBERED = 300_000;
const MOST = 400;
/** Some cubes only count up to a minute from one turn to the next. */
const BREAK = 60_000;
/** The computer's clock has stood still, for example because it was asleep. */
const JUMP = 3000;

/** The clock of the connected cube, watched from its first turn on. One short solve can't tell how fast it runs. */
export class CubeSpeed {
  private known: Moment[] = [];
  /** What a time on the cube's clock has to be multiplied with. 1 as long as nobody knows. */
  value = 1;

  /** Another cube, or the same one after a break. */
  forget(): void {
    this.known = [];
    this.value = 1;
  }

  /** Every turn counts, also the ones of a scramble. */
  note(cube: number | null, host: number | null): void {
    if (cube === null || host === null) return;
    const last = this.known.at(-1);
    const isBroken = last && (cube < last.cube || Math.max(cube - last.cube, host - last.host) > BREAK || cube - last.cube - (host - last.host) > JUMP);
    // What it has measured until now is still true.
    if (isBroken) this.known = [];
    this.known = [...this.known, { cube, host }].slice(-MOST).filter((moment) => cube - moment.cube < REMEMBERED);
    this.value = speedOf(this.known) ?? this.value;
  }
}

/** There is one connected cube, so there is one clock. */
export const cubeSpeed = new CubeSpeed();
