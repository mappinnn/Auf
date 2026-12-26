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
 */
export function turnTimes(turns: TimedTurn[]): number[] {
  const useCube = isCubeClockUsable(turns);
  const times = withoutGaps(turns.map((turn) => (useCube ? turn.cubeTime : turn.hostTime)));
  const scale = useCube ? clockSpeed(turns) : 1;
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
  const cube = both.at(-1)!.cubeTime - both[0].cubeTime;
  const host = both.at(-1)!.hostTime - both[0].hostTime;
  return Math.abs(cube - host) < Math.max(CLOCKS_APART, host * 0.1);
}

/**
 * How many real milliseconds pass during one on the cube's clock. The median over many pairs of turns
 * ignores packets that arrived late, unlike a fitted line.
 */
function clockSpeed(turns: TimedTurn[]): number {
  const both = fullyTimed(turns);
  // With few turns, delivery delays outweigh the clock error, so a correction would do more harm than good.
  if (both.length < 10) return 1;
  const total = both.at(-1)!.cubeTime - both[0].cubeTime;
  const speeds: number[] = [];
  for (let i = 0; i < both.length; i++) {
    for (let j = i + 1; j < both.length; j++) {
      const passed = both[j].cubeTime - both[i].cubeTime;
      // Delays hardly matter between turns that are far apart.
      if (passed > total / 2) speeds.push((both[j].hostTime - both[i].hostTime) / passed);
    }
  }
  speeds.sort((a, b) => a - b);
  const speed = speeds[Math.floor(speeds.length / 2)] ?? 1;
  return Math.abs(speed - 1) < 0.05 ? speed : 1;
}

/** A lost turn is placed right before the next known one, or right after the last. */
const LOST_TURN = 50;

function withoutGaps(times: (number | null)[]): number[] {
  const filled = [...times];
  for (let i = filled.length - 2; i >= 0; i--) filled[i] ??= filled[i + 1] === null ? null : filled[i + 1]! - LOST_TURN;
  for (let i = 0; i < filled.length; i++) filled[i] ??= i === 0 ? 0 : filled[i - 1]! + LOST_TURN;
  return filled as number[];
}
