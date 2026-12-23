import { topTurnsBefore } from '../algs/library';
import { HOLDS, holdMap, OPPOSITE, sameHold, type Face, type Hold } from '../cube/geometry';
import { applyTurn, type Facelets, type Turn } from '../cube/model';
import { isRotation, parseAlg, resolve, type Move } from '../cube/notation';
import type { Stage } from '../cube/stages';
import type { Trust } from './grip';
import { asSeenBy, everySide } from './setup';

/** A known way to solve the case, with the cube and how it is held after each of its turns. */
interface Way {
  states: Facelets[];
  holds: Hold[];
  /** Quarter turns up to there. */
  lengths: number[];
  /** The sides that a hand turns, alone or together with the middle. */
  sides: Set<Face>;
}

const quarters = ({ amount }: Turn) => (amount === 2 ? 2 : 1);

/** So many quarter turns have to speak for another way to hold the cube: with another side in front, or tipped over. */
const DOUBT: Record<Trust, { front: number; up: number }> = {
  guess: { front: 0.5, up: 2.5 },
  earlier: { front: 1.5, up: 4.5 },
  sensed: { front: 2.5, up: 4.5 },
  fixed: { front: Infinity, up: Infinity },
};
/** The same for an algorithm that starts from another side of the case, instead of turning the top first. */
const DOUBT_SIDE = 1.25;

/**
 * Tells how the cube is held in the middle of a case, even after a wrong turn. The beginning that fits a known
 * algorithm tells how it was held at first, and rotations and wide turns since then have tipped it over.
 */
export class HeldGuess {
  private readonly ways: Way[] = [];
  private turns: Turn[] = [];
  /** The cube on the screen after each turn, for every way to hold the real one. */
  private readonly seen: Facelets[][];

  /** @param hold how the cube is held on the screen */
  constructor(
    private readonly start: Facelets,
    private readonly hold: Hold,
    stage: Stage,
    algs: string[],
  ) {
    this.seen = HOLDS.map(() => [start]);
    for (const alg of algs) {
      const moves = parseAlg(alg);
      for (const side of everySide(hold)) {
        const amount = topTurnsBefore(start, moves, side, stage);
        if (amount !== null) this.ways.push(this.wayOf(amount ? [{ name: 'U', amount, group: -1 }, ...moves] : moves, side));
      }
    }
  }

  private wayOf(moves: Move[], side: Hold): Way {
    const { turns, moveOf } = resolve(moves, side);
    const way: Way = { states: [this.start], holds: [side], lengths: [0], sides: new Set() };
    turns.forEach((turn, i) => {
      way.states.push(applyTurn(way.states[i], turn));
      way.holds.push(resolve(moves.slice(0, moveOf[i] + 1), side).hold);
      way.lengths.push(way.lengths[i] + quarters(turn));
    });
    for (const move of moves) if (!isRotation(move)) way.sides.add(move.name === 'M' ? 'R' : (move.name.toUpperCase() as Face));
    return way;
  }

  turn(turn: Turn): void {
    this.turns.push(turn);
    HOLDS.forEach((grip, i) => this.seen[i].push(applyTurn(this.seen[i].at(-1)!, this.onScreen(turn, grip))));
  }

  restart(): void {
    this.turns = [];
    for (const states of this.seen) states.length = 1;
  }

  /**
   * How the real cube was held at the start of the case, and how it is held now.
   *
   * @param likely how it was held last
   */
  tell(likely: Hold, trust: Trust): { before: Hold; now: Hold } {
    let best = { score: -Infinity, before: likely, now: likely };
    HOLDS.forEach((grip, i) => {
      const doubt = sameHold(grip, likely) ? 0 : grip.up === likely.up ? DOUBT[trust].front : DOUBT[trust].up;
      if (doubt === Infinity) return;
      for (const way of this.ways) {
        const { at, step } = this.follow(this.seen[i], way);
        const score = way.lengths[step] - doubt - (sameHold(way.holds[0], this.hold) ? 0 : DOUBT_SIDE);
        if (score > best.score) best = { score, before: this.inHand(way.holds[0], grip), now: this.inHand(this.afterwards(way, step, at, grip), grip) };
      }
    });
    return best;
  }

  /** The last turn that was still on the way, and which step of it that was. */
  private follow(seen: Facelets[], { states }: Way): { at: number; step: number } {
    for (let at = seen.length - 1; at > 0; at--) {
      const step = states.lastIndexOf(seen[at]);
      if (step >= 0) return { at, step };
    }
    return { at: 0, step: 0 };
  }

  /** The turns since then. A side that no hand turns in this algorithm was most likely a wide turn of the opposite one. */
  private afterwards({ holds, sides }: Way, step: number, at: number, grip: Hold): Hold {
    return this.turns.slice(at).reduce((hold, turn) => {
      const { face, amount } = asSeenBy(hold, this.onScreen(turn, grip));
      const isWide = face !== 'D' && !sides.has(face) && sides.has(OPPOSITE[face]);
      return isWide ? resolve([{ name: OPPOSITE[face].toLowerCase() as Move['name'], amount, group: 0 }], hold).hold : hold;
    }, holds[step]);
  }

  private onScreen({ face, amount }: Turn, grip: Hold): Turn {
    return { face: holdMap(this.hold).toCube[holdMap(grip).toHolder[face]], amount };
  }

  /** How the real cube is held while the one on the screen would be held like this. */
  private inHand({ up, front }: Hold, grip: Hold): Hold {
    const real = (face: Face) => holdMap(grip).toCube[holdMap(this.hold).toHolder[face]];
    return { up: real(up), front: real(front) };
  }
}
