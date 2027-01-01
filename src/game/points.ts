import type { Tile } from './hop';

/** What a turn is worth, by its moment. */
export const WORTH = { perfect: 150, good: 50 };
/** After so many right turns in a row, every turn counts twice, then three times, and so on. */
export const STEPS = [10, 25, 50, 100];
/** For a solved cube, whatever the combo is. */
export const SOLVED_CUBE = 1000;

/** What a turn has brought. */
export interface Gain {
  points: number;
  /** The combo has gone up with it: from now on, every turn counts so many times. */
  step: number | null;
}

/** Counts the points of a run. The more right turns there are in a row, the more each of them is worth. */
export class Points {
  total = 0;
  /** How many of them are only there because of the combo. */
  fromCombo = 0;
  /** Right turns since the last mistake. */
  row = 0;
  highest = 1;
  /** Every change of the combo, in seconds since the run began. */
  readonly course: { time: number; combo: number }[] = [];

  /** So many times every turn counts. */
  get combo(): number {
    return 1 + STEPS.filter((step) => this.row >= step).length;
  }

  /** @param trigger the turns of the trigger that is finished without a mistake now. They all count once more. */
  hit(tile: Tile, trigger: Tile[]): Gain {
    const { combo } = this;
    const worth = worthOf(tile) * (tile.isBlind ? 2 : 1) + trigger.reduce((sum, one) => sum + worthOf(one), 0);
    this.total += worth * combo;
    this.fromCombo += worth * (combo - 1);
    this.row++;
    const isUp = this.combo > combo;
    if (isUp) this.note(tile.hitAt);
    return { points: worth * combo, step: isUp ? this.combo : null };
  }

  slip(time: number): void {
    const { combo } = this;
    this.row = 0;
    if (combo > 1) this.note(time);
  }

  solved(): void {
    this.total += SOLVED_CUBE;
  }

  private note(time: number): void {
    const { combo } = this;
    this.course.push({ time, combo });
    this.highest = Math.max(this.highest, combo);
  }
}

const worthOf = ({ grade }: Tile) => (grade === 'perfect' ? WORTH.perfect : WORTH.good);
