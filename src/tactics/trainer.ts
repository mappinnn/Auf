import { easiest } from '../cross/table';
import type { Face, Hold } from '../cube/geometry';
import { appendTurn, applyTurn, SOLVED, type Facelets, type Turn } from '../cube/model';
import { CROSS_VIEWS, finishedPieces, type Piece } from '../cube/pieces';
import { ScrambleTracker } from '../scramble/tracker';
import { asSeenBy } from '../train/setup';
import { ALL_THE_WAY, IN_CASE, Repeats, type Meaning } from '../train/signs';
import { isGoal, slotOf, type Puzzle } from './puzzle';

/** Turns that follow a full turn this fast still belong to it. */
const TAIL = 400;

/** Why a try didn't count. */
export interface Miss {
  turns: Turn[];
  /** The goal was reached, but there is a shorter way. */
  isLong: boolean;
}

/**
 * A puzzle on the screen, with the cube as its controller. Turns can be taken back, and only when so many turns are on
 * the cube as the puzzle needs and the hands are still, it counts.
 */
export class TacticTrainer {
  phase: 'idle' | 'try' | 'done' = 'idle';
  puzzle: Puzzle | null = null;
  position: Facelets = SOLVED;
  hold: Hold = { up: 'U', front: 'F' };
  /** Since the start of this try, with those left out that were taken back. */
  turns: Turn[] = [];
  /** Nothing has been missed or shown yet. */
  isFirst = true;
  /** The solution is on the screen, to turn along. */
  way: ScrambleTracker | null = null;
  miss: Miss | null = null;
  /** What the user asked for with the cube. */
  wish: 'skip' | null = null;
  private readonly sign = new Repeats();
  /** The last quarter turn of a layer that went all the way round, and when that was. */
  private tail: { turn: Turn; at: number } | null = null;

  /** @param onFirst the first try is over, and only this one counts */
  constructor(
    private readonly onFirst: (solved: boolean) => void,
    private readonly seenByUser = (turn: Turn, hold: Hold, _meaning: Meaning) => asSeenBy(hold, turn).face,
  ) {}

  begin(puzzle: Puzzle, hold: Hold, isFirst: boolean): void {
    Object.assign(this, { puzzle, hold, isFirst, phase: 'try', way: null, miss: null, wish: null });
    this.startOver();
  }

  stop(): void {
    this.phase = 'idle';
    this.puzzle = null;
  }

  /** Back to where the puzzle began. */
  startOver(): void {
    this.position = this.puzzle!.start;
    this.turns = [];
    this.sign.reset();
    if (this.way) this.way = this.solution();
  }

  /** The solution that is the easiest to turn. Empty without a puzzle. */
  get best(): Turn[] {
    return this.puzzle ? easiest(this.puzzle.solutions, (turn) => asSeenBy(this.hold, turn)) : [];
  }

  private solution(): ScrambleTracker {
    return new ScrambleTracker(this.puzzle!.start, this.best);
  }

  get isSolved(): boolean {
    return this.phase === 'done';
  }

  /** All turns that the puzzle allows are used, without success. */
  get isOver(): boolean {
    return this.phase === 'try' && !this.way && this.turns.length >= this.puzzle!.turns;
  }

  turn(turn: Turn, now = performance.now()): void {
    if (this.phase !== 'try') return;
    this.wish = null;
    if (this.isTail(turn, now)) return;
    this.position = applyTurn(this.position, turn);
    this.turns = appendTurn(this.turns, turn);
    this.way?.turn(turn, this.position);
    const { face, count } = this.sign.add(turn, this.seen(turn));
    if (count === ALL_THE_WAY) {
      this.sign.reset();
      this.tail = { turn, at: now };
      return this.obey(face);
    }
    if (!isGoal(this.position, this.puzzle!)) return;
    if (this.turns.length <= this.puzzle!.turns || this.way) this.finish();
    else this.fail(true);
  }

  /** If the turn before was the same, a layer is all the way round too early, and one more turn comes. */
  private isTail(turn: Turn, now: number): boolean {
    const { tail } = this;
    this.tail = null;
    if (tail?.turn.face !== turn.face || tail.turn.amount !== turn.amount || now - tail.at > TAIL) return false;
    this.tail = { turn, at: now };
    return true;
  }

  seen(turn: Turn, meaning = IN_CASE): Face {
    return this.seenByUser(turn, this.hold, meaning);
  }

  /** The hands are still. */
  rest(): void {
    if (this.isOver) this.fail(false);
  }

  private obey(face: Face): void {
    if (face === 'L') this.show();
    else if (face === 'D') this.startOver();
    else if (face === 'R') this.wish = 'skip';
  }

  /** Shows the solution. Then the puzzle isn't solved alone any more. */
  show(): void {
    if (this.phase !== 'try' || this.way) return;
    this.end(false);
    this.miss = null;
    this.way = this.solution();
    this.startOver();
  }

  private fail(isLong: boolean): void {
    this.miss = { turns: this.turns, isLong };
    this.end(false);
    this.startOver();
  }

  private finish(): void {
    this.phase = 'done';
    this.end(true);
  }

  private end(solved: boolean): void {
    if (!this.isFirst) return;
    this.isFirst = false;
    this.onFirst(solved);
  }

  /** The pieces that the puzzle is about, and those that have to stay in place. Null if that is all of them. */
  get lit(): Piece[] | null {
    const { puzzle } = this;
    if (!puzzle || puzzle.theme === 'solve') return null;
    const view = CROSS_VIEWS[puzzle.cross];
    if (puzzle.theme === 'cross') return view.crossEdges;
    const { corner, edge } = slotOf(puzzle)!;
    return [...finishedPieces(puzzle.start, view), corner, edge];
  }
}
