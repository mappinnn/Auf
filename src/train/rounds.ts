export interface RoundsState {
  queue: string[];
  round: number;
  solved: string[];
  skipped: number;
}

/** Deals cases in shuffled rounds: every case once per round, missed ones again a few cases later. */
export class Rounds {
  private queue: string[] = [];
  round = 0;
  /** Cases of this round that were solved. */
  private solved = new Set<string>();
  /** Cases left out of this round. */
  private skipped = 0;

  constructor(
    readonly cases: string[],
    private readonly random: () => number = Math.random,
  ) {}

  next(last: string | null): string {
    if (this.queue.length === 0) this.deal(last);
    return this.queue.shift()!;
  }

  /** A missed case comes back later in the same round. If a case is repeated right away, the last answer counts. */
  answer(caseId: string, isSolved: boolean): void {
    this.queue = this.queue.filter((id) => id !== caseId);
    if (isSolved) {
      this.solved.add(caseId);
    } else {
      this.solved.delete(caseId);
      this.queue.splice(Math.min(3, this.queue.length), 0, caseId);
    }
  }

  /** Leaves the case that was dealt last out of this round. If it was only a repetition, the earlier answer stays. */
  skip(caseId: string): void {
    if (!this.solved.has(caseId) && !this.queue.includes(caseId)) this.skipped++;
  }

  get done(): number {
    return this.solved.size;
  }

  /** How many cases this round has. */
  get size(): number {
    return this.cases.length - this.skipped;
  }

  /** Everything needed to go on later. */
  save(): RoundsState {
    const { queue, round, solved, skipped } = this;
    return { queue: [...queue], round, solved: [...solved], skipped };
  }

  static resume(cases: string[], { queue, round, solved, skipped }: RoundsState): Rounds {
    // Versions before 0.3.5.0 only noted how many were solved.
    return Object.assign(new Rounds(cases), { queue: queue.filter((id) => cases.includes(id)), round, solved: new Set(solved ?? []), skipped });
  }

  private deal(last: string | null): void {
    this.queue = [...this.cases];
    for (let i = this.queue.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
    }
    // Not the same case twice in a row.
    if (this.queue.length > 1 && this.queue[0] === last) this.queue.push(this.queue.shift()!);
    this.round++;
    this.solved = new Set();
    this.skipped = 0;
  }
}
