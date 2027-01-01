import { applyTurn, formatTurns, SOLVED, type Facelets, type Turn } from '../cube/model';
import type { Quaternion } from '../cube/rotation';
import { ScrambleTracker } from '../scramble/tracker';
import { countTurns } from './breakdown';
import { turnTimes, type TimedTurn } from './duration';
import { MotionRecorder } from './motion';
import { createRecording, type Recording } from './recording';
import type { Penalty } from './stats';

export type Phase =
  /** No scramble yet. */
  | 'idle'
  | 'scrambling'
  /** Scrambled. The next turn starts the timer. */
  | 'ready'
  | 'solving';

export interface SolveResult {
  time: number;
  penalty: Penalty;
  scramble: string;
  /** Milliseconds that the scramble took. */
  scrambled?: number;
  /** Number of turns, also of those that were taken back. A half turn counts once. */
  turns: number;
  recording: Recording;
}

export interface SessionEvents {
  onSolved(result: SolveResult): void;
  /** So many wrong turns that a new route to the scramble is easier than undoing them. */
  onLost(): void;
}

const LOST_AFTER = 6;
/** With fewer turns, it was only the rest of a scramble, and its time says nothing. */
const WHOLE_SCRAMBLE = 15;
/** Up to so many quarter turns that lead back to the start were a slip: half a turn too far, and back. */
export const SLIP_TURNS = 4;
/** Milliseconds after the scramble in which a slip begins. Later, it is a solve that has begun with a wrong turn. */
const SLIP_WITHIN = 1000;
const INSPECTION = 15_000;
/** Milliseconds after the inspection from which a solve doesn't count any more. */
export const LATEST = 2000;
/** What a solve gets that starts with so much time left. */
export const penaltyFor = (left: number): Penalty => (left >= 0 ? 'none' : left >= -LATEST ? '+2' : 'dnf');

/** The course of a solve: scramble, inspect, solve. Knows nothing about Bluetooth or the page. */
export class SolveSession {
  phase: Phase = 'idle';
  facelets: Facelets = SOLVED;
  tracker: ScrambleTracker | null = null;
  inspection = true;
  /** Whether looking for too long costs something. */
  hasPenalties = true;
  /** Milliseconds from the first to the last turn of the scramble. Null if nobody knows. */
  scrambleTime: number | null = null;

  private scramble = '';
  private scrambleSince: number | null = null;
  /** When the inspection has started. */
  readySince = 0;
  private startedAt = 0;
  private startedFrom: Facelets = SOLVED;
  private timed: TimedTurn[] = [];
  private turns: Turn[] = [];
  private readonly motion = new MotionRecorder();

  constructor(
    private readonly events: SessionEvents,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Takes over a position that didn't come from a turn, such as after connecting. */
  setFacelets(facelets: Facelets): void {
    this.facelets = facelets;
  }

  /** `route` leads from the current position to the scramble. It differs from `scramble` if the cube wasn't solved. */
  setScramble(scramble: Turn[], route: Turn[]): void {
    this.scramble = formatTurns(scramble);
    this.tracker = new ScrambleTracker(this.facelets, route);
    this.phase = 'scrambling';
    if (this.tracker.complete) this.getReady();
  }

  /** Uses the current position as the scramble. */
  useCurrentPosition(): void {
    if (this.facelets === SOLVED || this.phase === 'solving') return;
    this.scramble = '';
    this.scrambleTime = null;
    this.getReady();
  }

  /** The time to look at the cube starts from the beginning. */
  inspectAgain(): void {
    if (this.phase === 'ready') this.getReady();
  }

  reset(): void {
    this.phase = 'idle';
    this.tracker = null;
    this.scrambleSince = null;
    this.scrambleTime = null;
    this.motion.forget();
  }

  turn(turn: Turn, cubeTime: number | null, hostTime: number | null): void {
    const before = this.facelets;
    this.facelets = applyTurn(before, turn);

    if (this.phase === 'scrambling') {
      const at = hostTime ?? this.now();
      if (this.tracker!.turns.length >= WHOLE_SCRAMBLE) this.scrambleSince ??= at;
      this.tracker!.turn(turn, this.facelets);
      if (this.tracker!.complete) {
        this.scrambleTime = this.scrambleSince === null ? null : Math.round(at - this.scrambleSince);
        this.getReady();
      }
      else if (this.tracker!.fix.length > LOST_AFTER) this.events.onLost();
      return;
    }

    if (this.phase === 'ready') {
      this.phase = 'solving';
      this.startedAt = hostTime ?? this.now();
      this.startedFrom = before;
      this.timed = [];
      this.turns = [];
    }

    if (this.phase === 'solving') {
      this.timed.push({ cubeTime, hostTime, noticed: this.now() });
      this.turns.push(turn);
      if (this.facelets === SOLVED) this.finish();
      // Turned too far while scrambling, and back again: the solve hasn't begun, and the inspection goes on.
      else if (this.facelets === this.startedFrom && this.turns.length <= SLIP_TURNS && this.startedAt - this.readySince <= SLIP_WITHIN) this.phase = 'ready';
    }
  }

  /** The cube was turned as a whole. */
  rotate(rotation: Quaternion, at: number): void {
    // Before the end of the scramble, only the latest one matters: how the cube is held when the solve can begin.
    if (this.phase !== 'ready' && this.phase !== 'solving') this.motion.forget();
    this.motion.add(rotation, at);
  }

  /** Running time in milliseconds. */
  get elapsed(): number {
    return this.phase === 'solving' ? Math.max(0, this.now() - this.startedAt) : 0;
  }

  get turnCount(): number {
    return countTurns(this.turns);
  }

  /** Milliseconds left to inspect, negative when overdue. Null without inspection. */
  get inspectionLeft(): number | null {
    return this.phase === 'ready' && this.inspection ? INSPECTION - (this.now() - this.readySince) : null;
  }

  private getReady(): void {
    this.phase = 'ready';
    this.tracker = null;
    this.readySince = this.now();
    this.motion.restart(this.readySince);
  }

  private finish(): void {
    const times = turnTimes(this.timed);
    const motion = this.motion.since(this.startedAt);
    const result: SolveResult = {
      time: Math.round(times.at(-1)!), // like in the recording, so that the steps add up to it
      penalty: this.penalty(),
      scramble: this.scramble,
      ...(this.scrambleTime === null ? {} : { scrambled: this.scrambleTime }),
      turns: countTurns(this.turns),
      recording: { ...createRecording(this.startedFrom, this.turns, times), ...(motion ? { motion } : {}) },
    };
    this.reset();
    this.events.onSolved(result);
  }

  private penalty(): Penalty {
    return this.inspection && this.hasPenalties ? penaltyFor(INSPECTION - (this.startedAt - this.readySince)) : 'none';
  }
}
