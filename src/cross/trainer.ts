import { OPPOSITE, type Face, type Hold } from '../cube/geometry';
import { applyTurn, applyTurns, SOLVED, type Facelets, type Turn } from '../cube/model';
import { ScrambleTracker } from '../scramble/tracker';
import { countTurns } from '../timer/breakdown';
import { solveDuration, type TimedTurn } from '../timer/duration';
import { recordTurns, type Recording } from '../timer/recording';
import { asSeenBy } from '../train/setup';
import { ALL_THE_WAY, IN_CASE, Repeats, type Meaning } from '../train/signs';
import { CROSS_VIEWS, isEdgeSolved } from '../cube/pieces';
import { bestCross, crossLength } from './table';

/**
 * - `setup`: the user turns the cube to the next cross
 * - `plan`: time to look, without a clock
 * - `solve`: the clock runs
 * - `done`: solved, until the user asks for what comes next
 */
export type CrossPhase = 'idle' | 'setup' | 'plan' | 'solve' | 'done';

export interface CrossResult {
  /** Turns of the shortest way. */
  best: number;
  turns: number;
  /** Milliseconds from the first to the last turn. */
  time: number;
  /** `helped` if the shortest way was on screen, `missed` if it wasn't solved when the eyes opened. */
  outcome: 'solved' | 'helped' | 'missed';
  recording: Recording;
}

/** So many turns away from the way, a new one is easier than going back. */
const LOST_AFTER = 4;
/** After so few quarter turns back at the start, the solution hasn't begun yet. */
const SLIP_TURNS = 4;

/** The course of one cross: set up, plan, solve. Knows nothing about Bluetooth or the page. */
export class CrossTrainer {
  phase: CrossPhase = 'idle';
  facelets: Facelets = SOLVED;
  /** Position at the start of the cross. */
  start: Facelets = SOLVED;
  /** The turns to follow: to the cross, or the shortest way once it is shown. */
  tracker: ScrambleTracker | null = null;
  /** The shortest way from the start. */
  best: Turn[] = [];
  /** The quarter turns of the user. */
  turns: Turn[] = [];
  /** The shortest way is or was on screen. */
  revealed = false;
  /** What the user asked for with the cube. */
  wish: 'skip' | 'again' | null = null;
  /** All turns got lost at first, so nobody knows how long they took. */
  isUntimed = false;
  /** The user plans the whole cross and then turns with closed eyes. */
  isBlind = false;
  /** What was still missing in the end: turns to the solved cross, and how many edges were in their places. */
  missing = { turns: 0, edges: 4 };
  private timed: TimedTurn[] = [];
  private startedAt = 0;
  private readonly sign = new Repeats();

  constructor(
    public hold: Hold,
    private readonly onDone: (result: CrossResult) => void,
    private readonly now: () => number = () => performance.now(),
    private readonly seenByUser = (turn: Turn, hold: Hold, _meaning: Meaning) => asSeenBy(hold, turn).face,
  ) {}

  /** The cross is at the bottom. */
  get cross(): Face {
    return OPPOSITE[this.hold.up];
  }

  /** What the user calls the layer that was turned. */
  seen(turn: Turn, meaning = IN_CASE): Face {
    return this.seenByUser(turn, this.hold, meaning);
  }

  stop(): void {
    this.phase = 'idle';
    this.tracker = null;
    this.revealed = false;
    this.wish = null;
  }

  /** @param setup turns from the cube's position to the cross. Without any, it is there already. */
  begin(facelets: Facelets, hold: Hold, setup: Turn[], isBlind = false): void {
    this.stop();
    this.isBlind = isBlind;
    this.facelets = facelets;
    this.hold = hold;
    this.tracker = new ScrambleTracker(facelets, setup);
    this.phase = 'setup';
    this.sign.reset();
    if (setup.length === 0) this.present();
  }

  private present(): void {
    this.phase = 'plan';
    this.start = this.facelets;
    this.tracker = null;
    this.best = this.shortest();
    this.sign.reset();
    this.clear();
  }

  private clear(): void {
    this.turns = [];
    this.timed = [];
  }

  private readonly shortest = () => bestCross(this.facelets, this.cross, (turn) => asSeenBy(this.hold, turn));

  /** Shows the shortest way from here. */
  reveal(): void {
    if (this.phase !== 'plan' && this.phase !== 'solve') return;
    this.revealed = true;
    this.tracker = new ScrambleTracker(this.facelets, this.shortest());
  }

  /** The eyes are closed right now. */
  get isInTheDark(): boolean {
    return this.isBlind && !this.revealed && this.phase === 'solve';
  }

  /** The eyes open, but the cross isn't solved. */
  giveUp(): void {
    if (this.isInTheDark && this.turns.length) this.finish('missed');
  }

  /** Too far away from the turns to go back. */
  get isLost(): boolean {
    return (this.tracker?.fix.length ?? 0) > LOST_AFTER;
  }

  private get recording(): Recording {
    return recordTurns(this.start, this.turns, this.timed);
  }

  /** What was turned in a cross that isn't solved. Null if there is nothing. */
  get unfinished(): Recording | null {
    return this.phase === 'solve' && this.turns.length ? this.recording : null;
  }

  get isRunning(): boolean {
    return this.phase === 'solve';
  }

  get elapsed(): number {
    return this.isRunning ? Math.max(0, this.now() - this.startedAt) : 0;
  }

  turn(turn: Turn, cubeTime: number | null, hostTime: number | null): void {
    this.facelets = applyTurn(this.facelets, turn);
    this.tracker?.turn(turn, this.facelets);
    if (this.phase === 'idle' || this.phase === 'done') return;
    const { face, count } = this.sign.add(turn, this.seen(turn));
    const isSign = count === ALL_THE_WAY;
    if (isSign) this.sign.reset();

    if (this.phase === 'setup') {
      if (this.tracker!.complete) this.present();
      else if (isSign && face === 'R') this.wish = 'skip';
      return;
    }

    if (this.timed.length === 0) this.startedAt = hostTime ?? this.now();
    this.phase = 'solve';
    this.turns.push(turn);
    this.timed.push({ cubeTime, hostTime, noticed: this.now() });
    if (crossLength(this.facelets, this.cross) === 0) return this.finish(this.revealed ? 'helped' : 'solved');
    if (isSign) this.obey(face);
    if (this.phase !== 'solve') return;
    if (this.facelets === this.start && this.turns.length <= SLIP_TURNS) {
      this.phase = 'plan';
      this.clear();
    } else if (this.revealed && this.isLost) this.reveal();
  }

  /** A layer that went all the way round asks for something and doesn't belong to the solution. */
  private obey(face: Face): void {
    this.turns.splice(-ALL_THE_WAY);
    this.timed.splice(-ALL_THE_WAY);
    if (face === 'D') this.wish = 'again';
    else if (face === 'R') this.wish = 'skip';
    else if (face !== 'U') {
      // Whoever has begun with closed eyes and is lost opens them.
      if (this.isInTheDark && this.turns.length) this.giveUp();
      else this.reveal();
    }
  }

  private finish(outcome: CrossResult['outcome']): void {
    this.isUntimed = this.timed.every(({ cubeTime, hostTime }) => cubeTime === null && hostTime === null);
    if (this.isUntimed) return;
    this.phase = 'done';
    this.tracker = null;
    this.missing = {
      turns: crossLength(this.facelets, this.cross),
      edges: CROSS_VIEWS[this.cross].crossEdges.filter((edge) => isEdgeSolved(this.facelets, edge)).length,
    };
    this.onDone({
      best: this.best.length,
      turns: countTurns(this.turns),
      time: Math.round(solveDuration(this.timed)),
      outcome,
      recording: this.recording,
    });
  }

  /** The position after the shortest way was followed so far, for showing it. */
  after(count: number): Facelets {
    return applyTurns(this.start, this.best.slice(0, count));
  }
}
