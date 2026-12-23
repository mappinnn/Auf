import { appendTurn, applyTurns, invert, isOpposite, simplify, type Facelets, type Turn } from '../cube/model';

/** Follows the cube through a scramble, turn by turn. */
export class ScrambleTracker {
  /** Number of scramble turns that are done. */
  done = 0;
  /** Turns made since then that don't complete the next one. */
  private pending: Turn[] = [];
  private readonly states: Facelets[];

  constructor(
    from: Facelets,
    readonly turns: Turn[],
  ) {
    this.states = [from];
    for (const turn of turns) this.states.push(applyTurns(this.states.at(-1)!, [turn]));
  }

  get complete(): boolean {
    return this.done === this.turns.length && this.pending.length === 0;
  }

  /** `facelets` is the cube after `turn`. */
  turn(turn: Turn, facelets: Facelets): void {
    const reached = this.states.lastIndexOf(facelets);
    if (reached >= 0) {
      this.done = reached;
      this.pending = [];
    } else {
      this.pending = appendTurn(this.pending, turn);
    }
  }

  /** The turn to do now, as an index into `turns`. */
  get next(): number {
    return this.isDone(this.done) ? this.done + 1 : this.done;
  }

  /** Whether a turn is done. Two opposite layers can be turned in either order. */
  isDone(index: number): boolean {
    if (index < this.done) return true;
    const turn = this.turns[index];
    return (
      index < this.done + 2 &&
      this.isPartial() &&
      this.pending.some(({ face, amount }) => face === turn?.face && amount === turn.amount)
    );
  }

  /** The next turn has begun: one half of a half turn is done. */
  get halfway(): boolean {
    const turn = this.turns[this.next];
    return this.isPartial() && this.pending.some(({ face }) => face === turn?.face);
  }

  /** Everything still to turn, including the way back after a wrong turn. */
  get remaining(): Turn[] {
    return simplify([...invert(this.pending), ...this.turns.slice(this.done)]);
  }

  /** Turns that bring the cube back on track. Empty while everything is fine. */
  get fix(): Turn[] {
    if (this.isPartial()) return [];
    const undo = invert(this.pending);
    const next = this.turns[this.done];
    // After R2 instead of R, a single R' is enough: aim for the next turn if that takes no longer.
    const ahead = next ? appendTurn(undo, next) : undo;
    return ahead.length <= undo.length && ahead.length > 0 ? ahead : undo;
  }

  /** Halfway through a half turn, or doing two opposite layers in the other order. */
  private isPartial(): boolean {
    if (this.pending.length === 0) return false;
    const [next, after] = this.turns.slice(this.done, this.done + 2);
    if (!next) return false;
    const expected = after && isOpposite(next.face, after.face) ? [next, after] : [next];
    return this.pending.every((turn) =>
      expected.some((want) => want.face === turn.face && (want.amount === turn.amount || want.amount === 2)),
    );
  }
}
