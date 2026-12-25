import type { AlgCase } from '../algs/library';
import type { RushTry } from '../data/records';

/** Milliseconds of a round. */
export const LENGTH = 60_000;
/** So many cases in a row fill a row of a face, */
export const ROW = 3;
/** and each full row adds this time. */
export const BONUS = 3000;
/** Whoever is in the middle of a case when the time is up may finish it, if that takes no longer. */
export const OVERTIME = 5000;

/** How a case that was just seen changes its chance to come up again in this round. */
const AFTER_SOLVED = 0.5;
const AFTER_MISSED = 1.6;

export interface RushCase {
  item: AlgCase;
  /** How often it should come up, compared with the others. */
  weight: number;
}

type Solution = Pick<RushTry, 'turns' | 'execution'>;

export type RushAnswer =
  | 'right'
  /** The same, and a row is full. */
  | 'row'
  /** Solved, but only with the algorithm. */
  | 'helped';

/** A round of Case Rush: as many cases as possible before the time is up. */
export class Rush {
  phase: 'ready' | 'play' | 'over' = 'ready';
  score = 0;
  streak = 0;
  longest = 0;
  /** Tries that didn't solve their case. */
  mistakes = 0;
  /** Rows that were filled. */
  rows = 0;
  /** Counts the cases that came up. */
  number = 0;
  current: AlgCase | null = null;
  /** For every solved case, how often that was and how many milliseconds it took in total, with the time to find it. */
  readonly times: Record<string, [count: number, total: number]> = {};
  /** Cases that were skipped or needed help. */
  readonly missed: string[] = [];
  /** Every case so far, except for the current one. */
  readonly tries: RushTry[] = [];
  private readonly weights: Map<AlgCase, number>;
  /** The latest cases, which don't come up again right away. */
  private recent: AlgCase[] = [];
  private startedAt = 0;
  private shownAt = 0;
  /** When the first turn of the current case was done, */
  private begunAt: number | null = null;
  /** and how many of its tries went wrong. */
  private wrong = 0;
  private endsAt = 0;

  constructor(
    pool: RushCase[],
    private readonly random: () => number = Math.random,
  ) {
    this.weights = new Map(pool.map(({ item, weight }) => [item, weight]));
  }

  /** The first case comes up, and the clock starts. */
  start(now: number): void {
    this.phase = 'play';
    this.startedAt = now;
    this.endsAt = now + LENGTH;
    this.deal(now);
  }

  /** Milliseconds left. */
  left(now: number): number {
    return this.phase === 'ready' ? LENGTH : Math.max(0, this.endsAt - now);
  }

  /** The time is up, but the last case may still be finished. */
  isOvertime(now: number): boolean {
    return this.phase === 'play' && now >= this.endsAt;
  }

  /** Milliseconds that the round lasts, with everything won so far. */
  get length(): number {
    return this.phase === 'ready' ? LENGTH : this.endsAt - this.startedAt;
  }

  /**
   * Ends the round when its time is up. Returns whether it is over.
   *
   * @param isTurning the user is in the middle of a case
   */
  check(now: number, isTurning = false): boolean {
    if (this.isOvertime(now) && (!isTurning || now >= this.endsAt + OVERTIME)) {
      this.phase = 'over';
      if (this.current) this.note('open', now);
    }
    return this.phase === 'over';
  }

  /** The user turns. The first one ends the time to find the case. */
  begin(now: number): void {
    this.begunAt ??= now;
  }

  /**
   * The current case is solved. The next one comes up at once, unless the time is up.
   *
   * @param solution how many turns solved it, and how many milliseconds they took
   */
  solve(now: number, isHelped: boolean, solution: Solution): RushAnswer {
    const { id } = this.current!;
    let answer: RushAnswer = 'helped';
    if (isHelped) this.pass(id);
    else {
      const time = (this.times[id] ??= [0, 0]);
      time[0]++;
      time[1] += now - this.shownAt;
      this.score++;
      this.streak++;
      this.longest = Math.max(this.longest, this.streak);
      answer = this.streak % ROW ? 'right' : 'row';
    }
    if (answer === 'row') {
      this.rows++;
      this.endsAt += BONUS;
    }
    this.weigh(isHelped ? AFTER_MISSED : AFTER_SOLVED);
    this.note(isHelped ? 'helped' : 'solved', now, solution);
    if (!this.check(now)) this.deal(now);
    return answer;
  }

  /** The turns didn't solve the case. It starts over, which costs enough time already. */
  miss(): void {
    this.streak = 0;
    this.mistakes++;
    this.wrong++;
  }

  skip(now: number): void {
    this.pass(this.current!.id);
    this.weigh(AFTER_MISSED);
    this.note('skipped', now);
    if (!this.check(now)) this.deal(now);
  }

  private pass(id: string): void {
    this.missed.push(id);
    this.streak = 0;
  }

  /** The current case is over. */
  private note(outcome: RushTry['outcome'], now: number, { turns, execution }: Solution = { turns: 0, execution: 0 }): void {
    const total = now - this.shownAt;
    const turning = Math.min(total, execution);
    // If the first try was right, there was nothing else than finding it and turning it.
    const isStraight = this.wrong === 0 && (outcome === 'solved' || outcome === 'helped');
    const recognition = isStraight ? total - turning : Math.min(total - turning, (this.begunAt ?? now) - this.shownAt);
    this.tries.push({
      caseId: this.current!.id,
      outcome,
      recognition: Math.round(recognition),
      execution: Math.round(turning),
      lost: Math.round(total - turning - recognition),
      turns,
      mistakes: this.wrong,
    });
    this.current = null;
  }

  private weigh(factor: number): void {
    this.weights.set(this.current!, this.weights.get(this.current!)! * factor);
  }

  private deal(now: number): void {
    this.current = this.pick();
    this.number++;
    this.shownAt = now;
    this.begunAt = null;
    this.wrong = 0;
    // With only a few cases, all of them have to come up again soon.
    this.recent = [this.current, ...this.recent].slice(0, Math.min(3, Math.ceil(this.weights.size / 3)));
  }

  private pick(): AlgCase {
    const all = [...this.weights];
    const options = all.length > 1 ? all.filter(([item]) => !this.recent.includes(item)) : all;
    let at = this.random() * options.reduce((sum, [, weight]) => sum + weight, 0);
    return (options.find(([, weight]) => (at -= weight) < 0) ?? options.at(-1)!)[0];
  }
}
