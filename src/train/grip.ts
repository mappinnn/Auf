import { crossOf, topTurnsBefore } from '../algs/library';
import { holdMap, HOLDS, OPPOSITE, sameHold, type Face, type Hold } from '../cube/geometry';
import { applyTurn, invert, simplify, type Facelets, type Turn } from '../cube/model';
import { holdIfTipped, parseAlg, resolve } from '../cube/notation';
import { holdsWithTop, isReached, type Goal } from '../cube/stages';

export type Trust = 'guess' | 'earlier' | 'sensed' | 'fixed';

/** One way to solve the case, in turns of the cube on the screen. */
interface Way {
  turns: Turn[];
  /** How the cube on the screen would be held before and afterwards. */
  before: Hold;
  after: Hold;
  /** The same if the last turn was a wide one, done with the other side. */
  tipped: Hold | null;
  isOneHanded: boolean;
}

/**
 * For the cube, an algorithm that only turns the right side and the top is the same as one with the left hand from the
 * other side. As soon as the front takes part, nobody turns it like that.
 */
export const isOneHanded = (alg: string): boolean => !(/[RL]/i.test(alg) && /[FB]/i.test(alg));

/** So many quarter turns have to speak for another grip than the one of earlier cases or of the sensor. */
const EVIDENCE = { earlier: 4, sensed: 6 };
const EVIDENCE_SHOWN = 3;

const quarters = (turns: Turn[]) => turns.reduce((sum, { amount }) => sum + (amount === 2 ? 2 : 1), 0);

/** Whether turns are the beginning of a way. Half of a half turn counts, and opposite layers in any order. */
const begins = (turns: Turn[], way: Turn[]): boolean =>
  quarters(simplify([...invert(turns), ...way])) === quarters(way) - quarters(turns);

/** How the real cube was held at the start of a case and at its end. */
export interface HeldWay {
  before: Hold;
  after: Hold;
  /** Nobody would turn this while holding the cube in another way. */
  isClear: boolean;
  /** The last turn doesn't tip the cube over, so its sensor tells how it is held right after it. */
  isSteady: boolean;
  /** The last turn did tip it over, but it was done with the layer on the other side. */
  isTipped: boolean;
}

/** All ways to hold the cube in which these turns are one of the algorithms, possibly after turning the top. */
export function heldWays(turns: Turn[], algs: string[]): HeldWay[] {
  const done = simplify(turns);
  const undo = invert(done);
  return algs.flatMap((alg) => {
    const moves = parseAlg(alg);
    const isClear = !isOneHanded(alg);
    return HOLDS.flatMap((before) => {
      const { turns: way, hold: after } = resolve(moves, before);
      const isIt = ([0, 1, 2, 3] as const).some((amount) => simplify([...undo, ...(amount ? [{ face: before.up, amount }] : []), ...way]).length === 0);
      if (!isIt) return [];
      const tipped = holdIfTipped(moves, before);
      const same = { before, isClear, isSteady: !tipped };
      return [{ ...same, after, isTipped: false }, ...(tipped ? [{ ...same, after: tipped, isTipped: true }] : [])];
    });
  });
}

/**
 * An algorithm that needs the right side only can be turned with the left hand as well, from behind. And whoever does it
 * may already have held the cube like that, instead of turning it as the algorithm says.
 */
export function withEitherHand(way: HeldWay): HeldWay[] {
  const { after } = way;
  const behind = { up: after.up, front: OPPOSITE[after.front] };
  return [way, ...[after, behind].filter((hold) => !sameHold(hold, way.before)).map((hold) => ({ ...way, before: hold, after: hold })), ...(sameHold(way.before, after) ? [] : [{ ...way, after: behind }])];
}

/** From the most to the least likely: turned to another side, upside down, then everything else. */
function byLikelihood(guess: Hold): Hold[] {
  const doubt = ({ up, front }: Hold) =>
    (up === guess.up ? 0 : up === OPPOSITE[guess.up] ? 3 : 6) + (front === guess.front ? 0 : front === OPPOSITE[guess.front] ? 2 : 1);
  return [...HOLDS].sort((a, b) => doubt(a) - doubt(b));
}

/**
 * For cases that are only on the screen. The cube in the user's hands shows something else, so its
 * colours don't tell how it is held. But only one grip makes sense of the turns: the one in which they
 * solve the case.
 */
export class GripFinder {
  /** How the real cube is held while the one on the screen is held like `hold`. */
  grip: Hold;
  private readonly ways: Way[] = [];
  private likely: Hold[];
  private turns: Turn[] = [];
  /** Other grips that need no more than one turn to be believed, because the cube was held like that a moment ago. */
  private others: Hold[] = [];
  /** So many quarter turns made sense with the guess. */
  private agreed = 0;

  /**
   * @param hold how the cube is held on the screen
   * @param algs known algorithms for the case, the one that may be shown first
   * @param guess how the real cube was held last
   * @param trust whether the guess is only a guess, comes from earlier turns or the sensor, or can't be wrong
   */
  constructor(
    private readonly start: Facelets,
    readonly hold: Hold,
    private readonly stage: Goal,
    algs: string[],
    private guess: Hold,
    public trust: Trust,
  ) {
    this.grip = guess;
    this.likely = byLikelihood(guess);
    // Somebody may also turn the whole cube instead of the top layer.
    const sides = [hold, ...holdsWithTop(hold.up).filter((side) => !sameHold(side, hold))];
    for (const alg of algs) {
      const moves = parseAlg(alg);
      for (const side of sides) {
        const amount = topTurnsBefore(start, moves, side, stage);
        if (amount === null) continue;
        const { turns, hold: after } = resolve(moves, side);
        this.ways.push({ turns: simplify([...(amount ? [{ face: hold.up, amount }] : []), ...turns]), before: side, after, tipped: holdIfTipped(moves, side), isOneHanded: isOneHanded(alg) });
      }
    }
  }

  /** Takes in a turn of the real cube. Returns whether that changes what the earlier turns meant. */
  turn(turn: Turn, algIsShown: boolean): boolean {
    this.turns.push(turn);
    if (this.trust === 'fixed') return false;
    const before = this.grip;
    this.grip = this.find(algIsShown);
    return !sameHold(before, this.grip);
  }

  /** Before the first turn, it turned out how the real cube is held. */
  regrip(grip: Hold, trust = this.trust, others: Hold[] = []): void {
    this.grip = this.guess = grip;
    this.trust = trust;
    this.others = others;
    this.likely = byLikelihood(grip);
  }

  restart(): void {
    this.turns = [];
    this.agreed = 0;
  }

  /** What a turn of the real cube does on the screen. */
  onScreen({ face, amount }: Turn, grip = this.grip): Turn {
    return { face: holdMap(this.hold).toCube[holdMap(grip).toHolder[face]], amount };
  }

  /** The turn of the real cube that does this on the screen. */
  inHand({ face, amount }: Turn): Turn {
    return { face: holdMap(this.grip).toCube[holdMap(this.hold).toHolder[face]], amount };
  }

  /** Only one way of holding the cube makes sense of the solution. Symmetrical cases look the same from two or four sides. */
  get isUnique(): boolean {
    return HOLDS.filter((grip) => this.solves(grip)).length === 1;
  }

  /** The solution was a known algorithm that people only turn when they hold the cube as it says. */
  get isClear(): boolean {
    return this.way?.isOneHanded === false;
  }

  /** How the real cube was held before the solution. */
  get before(): Hold {
    const { way } = this;
    return way ? this.gripFor(way.before) : this.grip;
  }

  /** How the real cube is held after the solution, if it was a known algorithm with rotations. */
  get after(): Hold {
    const { way } = this;
    return way ? this.gripFor(way.after) : this.grip;
  }

  /** The same if the last turn was a wide one, done with the other side. */
  get tipped(): Hold | null {
    const tipped = this.way?.tipped;
    return tipped ? this.gripFor(tipped) : null;
  }

  /** How the real cube is held while the one on the screen is held in another way than at the start. */
  gripFor({ up, front }: Hold): Hold {
    const inHand = (face: Face) => this.inHand({ face, amount: 1 }).face;
    return { up: inHand(up), front: inHand(front) };
  }

  /** The known algorithm that was turned. */
  private get way(): Way | undefined {
    return this.ways.find(({ turns }) => simplify([...invert(this.seen(this.grip)), ...turns]).length === 0);
  }

  private seen(grip: Hold): Turn[] {
    return simplify(this.turns.map((turn) => this.onScreen(turn, grip)));
  }

  private solves(grip: Hold): boolean {
    return isReached(this.seen(grip).reduce(applyTurn, this.start), this.stage, crossOf(this.hold));
  }

  private find(algIsShown: boolean): Hold {
    const { trust } = this;
    const fits = (grip: Hold, ways: Way[]) => {
      const seen = this.seen(grip);
      return ways.some(({ turns }) => begins(seen, turns));
    };
    const count = quarters(simplify(this.turns));
    const isExplained = fits(this.guess, this.ways);
    if (isExplained) this.agreed = count;
    // Without earlier cases, the guess is no better than any grip that fits. Otherwise, only turns count that it can't explain.
    const isSure = trust === 'earlier' || trust === 'sensed';
    // In the middle of a known algorithm, a pair can seem to be in, but only for somebody who holds the cube in another way.
    const solved = [this.grip, ...(isSure && isExplained ? [] : [...this.others, ...this.likely])].find((grip) => this.solves(grip));
    if (solved) return solved;

    const hasEvidence = !isSure || count - this.agreed >= (algIsShown && trust === 'earlier' ? EVIDENCE_SHOWN : EVIDENCE[trust]);
    const grips = [...(isSure ? [this.guess] : []), this.grip, ...this.others, ...(hasEvidence ? this.likely : [])];
    // Whoever sees the algorithm most likely follows it.
    for (const ways of algIsShown ? [this.ways.slice(0, 1), this.ways] : [this.ways]) {
      const fitting = grips.find((grip) => fits(grip, ways));
      if (fitting) return fitting;
    }
    // A wrong turn, or a way that the app doesn't know.
    return this.grip;
  }
}
