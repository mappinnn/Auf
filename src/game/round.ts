import { FACES, OPPOSITE, type Face } from '../cube/geometry';
import { appendTurn, formatTurn, invert, isOpposite, type Turn } from '../cube/model';

/** Milliseconds of a round. */
export const LENGTH = 60_000;
/** So many right turns in a row fill a face, */
export const FACE = 9;
/** and each full face adds this time. With much more, a fast player would never run out of it. */
export const BONUS = 1000;
/** After so many right turns, the other three sides join in, and later half turns. */
export const ALL_SIDES = 12;
export const HALF_TURNS = 36;

/** Known turns, the current one included. */
const AHEAD = 7;
/** So many wrong turns that new ones are easier than going back. */
const LOST_AFTER = 3;
/** Nobody looks for a turn any longer. Then something else came in between. */
const LONGEST = 3000;
/** How much more often a slow turn comes up. */
const MORE = 3;

export type Answer =
  /** One more, or even two at once. */
  | 'right'
  /** The same, and a face is full. */
  | 'full'
  | 'wrong'
  /** Too far off. New turns are there. */
  | 'lost'
  /** Something in between, such as half of a half turn, or a part of the way back. */
  | 'step';

/** A round of the scramble game: as many turns as possible before the time is up. */
export class Round {
  phase: 'ready' | 'play' | 'over' = 'ready';
  score = 0;
  streak = 0;
  longest = 0;
  mistakes = 0;
  /** Faces that were filled. */
  faces = 0;
  /** What to turn, the current one first. */
  queue: Turn[] = [];
  /** The turn that was done last. */
  last: Turn | null = null;
  /** Goes up when all turns are replaced by new ones. */
  deals = 0;
  /** For every kind of turn, how often it was done and how many milliseconds that took in total. */
  readonly times: Record<string, [count: number, total: number]> = {};
  /** Turns made since the last right one. */
  private pending: Turn[] = [];
  private startedAt = 0;
  private endsAt = 0;
  private lastAt = 0;

  /** @param slow turns that should come up more often */
  constructor(
    private readonly slow: ReadonlySet<string> = new Set(),
    private readonly random: () => number = Math.random,
  ) {
    this.deal();
  }

  /** Milliseconds left. */
  left(now: number): number {
    return this.phase === 'ready' ? LENGTH : Math.max(0, this.endsAt - now);
  }

  /** Milliseconds that the round lasts, with everything won so far. */
  get length(): number {
    return this.phase === 'ready' ? LENGTH : this.endsAt - this.startedAt;
  }

  /** Ends the round when its time is up. Returns whether it is over. */
  check(now: number): boolean {
    if (this.phase === 'play' && now >= this.endsAt) this.phase = 'over';
    return this.phase === 'over';
  }

  /** Returns null if the turn means nothing: before the start or after the end. */
  turn(turn: Turn, now: number): Answer | null {
    if (this.check(now)) return null;
    now = Math.max(now, this.lastAt);
    if (this.phase === 'ready') {
      // Whatever else is turned now, the round hasn't begun.
      if (!isSame(turn, this.queue[0])) return null;
      this.phase = 'play';
      this.startedAt = now;
      this.endsAt = now + LENGTH;
    }
    const wasOff = this.isOff;
    this.pending = appendTurn(this.pending, turn);
    if (this.isOff) return wasOff ? this.goOnOff() : this.miss();

    const done: Turn[] = [];
    while (this.pending.some((made) => isSame(made, this.queue[0]))) done.push(this.advance());
    return done.length ? this.hit(done, now) : 'step';
  }

  /** Turns that bring the cube back to where the list goes on. */
  get wayBack(): Turn[] {
    return this.isOff ? invert(this.pending) : [];
  }

  get isOff(): boolean {
    const [next, after] = this.queue;
    // Two opposite layers can be turned in either order, or with both hands at once.
    const expected = isOpposite(next.face, after.face) ? [next, after] : [next];
    return !this.pending.every((made) => expected.some(({ face, amount }) => face === made.face && (amount === made.amount || amount === 2)));
  }

  /** One half of a half turn is done. */
  get isHalfway(): boolean {
    return !this.isOff && this.pending.some(({ face }) => face === this.queue[0].face);
  }

  /** The app has lost track of the cube. The list goes on with whatever it looks like now. */
  forgive(): void {
    this.pending = [];
  }

  private advance(): Turn {
    const turn = this.queue.shift()!;
    this.pending = this.pending.filter((made) => !isSame(made, turn));
    this.last = turn;
    this.queue.push(this.pick());
    return turn;
  }

  private hit(done: Turn[], now: number): Answer {
    // The clock starts with the first turn, so nobody knows how long that one took.
    if (this.score) {
      for (const turn of done) {
        const time = (this.times[formatTurn(turn)] ??= [0, 0]);
        time[0]++;
        time[1] += Math.min(LONGEST, now - this.lastAt) / done.length;
      }
    }
    this.lastAt = now;
    this.score += done.length;
    this.streak += done.length;
    this.longest = Math.max(this.longest, this.streak);
    if (this.streak % FACE >= done.length) return 'right';
    this.faces++;
    this.endsAt += BONUS;
    return 'full';
  }

  private miss(): Answer {
    this.streak = 0;
    this.mistakes++;
    return 'wrong';
  }

  private goOnOff(): Answer {
    if (this.pending.length < LOST_AFTER) return 'step';
    this.deal();
    return 'lost';
  }

  private deal(): void {
    this.pending = [];
    this.queue = [];
    this.last = null;
    this.deals++;
    while (this.queue.length < AHEAD) this.queue.push(this.pick());
  }

  private pick(): Turn {
    const number = this.score + this.queue.length;
    const before = [this.queue.at(-2) ?? this.last, this.queue.at(-1) ?? this.last];
    const isAllowed = (face: Face) => face !== before[1]?.face && !(face === before[0]?.face && before[1]?.face === OPPOSITE[face]);
    // A new round is often asked for with U2, so it doesn't begin with the same side.
    const start: Face[] = number ? ['R', 'U', 'F'] : ['R', 'F'];
    const options = (number < ALL_SIDES ? start : FACES).filter(isAllowed).flatMap((face): [Turn, number][] =>
      ([1, 2, 3] as const).map((amount) => {
        const turn = { face, amount };
        const often = amount === 2 ? (number < HALF_TURNS ? 0 : 1) : 2;
        return [turn, often * (this.slow.has(formatTurn(turn)) ? MORE : 1)];
      }),
    );
    let at = this.random() * options.reduce((sum, [, often]) => sum + often, 0);
    return options.find(([, often]) => (at -= often) < 0)![0];
  }
}

const isSame = (a: Turn, b: Turn) => a.face === b.face && a.amount === b.amount;
