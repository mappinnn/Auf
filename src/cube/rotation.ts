import { HOLDS, NORMAL, rightOf, type Face, type Hold, type Vec } from './geometry';

export interface Quaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** The sensor's axes point to red, blue and white. Here they point to red, white and green. */
export const fromSensor = ({ x, y, z, w }: Quaternion): Quaternion => ({ x, y: z, z: -y, w });

const back = ({ x, y, z, w }: Quaternion): Quaternion => ({ x: -x, y: -y, z: -z, w });
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function rotate({ x, y, z, w }: Quaternion, [a, b, c]: Vec): Vec {
  const [i, j, k] = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
  return [a + w * i + y * k - z * j, b + w * j + z * i - x * k, c + w * k + x * j - y * i];
}

/** Whether so many degrees lie between two rotations. Every rotation can be written in two ways, with opposite signs. */
export const isApart = (a: Quaternion, b: Quaternion, degrees: number): boolean =>
  Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w) < Math.cos((degrees * Math.PI) / 360);

/** Two directions that fit perfectly make 2. So much is needed, and so much more than the other hold has. */
const FITS = 1.4;
const CLEARER = 0.2;

/**
 * Many people lean the cube towards them while they look at it. So many degrees away, it still counts as held in a way
 * that was expected. Tipping it over makes 90.
 */
const LEANS = 70;

/** A moment at which it was clear how the cube is held. */
export interface KnownHold {
  hold: Hold;
  rotation: Quaternion;
}

/**
 * Tells how the cube is held by how it was turned as a whole since then.
 *
 * @param expected ways to hold it that are more likely than all others
 * @returns the one of `holds` that fits what the sensor says `now`, or null if none clearly does
 */
export function holdBySensor(known: KnownHold[], now: Quaternion, holds: Hold[] = HOLDS, expected: Hold[] = []): Hold | null {
  /** How well the sides of the cube point to where they should. */
  const compare = (hold: Hold, sides: ((hold: Hold) => Face)[]) => {
    const each = known.map((then) => {
      // Where a face points now, told by the face that pointed there before.
      const pointsTo = (face: Face) => rotate(back(fromSensor(then.rotation)), rotate(fromSensor(now), NORMAL[face]));
      return sides.reduce((sum, side) => sum + dot(pointsTo(side(hold)), NORMAL[side(then.hold)]), 0);
    });
    return each.reduce((sum, value) => sum + value, 0) / each.length;
  };
  const up = (hold: Hold) => hold.up;
  const front = (hold: Hold) => hold.front;
  const [likely] = expected.map((hold) => ({ hold, fits: compare(hold, [up, front, rightOf]) })).sort((a, b) => b.fits - a.fits);
  // Three directions that fit perfectly make 3.
  if (likely && likely.fits >= 1 + 2 * Math.cos((LEANS * Math.PI) / 180)) return likely.hold;
  const fit = (hold: Hold) => compare(hold, [up, front]);
  const [best, second] = holds.map((hold) => ({ hold, fits: fit(hold) })).sort((a, b) => b.fits - a.fits);
  return best.fits >= FITS && best.fits - second.fits >= CLEARER ? best.hold : null;
}
