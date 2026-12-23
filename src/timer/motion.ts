import { isApart, type Quaternion } from '../cube/rotation';

/** How the whole cube was turned during a solve, as its sensor measured it. */
export interface Motion {
  /** Milliseconds between each rotation and the one before it. The first counts from the first turn, and is negative during the inspection. */
  gaps: number[];
  /** Four letters for each rotation: x, y, z and w. The axes point to red, blue and white. Numbers would make every backup slower. */
  rotations: string;
}

export interface TimedRotation {
  rotation: Quaternion;
  /** Milliseconds, on the same clock as the turns. */
  at: number;
}

/** The letters from # to }, with P for zero. That is exact to about two degrees. */
const STEPS = 45;
const toLetter = (value: number) => String.fromCharCode(80 + Math.round(value * STEPS));
const fromLetter = (letter: string) => (letter.charCodeAt(0) - 80) / STEPS;

/** Smaller movements come from turning the layers, not from turning the cube. */
const DEGREES = 5;
/** Looking at a scramble for longer than this tells nothing more. */
const LONGEST_LOOK = 60_000;

/** Notes how the cube is turned, and leaves out the moments in which it hardly moves. */
export class MotionRecorder {
  private kept: TimedRotation[] = [];
  private latest: TimedRotation | null = null;

  add(rotation: Quaternion, at: number): void {
    const now = { rotation, at };
    const last = this.kept.at(-1);
    if (!last) this.kept.push(now);
    else if (isApart(last.rotation, rotation, DEGREES)) {
      // The cube was at rest until just before.
      if (this.latest !== last) this.kept.push(this.latest!);
      this.kept.push(now);
    }
    this.latest = now;
  }

  /** From now on, a new solve. The cube stays as it is, and may have nothing to tell for a while. */
  restart(at: number): void {
    this.kept = [];
    if (this.latest) this.add(this.latest.rotation, at);
  }

  /** Another cube measures anew. */
  forget(): void {
    this.kept = [];
    this.latest = null;
  }

  /** Null if the cube has no sensor. */
  since(start: number): Motion | null {
    const { kept, latest } = this;
    if (!latest) return null;
    const all = kept.at(-1) === latest ? kept : [...kept, latest];
    // The first one always stays: the cube was held as the scramble says.
    const list = all.filter(({ at }, i) => i === 0 || at >= start - LONGEST_LOOK);
    const times = list.map(({ at }) => Math.round(at - start));
    return {
      gaps: times.map((time, i) => time - (times[i - 1] ?? 0)),
      rotations: list.map(({ rotation: { x, y, z, w } }) => [x, y, z, w].map(toLetter).join('')).join(''),
    };
  }
}

export function readMotion({ gaps, rotations }: Motion): TimedRotation[] {
  let at = 0;
  return gaps.map((gap, i) => {
    at += gap;
    const values = [...rotations.slice(4 * i, 4 * i + 4)].map(fromLetter);
    const [x, y, z, w] = values.map((value) => value / Math.hypot(...values));
    return { rotation: { x, y, z, w }, at };
  });
}

/** Checks data from a backup file. */
export function isMotion(value: unknown): value is Motion {
  const { gaps, rotations } = (value ?? {}) as Motion;
  return (
    Array.isArray(gaps) &&
    gaps.length > 0 &&
    gaps.every((gap, i) => Number.isFinite(gap) && (i === 0 || gap >= 0)) &&
    typeof rotations === 'string' &&
    rotations.length === 4 * gaps.length &&
    /^[#-}]+$/.test(rotations) &&
    gaps.every((_, i) => rotations.slice(4 * i, 4 * i + 4) !== 'PPPP')
  );
}
