import { cubeSpeed, speedOf } from './clockSpeed';

export interface TimedTurn {
  /** Milliseconds on the cube's clock. Missing if the turn's packet got lost and was recovered later. */
  cubeTime: number | null;
  /** Milliseconds on this computer's clock, when the packet arrived. */
  hostTime: number | null;
  /** The same clock when the app learned about the turn, which for a recovered turn is much later. */
  noticed?: number;
}

/**
 * When each turn happened, in milliseconds after the first one. Bluetooth delivers packets with varying
 * delay, so the cube's own clock is the better source. That clock runs slightly fast or slow, which a
 * comparison with the computer's clock corrects.
 *
 * @param speed of the cube's clock, measured since it was connected
 */
export function turnTimes(turns: TimedTurn[], speed = cubeSpeed.value): number[] {
  const useCube = isCubeClockUsable(turns);
  const times = withoutGaps(turns.map((turn) => (useCube ? turn.cubeTime : turn.hostTime)));
  const scale = useCube ? (ownSpeed(turns) ?? speed) : 1;
  let last = 0;
  // A turn never happens before the previous one.
  const result = times.map((time) => (last = Math.max(last, (time - times[0]) * scale)));

  // If the first or the last turn was lost, nobody knows when it happened. The time then runs from or until the moment
  // when the app noticed, because a solve that is a little too slow beats a record that never was.
  const [first, end] = [turns[0], turns.at(-1)];
  const known = turns.findIndex(({ hostTime }) => hostTime !== null);
  if (known > 0 && first.cubeTime === null && first.noticed !== undefined) {
    const missing = turns[known].hostTime! - first.noticed - result[known];
    if (missing > 0) for (let i = 1; i < result.length; i++) result[i] += missing;
    last = result.at(-1)!;
  }
  if (end && known >= 0 && end.cubeTime === null && end.hostTime === null && end.noticed !== undefined) {
    const start = turns[known].hostTime! - result[known];
    result[result.length - 1] = Math.max(last, end.noticed - start);
  }
  return result;
}

/** Time from the first to the last turn. */
export const solveDuration = (turns: TimedTurn[]): number => turnTimes(turns).at(-1) ?? 0;

type FullyTimedTurn = TimedTurn & { cubeTime: number; hostTime: number };
const fullyTimed = (turns: TimedTurn[]) =>
  turns.filter((turn): turn is FullyTimedTurn => turn.cubeTime !== null && turn.hostTime !== null);

/** Far more than a slow connection can explain. */
const CLOCKS_APART = 3000;

/** False if the cube's clock is missing or can't be right, for example because it started over during a solve. */
function isCubeClockUsable(turns: TimedTurn[]): boolean {
  if (turns.every(({ cubeTime }) => cubeTime === null)) return false;
  const both = fullyTimed(turns);
  if (both.length < 2) return true;
  const host = both.at(-1)!.hostTime - both[0].hostTime;
  // A packet can only be late, never early, so the smallest distance in each part is the real one.
  const distance = (some: FullyTimedTurn[]) => Math.min(...some.map(({ cubeTime, hostTime }) => hostTime - cubeTime));
  const isSteady = both.every((turn, i) => {
    if (i === 0) return true;
    const { cubeTime, hostTime } = both[i - 1];
    const step = turn.cubeTime - cubeTime;
    if (step < 0) return false;
    // It jumped ahead, unless everything before came late together.
    return step - (turn.hostTime - hostTime) < CLOCKS_APART || distance(both.slice(0, i)) - distance(both.slice(i)) < CLOCKS_APART;
  });
  if (!isSteady) return false;
  const middle = Math.ceil(both.length / 2);
  return Math.abs(distance(both.slice(middle)) - distance(both.slice(0, middle))) < Math.max(CLOCKS_APART, host * 0.1);
}

/** A solve this long tells the speed of the clock by itself. In a shorter one, a late packet would change the time. */
const LONG = 20_000;

function ownSpeed(turns: TimedTurn[]): number | null {
  const both = fullyTimed(turns).map(({ cubeTime, hostTime }) => ({ cube: cubeTime, host: hostTime }));
  return both.length && both.at(-1)!.cube - both[0].cube >= LONG ? speedOf(both) : null;
}

/** A lost turn is placed right before the next known one, or right after the last. */
const LOST_TURN = 50;

function withoutGaps(times: (number | null)[]): number[] {
  const filled = [...times];
  for (let i = filled.length - 2; i >= 0; i--) filled[i] ??= filled[i + 1] === null ? null : filled[i + 1]! - LOST_TURN;
  for (let i = 0; i < filled.length; i++) filled[i] ??= i === 0 ? 0 : filled[i - 1]! + LOST_TURN;
  return filled as number[];
}
