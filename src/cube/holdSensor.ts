import { HOLDS, holdMap, NORMAL, rightOf, sameHold, type Face, type Hold } from './geometry';
import { fromSensor, type Quaternion } from './rotation';

/** Gets how likely each way to hold the cube is, apart from what the sensor says. */
export type Likely = (hold: Hold) => number;

/** One of the ways to hold the cube, and how certain it is, from 0 to 1. */
export interface Held {
  hold: Hold;
  certainty: number;
}

/** The cube may have been held like this at first and like that later. */
export interface Way {
  before: Hold;
  /** Null if the sensor couldn't tell yet. */
  after: Hold | null;
  likely: number;
}

const angle = (degrees: number) => (degrees * Math.PI) / 180;

const multiply = (a: Quaternion, b: Quaternion): Quaternion => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

const about = (axis: 'x' | 'y' | 'z', degrees: number): Quaternion => ({ x: 0, y: 0, z: 0, w: Math.cos(angle(degrees) / 2), [axis]: Math.sin(angle(degrees) / 2) });

/** The rotation that brings the cube from white on top and green in front to this hold. */
function rotationOf(hold: Hold): Quaternion {
  const [r, u, f] = [NORMAL[rightOf(hold)], NORMAL[hold.up], NORMAL[hold.front]];
  // The largest of the four is never zero, so dividing by it is safe.
  const squares = [1 + r[0] + u[1] + f[2], 1 + r[0] - u[1] - f[2], 1 - r[0] + u[1] - f[2], 1 - r[0] - u[1] + f[2]];
  const most = squares.indexOf(Math.max(...squares));
  const s = 2 * Math.sqrt(squares[most]);
  const [a, b, c] = [f[1] - u[2], r[2] - f[0], u[0] - r[1]];
  const [d, e, g] = [r[1] + u[0], r[2] + f[0], u[2] + f[1]];
  const parts = [
    { w: s / 4, x: a / s, y: b / s, z: c / s },
    { w: a / s, x: s / 4, y: d / s, z: e / s },
    { w: b / s, x: d / s, y: s / 4, z: g / s },
    { w: c / s, x: e / s, y: g / s, z: s / 4 },
  ];
  return parts[most];
}

/** People see the top and the front at once, so they tilt the front upwards, and often one side a little as well. */
const TILTS = [-15, 5, 25, 45, 65];
const ROLLS = [-30, -10, 10, 30];
const USUAL_TILT = { tilt: 32, tiltSpread: 24, roll: 5, rollSpread: 20 };
/** Which way they face. The sensor knows what is up, but not where the user sits. */
const HEADINGS = Array.from({ length: 36 }, (_, i) => i * 10);

/** So far from how somebody usually holds the cube, the hands are mostly while they turn it. */
const SPREAD = 20;
/** Sometimes they do something else altogether. */
const ANYTHING = 0.003;

/** How the hands can be: where the user sits, and how they tilt the cube. */
const HANDS = HEADINGS.flatMap((heading) =>
  TILTS.flatMap((tilt) =>
    ROLLS.map((roll) => ({
      likely: Math.exp(-(((tilt - USUAL_TILT.tilt) / USUAL_TILT.tiltSpread) ** 2) / 2 - ((roll - USUAL_TILT.roll) / USUAL_TILT.rollSpread) ** 2 / 2),
      rotation: multiply(multiply(about('y', heading), about('x', -tilt)), about('z', roll)),
    })),
  ),
);
const PER_HEADING = TILTS.length * ROLLS.length;

/** For all hands and holds, what the sensor would say. Four numbers each. */
const EXPECTED = new Float64Array(HANDS.length * HOLDS.length * 4);
HANDS.forEach(({ rotation }, i) =>
  HOLDS.forEach((hold, j) => {
    const { x, y, z, w } = multiply(rotation, rotationOf(hold));
    EXPECTED.set([x, y, z, w], (i * HOLDS.length + j) * 4);
  }),
);

/** How well an angle fits, by the cosine of its half. */
const FIT = Float64Array.from({ length: 1025 }, (_, i) => Math.exp(-(((2 * Math.acos(i / 1024) * 180) / Math.PI / SPREAD) ** 2) / 2) + ANYTHING);

const indexOf = (hold: Hold) => HOLDS.findIndex((other) => sameHold(other, hold));
/** How well a hold fits that the sensor couldn't tell yet. */
const UNKNOWN = 0.5;
/** Weighs as much as a way that hardly fits: maybe it was none of them. */
const OTHERWISE = 0.001;

/** Each rotation counts so much of the one after it, because the cube may just have been turned as a whole. */
const OLDER = 0.75;
/** So many rotations are kept ready. */
const RECENT = 16;

/** What is known fades, because the user may move, and the sensor slowly loses the direction. */
const KEEP = 0.985;
const MOVES = 0.02;

/**
 * Tells how the cube is held. The sensor measures how the cube is turned against the room, and gravity tells it what is
 * up. Where the user sits and how they tilt the cube shows while they turn it. For each possibility, this keeps how
 * well it explains everything so far.
 */
export class HoldSensor {
  private hands = new Float64Array(HANDS.length);
  private readonly recent: { rotation: Quaternion; fits: Float32Array }[] = [];
  /** What was known before it has learned something for the last time. */
  private before: { hands: Float64Array<ArrayBuffer>; isNew: boolean } | null = null;
  /** Nothing has told yet where the user sits. */
  isNew = true;

  constructor() {
    this.forget();
  }

  /** Another cube, or another user. */
  forget(): void {
    this.isNew = true;
    this.before = null;
    HANDS.forEach(({ likely }, i) => (this.hands[i] = likely));
    this.normalize();
  }

  /** The cube was held like this with these likelihoods while the sensor said `rotation`. */
  learn(rotation: Quaternion, likely: Likely): void {
    const fits = this.fits(rotation);
    const each = HOLDS.map(likely);
    this.before = { hands: this.hands.slice(), isNew: this.isNew };
    this.weigh((i) => each.reduce((sum, value, j) => sum + value * fits[i * HOLDS.length + j], 0));
  }

  /** What it has learned last was wrong. */
  takeBack(): void {
    if (this.before) Object.assign(this, this.before);
    this.before = null;
  }

  /**
   * How the cube was held at two moments, if it was one of these ways. Remembers the answer.
   *
   * @param start what the sensor said at first. Null if the cube was just being turned as a whole.
   * @param end what the sensor says at the end
   * @returns how likely each of the ways is, next to all others
   */
  settle(start: Quaternion | null, end: Quaternion, ways: Way[]): number[] {
    const [first, last] = [start && this.fits(start), this.fits(end)];
    const each = ways.map(({ before, after, likely }) => [indexOf(before), after ? indexOf(after) : -1, likely]);
    const fit = (i: number, [before, after, likely]: number[]) => likely * (first ? first[i * HOLDS.length + before] : UNKNOWN) * (after < 0 ? UNKNOWN : last[i * HOLDS.length + after]);
    const sums = each.map((way) => this.hands.reduce((sum, weight, i) => sum + weight * fit(i, way), 0));
    const all = sums.reduce((sum, value) => sum + value, OTHERWISE);
    this.weigh((i) => each.reduce((sum, way) => sum + fit(i, way), OTHERWISE));
    this.before = null;
    return sums.map((sum) => sum / all);
  }

  /** How likely each hold is while the sensor says these rotations, only a moment apart. The latest one counts the most. */
  tell(rotations: Quaternion[], likely: Likely): Held[] {
    const sums = HOLDS.map(() => 0);
    rotations.forEach((rotation, i) => {
      const each = this.explain(rotation);
      const all = each.reduce((sum, value) => sum + value, 0);
      const weight = OLDER ** (rotations.length - 1 - i);
      each.forEach((value, j) => (sums[j] += (weight * value) / all));
    });
    const certainties = HOLDS.map((hold, j) => sums[j] * likely(hold));
    const all = certainties.reduce((sum, value) => sum + value, 0);
    return HOLDS.map((hold, j) => ({ hold, certainty: certainties[j] / all }));
  }

  /** How well each hold explains a rotation, over all ways the hands can be. */
  private explain(rotation: Quaternion): number[] {
    const fits = this.fits(rotation);
    return HOLDS.map((_, j) => {
      let sum = 0;
      for (let i = 0; i < HANDS.length; i++) sum += this.hands[i] * fits[i * HOLDS.length + j];
      return sum;
    });
  }

  /** How well each hold fits a rotation, for each way the hands can be. The last few are asked for again and again. */
  private fits(rotation: Quaternion): Float32Array {
    const known = this.recent.find((one) => one.rotation === rotation);
    if (known) return known.fits;
    const { x, y, z, w } = fromSensor(rotation);
    const fits = new Float32Array(HANDS.length * HOLDS.length);
    for (let i = 0; i < fits.length; i++) {
      const cosine = Math.abs(x * EXPECTED[4 * i] + y * EXPECTED[4 * i + 1] + z * EXPECTED[4 * i + 2] + w * EXPECTED[4 * i + 3]);
      fits[i] = FIT[Math.min(1024, Math.round(cosine * 1024))];
    }
    this.recent.push({ rotation, fits });
    if (this.recent.length > RECENT) this.recent.shift();
    return fits;
  }

  private weigh(by: (i: number) => number): void {
    this.isNew = false;
    const { hands } = this;
    const before = hands.map((weight, i) => weight ** KEEP * HANDS[i].likely ** (1 - KEEP));
    const { length } = hands;
    // The user may have moved a little to either side.
    for (let i = 0; i < length; i++) hands[i] = ((1 - 2 * MOVES) * before[i] + MOVES * (before[(i + PER_HEADING) % length] + before[(i - PER_HEADING + length) % length])) * by(i);
    this.normalize();
  }

  private normalize(): void {
    const all = this.hands.reduce((sum, weight) => sum + weight, 0);
    this.hands = this.hands.map((weight) => weight / all);
  }
}

/**
 * How often people turn each side while they solve, as they see it. Some prefer the left hand, and for the cube, a wide
 * turn is one of the layer on the other side.
 */
const TURNED: Record<Face, number> = { U: 0.34, R: 0.25, L: 0.18, F: 0.11, B: 0.07, D: 0.05 };
/** Somebody who is solving turned this layer. */
export const turning = (face: Face): Likely => (hold) => TURNED[holdMap(hold).toHolder[face]];

/** The cube is most likely held in one of these ways. */
export const rather = (holds: Hold[], share = 0.6): Likely => {
  const other = (1 - share) / HOLDS.length;
  return (hold) => (holds.some((one) => sameHold(one, hold)) ? share / holds.length + other : other);
};

/** At first, most people hold the cube as the picture shows. */
export const atFirst = (picture: Hold): Likely => (hold) => (sameHold(hold, picture) ? 0.5 : hold.up === picture.up ? 0.1 : 0.01);

/** The cube is most likely held with this side on top, but some turn another one to the front. */
export const withTop = (likely: Hold): Likely => (hold) => (sameHold(hold, likely) ? 0.4 : hold.up === likely.up ? 0.15 : 0.0075);
