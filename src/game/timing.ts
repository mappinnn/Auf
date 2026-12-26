/** When turns really were, and how late somebody hears and sees the beat. */

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** Few enough that it doesn't matter if one clock runs a little faster than the other. */
const REMEMBERED = 12;
/** No message is that late, so the cube's clock was set anew. */
const JUMP = 250;

/**
 * The cube notes when it was turned, but by its own clock. Messages come unevenly, the clock doesn't, so the usual
 * distance between the two tells when a turn really was.
 */
export class CubeClock {
  private distances: number[] = [];

  /** The moment of a turn on the clock of the page. */
  at(cubeTime: number | null, hostTime: number): number {
    if (cubeTime === null) return hostTime;
    const distance = hostTime - cubeTime;
    if (this.distances.length && Math.abs(distance - middle(this.distances)) > JUMP) this.distances = [];
    this.distances = [...this.distances, distance].slice(-REMEMBERED);
    return cubeTime + middle(this.distances);
  }
}

/** A cube tells of its turns about this much later, in milliseconds. */
export const USUAL_DELAY = 75;
/** Some people are always a little early. */
export const LEAST_DELAY = -60;
export const MOST_DELAY = 260;
/** So many turns tell enough, and half of what they say is a safe step. */
const ENOUGH = 6;
const STEP = 0.5;
/** Whoever is this far off hasn't missed the beat, but was somewhere else. In seconds. */
const LOST = 0.27;
/** This many in a row that are far off on the same side are no accident, and they would soon end the run. In seconds. */
const CLEAR = 3;
const FAR = 0.09;

/**
 * Bluetooth, loudspeakers and hands are all a little late, and always about the same. The game listens to the turns and
 * allows for that, so nobody has to set anything.
 */
export class BeatDelay {
  private offs: number[] = [];

  /** @param value milliseconds to begin with */
  constructor(public value: number) {}

  /** @param off seconds between a right turn and its beat */
  hear(off: number): number {
    if (Math.abs(off) > LOST) return this.value;
    this.offs.push(off);
    const last = this.offs.slice(-CLEAR);
    const isClear = last.length === CLEAR && last.every((one) => Math.abs(one) > FAR && one > 0 === off > 0);
    if (isClear || this.offs.length >= ENOUGH) {
      const by = isClear ? middle(last) : middle(this.offs) * STEP;
      this.value = Math.min(MOST_DELAY, Math.max(LEAST_DELAY, this.value + by * 1000));
      this.offs = [];
    }
    return this.value;
  }
}
