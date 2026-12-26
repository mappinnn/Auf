import { formatAlg, type Move } from '../cube/notation';
import { splitAlg } from './parts';

/** So often in a row, the turns so far have to work from memory before the next part comes. */
const TIMES = 2;
/** The same for the whole algorithm. */
const TIMES_AT_LAST = 3;
/** After so many failed runs in a row, the new part is shown again. */
const FAILURES = 2;

export type LessonState = Pick<Lesson, 'alg' | 'part' | 'isShown' | 'right'>;

/** Somebody learns an algorithm: one part after the other, each together with everything before it. */
export class Lesson {
  readonly parts: Move[][];
  /** The part that is new at the moment. */
  part = 0;
  /** The new part is shown. After that, everything has to come from memory. */
  isShown = true;
  /** Runs from memory in a row. */
  right = 0;
  private failures = 0;

  constructor(readonly alg: string) {
    this.parts = splitAlg(alg);
  }

  /** What it takes to go on later. */
  save(): LessonState {
    const { alg, part, isShown, right } = this;
    return { alg, part, isShown, right };
  }

  static resume({ alg, part, isShown, right }: LessonState): Lesson {
    return Object.assign(new Lesson(alg), { part, isShown, right });
  }

  /** All parts so far, which make up one run. */
  get moves(): Move[] {
    return this.parts.slice(0, this.part + 1).flat();
  }

  get run(): string {
    return formatAlg(this.moves);
  }

  /** How many moves of the run came with earlier parts. */
  get before(): number {
    return this.parts.slice(0, this.part).flat().length;
  }

  get isLast(): boolean {
    return this.part === this.parts.length - 1;
  }

  get times(): number {
    return this.isLast ? TIMES_AT_LAST : TIMES;
  }

  /** The parts so far work, so the next one can come. */
  get isKnown(): boolean {
    return this.right >= this.times;
  }

  /** The run got to its end. */
  complete(isFromMemory: boolean): void {
    if (this.isShown) this.isShown = false;
    else if (isFromMemory) {
      this.right++;
      this.failures = 0;
    } else this.fail();
  }

  /** The run went wrong, or the algorithm had to be shown. */
  fail(): void {
    this.right = 0;
    if (this.isShown || ++this.failures < FAILURES) return;
    this.failures = 0;
    this.isShown = true;
  }

  /** Goes on with the next part, even if this one isn't known yet. Returns whether there was one. */
  next(): boolean {
    if (this.isLast) return false;
    this.part++;
    this.isShown = true;
    this.right = 0;
    this.failures = 0;
    return true;
  }

  /** Another run from memory, although the parts so far work already. */
  repeat(): void {
    this.right = this.times - 1;
  }
}
