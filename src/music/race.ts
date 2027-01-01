import { Sheet } from './sheet';
import type { RaceSong } from './song';
import { RACE_SONGS } from './songs';
import { Stage } from './stage';
import type { BarOrder, Studio } from './studio';

/** How much slower and faster than written a song may get to end in time. */
const SLOWEST = 0.95;
const FASTEST = 1.06;
/** The last bar may go further, so that at least one of its beats falls on the end. */
const MOST_BENT = 0.12;
/** Seconds that are too short for another bar. */
const NOTHING = 0.15;

export interface Step {
  bar: number;
  pace: number;
}

/** The time is up, but the round isn't over yet. */
const overtime = ({ end }: RaceSong): Step => ({ bar: end - 1, pace: 1 });

/**
 * Which bar comes next and how fast it is, so that the last hit falls on the end of the round. Whoever has won time
 * hears a few bars again.
 *
 * @param bar the one that would come next
 * @param left seconds from the beginning of this bar to the end of the round
 */
export function goOn(sheet: Sheet, bar: number, left: number): Step {
  const { loop, end } = sheet.song as RaceSong;
  const [from, to] = loop;
  if (left < NOTHING) return overtime(sheet.song as RaceSong);
  const long = sheet.secondsTo(to, from) / (to - from);
  let again = Math.max(0, Math.ceil((left * SLOWEST - sheet.secondsTo(end, bar)) / long));
  if (bar >= to) {
    const back = Math.min(again, bar - from);
    bar -= back;
    again -= back;
  }
  const pace = (sheet.secondsTo(end, bar) + again * long) / left;
  if (pace <= FASTEST) return { bar, pace };
  const beat = sheet.secondsOf(bar) / 4;
  const bent = (Math.max(1, Math.round(left / beat)) * beat) / left;
  return { bar, pace: Math.min(1 + MOST_BENT, Math.max(1 - MOST_BENT, bent)) };
}

/** Seconds that are planned ahead. */
const AHEAD = 0.25;
/** So many bars are ready before they are needed. */
const READY = 4;
/** A bar that is ready is good enough if it is about as fast as it should be. The next ones make up for it. */
const NEAR = 0.04;

/** The songs that were played last. */
const played: RaceSong[] = [];
const MEMORY = 2;

export function chooseRaceSong(random: () => number = Math.random): RaceSong {
  const fresh = RACE_SONGS.filter((song) => !played.includes(song));
  const song = fresh[Math.floor(random() * fresh.length)];
  played.push(song);
  if (played.length > MEMORY) played.shift();
  return song;
}

const rounded = (pace: number) => Math.round(pace * 100) / 100;

/** The music of a round against the clock. */
export class RaceMusic {
  private readonly stage: Stage;
  private readonly sheet: Sheet;
  /** The bar that would come next, and when, in seconds of the speakers' clock. */
  private bar = 0;
  private when = 0;

  constructor(
    ctx: AudioContext,
    private readonly studio: Studio,
    readonly song: RaceSong,
  ) {
    this.stage = new Stage(ctx, studio);
    this.stage.setDrive(song.drive);
    this.sheet = new Sheet(song);
  }

  /** What a round needs first. It is made before the round begins. */
  static opening(song: RaceSong): BarOrder[] {
    return [0, 1, 2, song.end, 3].map((bar) => ({ song: song.id, bar, pace: 1 }));
  }

  /** @param left seconds of the round. If it is under way already, the song begins where it would be by now. */
  start(left: number): void {
    const { sheet, song } = this;
    while (this.bar < song.loop[0] && sheet.secondsTo(song.end, this.bar + 1) >= left) this.bar++;
    this.when = this.stage.ctx.currentTime + 0.03;
    this.update(left);
  }

  /**
   * Plans everything that has to sound soon.
   *
   * @param left seconds of the round
   * @param isOpen the round may go on after that
   */
  update(left: number, isOpen = false): void {
    const { stage, sheet, song } = this;
    const now = stage.ctx.currentTime;
    stage.catchUp();
    // After a moment without music, it goes on from here and doesn't catch up.
    if (this.when < now - 1) this.when = now;
    while (this.when < now + AHEAD) {
      const rest = left - (this.when - now);
      if (rest < NOTHING && !isOpen) return;
      const { bar, pace } = goOn(sheet, this.bar, rest);
      const order = this.ready({ bar, pace }, NEAR);
      const until = this.when + sheet.secondsOf(bar) / order.pace!;
      stage.play(order, this.when, until);
      this.bar = bar + 1;
      this.when = until;
      this.studio.want([...stage.missing, ...this.coming(left - (until - now)), { song: song.id, bar: song.end, pace: 1 }, { song: song.id, ...overtime(song) }]);
    }
  }

  /** A bar that is there already, if there is one. */
  private ready({ bar, pace }: Step, near: number): BarOrder {
    const order = { song: this.song.id, bar, pace: rounded(pace) };
    return this.studio.near(order, near) ?? order;
  }

  private coming(left: number): BarOrder[] {
    const orders: BarOrder[] = [];
    let next = this.bar;
    for (let i = 0; i < READY && left > 0; i++) {
      const step = goOn(this.sheet, next, left);
      orders.push(this.ready(step, NEAR / 3));
      left -= this.sheet.secondsOf(step.bar) / step.pace;
      next = step.bar + 1;
    }
    return orders;
  }

  /** Something went wrong. */
  slip(): void {
    this.stage.dull();
  }

  /** The time is up: the last hit. */
  end(): void {
    const { ctx } = this.stage;
    this.stage.cut(ctx.currentTime, 0.04);
    this.stage.play({ song: this.song.id, bar: this.song.end, pace: 1 }, ctx.currentTime + 0.01, ctx.currentTime + 2);
  }

  /** The round is over without an end. */
  stop(): void {
    this.stage.cut(this.stage.ctx.currentTime, 0.4);
  }
}
