import type { Hold } from '../cube/geometry';
import type { Facelets, Turn } from '../cube/model';
import { formatMove, holdIfTipped, isRotation, parseAlg, resolve, type Move } from '../cube/notation';
import type { Stage } from '../cube/stages';
import { topTurnsBefore } from '../algs/library';
import { ScrambleTracker } from '../scramble/tracker';

export interface GuideStep {
  text: string;
  group: number;
  /** Turns the top layer so that the algorithm fits. */
  adjusts: boolean;
  state: 'done' | 'next' | '';
}

/** Leads through an algorithm and always knows where the cube is in it, even with slices and rotations. */
export class AlgGuide {
  private readonly moves: (Move & { adjusts?: boolean })[];
  private readonly moveOf: number[];
  private readonly tracker: ScrambleTracker;
  /** How the cube is held after the algorithm. */
  readonly holdAfter: Hold;
  /** The same if the last turn was a wide one, done with the other side. */
  readonly holdIfTipped: Hold | null;

  /** @param stage what the algorithm achieves, or how often the top has to be turned before it */
  constructor(
    start: Facelets,
    readonly alg: string,
    readonly hold: Hold,
    stage: Stage | number,
  ) {
    const moves = parseAlg(alg);
    this.moves = turnTopFirst(moves, typeof stage === 'number' ? stage : (topTurnsBefore(start, moves, hold, stage) ?? 0));
    const { turns, moveOf, hold: after } = resolve(this.moves, hold);
    this.moveOf = moveOf;
    this.holdAfter = after;
    this.holdIfTipped = holdIfTipped(this.moves, hold);
    this.tracker = new ScrambleTracker(start, turns);
  }

  turn(turn: Turn, facelets: Facelets): void {
    this.tracker.turn(turn, facelets);
  }

  /** Turns that lead back to the algorithm after a wrong one. */
  get fix(): Turn[] {
    return this.tracker.fix;
  }

  get done(): number {
    return this.tracker.done;
  }

  /** Everything still to turn, including the way back after a wrong turn. */
  get remaining(): Turn[] {
    return this.tracker.remaining;
  }

  /** How the cube is held after the rotations that the algorithm begins with. */
  get readyHold(): Hold {
    const first = this.moves.findIndex((move) => !isRotation(move) && move.name !== 'U');
    return resolve(this.moves.slice(0, Math.max(0, first)), this.hold).hold;
  }

  /** How the cube is held at the current point of the algorithm. */
  get currentHold(): Hold {
    const { done, turns } = this.tracker;
    const upTo = done < turns.length ? this.moveOf[done] : this.moves.length;
    return resolve(this.moves.slice(0, upTo), this.hold).hold;
  }

  get steps(): GuideStep[] {
    const { done, turns } = this.tracker;
    const next = done < turns.length ? this.moveOf[done] : this.moves.length;
    // The cube can't sense rotations, so they belong to the move after them.
    let firstOpen = next;
    while (firstOpen > 0 && !this.moveOf.includes(firstOpen - 1)) firstOpen--;
    return this.moves.map((move, i) => ({
      text: formatMove(move),
      group: move.group,
      adjusts: move.adjusts ?? false,
      state: i < firstOpen ? 'done' : i <= next ? 'next' : '',
    }));
  }
}

/** Puts turns of the top layer in front of an algorithm, merged with its own first turn if that is one too. */
export function turnTopFirst(moves: Move[], amount: number): (Move & { adjusts?: boolean })[] {
  if (amount === 0) return moves;
  // A rotation around the vertical axis doesn't change which layer is on top.
  const first = moves.findIndex(({ name }) => name !== 'y');
  if (moves[first]?.name === 'U') {
    const merged = (moves[first].amount + amount) % 4;
    if (merged === 0) return moves.filter((_, i) => i !== first);
    return moves.map((move, i) => (i === first ? { ...move, amount: merged as Move['amount'] } : move));
  }
  return [{ name: 'U', amount: amount as Move['amount'], group: -1, adjusts: true }, ...moves];
}
