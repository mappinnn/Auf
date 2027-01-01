import { FACES, OPPOSITE, rightOf, sameHold, type Face, type Hold } from './geometry';
import type { HoldSensor, Held } from './holdSensor';
import { fromSensor, type Quaternion } from './rotation';

/** How the cube should be held. The front is null if any side may be there. */
export interface Asked {
  up: Face;
  front: Face | null;
}

/** How far the user is with holding the cube as the page asks for. */
export interface Holding {
  top: boolean;
  front: boolean;
  /** How the cube is held instead, as far as anybody can tell. */
  seen: Hold | null;
}

/** So sure has the sensor to be, and so sure it has to stay. */
const SURE = { enter: 0.7, stay: 0.45 };
/** A side is on top if it looks up so far. 1 is straight up. */
const ON_TOP = { enter: 0.66, stay: 0.56 };
/**
 * Many people tilt the front up by more than 45 degrees, and then it looks up more than the top. Gravity can't tell this
 * from a cube that has the front on top, so the hold that the page asks for gets the benefit of the doubt.
 */
const STEEP = { enter: 0.5, stay: 0.42 };
/** From here on, the picture doesn't show the other hold. */
const DOUBTFUL = 0.45;
/** People tilt the front up to see it. So far, and so much farther than the sides next to it. */
const TILTED = { enter: 0.2, stay: 0.08 };
const APART = { enter: 0.1, stay: -0.1 };
/** With a tilt like this, there is no doubt which side is in front. */
const CLEAR = { enter: 0.34, stay: 0.2 };
/** The sides next to the front are level if they look up or down by no more than this. */
const EVEN = { enter: 0.17, stay: 0.3 };

/** How far each side of the cube looks up, from -1 to 1. Gravity tells, so this is right from the first moment. */
export function upwards(rotation: Quaternion): Record<Face, number> {
  const { x, y, z, w } = fromSensor(rotation);
  const size = x * x + y * y + z * z + w * w;
  const [R, U, F] = [(2 * (x * y + w * z)) / size, 1 - (2 * (x * x + z * z)) / size, (2 * (y * z - w * x)) / size];
  return { U, R, F, D: -U, L: -R, B: -F };
}

const highest = (up: Record<Face, number>, faces: readonly Face[]) => faces.reduce((best, face) => (up[face] > up[best] ? face : best));

/**
 * Compares how the cube is held with what the page asks for.
 *
 * Gravity always tells which side is on top. Which one is in front depends on where the user sits. The sensor learns that
 * from turns. Before the first one, only the tilt of the cube tells. As long as nothing says that another side is in
 * front, the right one is.
 *
 * @param moment what the cube has measured just now
 * @param before the last answer, which holds until it is clearly wrong. Otherwise it would flicker.
 */
export function checkHold(asked: Asked, moment: Quaternion[], sensor: HoldSensor, before: Holding | null): Holding {
  const each = moment.map(upwards);
  const up = Object.fromEntries(FACES.map((face) => [face, each.reduce((sum, one) => sum + one[face], 0) / each.length])) as Record<Face, number>;
  const limit = (isRight: boolean | undefined, { enter, stay }: { enter: number; stay: number }) => (isRight ? stay : enter);

  const told: Held[] | null = sensor.isNew ? null : sensor.tell(moment, () => 1);
  const certainty = (fits: (hold: Hold) => boolean) => (told ?? []).reduce((sum, { hold, certainty: part }) => sum + (fits(hold) ? part : 0), 0);
  const highestSide = highest(up, FACES);
  /** The front looks up more than the top, and the cube doesn't lean to the side. */
  const isSteep = (even: number) =>
    !told && asked.front !== null && highestSide === asked.front && Math.abs(up[rightOf({ up: asked.up, front: asked.front })]) <= even;
  const top =
    ((before?.top || highestSide === asked.up) && up[asked.up] >= limit(before?.top, ON_TOP)) ||
    (isSteep(limit(before?.top, EVEN)) && up[asked.up] >= limit(before?.top, STEEP)) ||
    certainty((hold) => hold.up === asked.up) >= limit(before?.top, SURE);

  /** By the tilt alone. */
  const looksFront = (hold: Hold, far: number, apart: number) => up[hold.front] >= far && up[hold.front] - Math.abs(up[rightOf(hold)]) >= apart;
  const sidesOf = (face: Face) => FACES.filter((side) => side !== face && side !== OPPOSITE[face]);
  const tilted = { up: highestSide, front: highest(up, sidesOf(highestSide)) };
  const isTilted = looksFront(tilted, TILTED.enter, APART.enter);

  const best = told?.reduce((a, b) => (b.certainty > a.certainty ? b : a));
  let seen: Hold | null = null;
  if (best) seen = best.certainty >= SURE.enter ? best.hold : null;
  else if (isSteep(EVEN.stay) && up[asked.up] >= DOUBTFUL) seen = null;
  else if (isTilted) seen = tilted;
  // A cube that is level now is still held as its tilt has shown before.
  else if (before?.seen?.up === highestSide) seen = before.seen;
  // Which side is in front is anybody's guess, but the wrong one is on top.
  else if (!top) seen = { up: highestSide, front: sidesOf(highestSide).find((face) => face === asked.front) ?? sidesOf(highestSide)[0] };

  let front = asked.front === null;
  if (asked.front !== null) {
    const hold = { up: asked.up, front: asked.front };
    const isClear = up[hold.front] >= limit(before?.front, CLEAR) && Math.abs(up[rightOf(hold)]) <= limit(before?.front, EVEN);
    const isOther = told ? certainty((one) => !sameHold(one, hold)) >= (before && !before.front ? SURE.stay : SURE.enter) : !!seen && !sameHold(seen, hold);
    front = !isOther || (told ? isClear : looksFront(hold, limit(before?.front, TILTED), limit(before?.front, APART)));
  }
  return { top, front: top && front, seen };
}
