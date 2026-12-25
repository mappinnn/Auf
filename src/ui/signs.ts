import type { Face } from '../cube/geometry';
import type { Turn } from '../cube/model';
import { Repeats } from '../train/signs';

/** Turns that follow the last one this fast still belong to it. */
const TAIL = 400;
/** If only the top isn't lined up yet, many people look first and then do that as well. */
const TAIL_TO_LINE_UP = 1000;
/** What the user asked for happens as soon as the hands are still, so that no turn is left for what comes next. */
const CALM = 300;

/** Listens to the cube while nothing is to be solved. Turns tell what to do next. */
export class SignListener {
  private readonly signs = new Repeats();
  private timer = 0;
  private lastAt = 0;
  /** No pause yet since the start. */
  private isTail = false;
  /** The only layer that was turned since the start. */
  private only: Face | 'none' | 'several' = 'none';
  /** Quarter turns that line up the top, and those since the start. */
  private lineUp = 0;
  private turned = 0;
  /** The layer of a sign that was obeyed at once, and when it was last turned. */
  private echo: { face: Face; at: number } | null = null;

  /**
   * @param seen what the user calls a layer
   * @param obey gets the layer and how many quarter turns it went round
   * @param isClear whether this needs no pause, because turns that are left over can be ignored
   */
  constructor(
    private readonly seen: (turn: Turn) => Face,
    private readonly obey: (face: Face, count: number) => void,
    private readonly isClear: (face: Face, count: number) => boolean = () => false,
  ) {}

  /**
   * From now on. Several layers that are turned right away belong to what was before. A single one is a sign.
   *
   * @param lineUp quarter turns of the top that would still solve the cube
   */
  start(lineUp = 0): void {
    this.stop();
    this.signs.reset();
    this.isTail = true;
    this.only = 'none';
    this.lineUp = lineUp;
    this.turned = 0;
    this.lastAt = performance.now();
    this.echo = null;
  }

  stop(): void {
    clearTimeout(this.timer);
  }

  /** This turn completed a sign during a case. The hand may still go on. */
  follow({ face }: Turn): void {
    this.echo = { face, at: performance.now() };
  }

  /** The layer goes on after a sign that was obeyed at once. Such turns mean nothing for what came next. */
  isEcho({ face }: Turn): boolean {
    const now = performance.now();
    this.echo = this.echo?.face === face && now - this.echo.at < CALM ? { face, at: now } : null;
    return this.echo !== null;
  }

  /** Returns whether the turn completed a sign that was obeyed at once. */
  turn(turn: Turn): boolean {
    const now = performance.now();
    const pause = now - this.lastAt;
    this.stop();
    this.lastAt = now;
    this.isTail &&= pause < TAIL;
    if (this.only === 'none') {
      this.only = turn.face;
      if (pause >= TAIL_TO_LINE_UP) this.lineUp = 0;
    } else if (this.only !== turn.face) this.only = 'several';
    this.turned = (this.turned + turn.amount) % 4;
    if (this.isTail && this.only === 'several') {
      this.signs.reset();
      return false;
    }

    // How the cube is held may become clear only after the first turn, so the last one decides.
    const face = this.seen(turn);
    const { count } = this.signs.add(turn, face, now);
    if (this.lineUp && face === 'U' && this.only === turn.face && this.turned === this.lineUp) return false;
    if (this.isClear(face, count)) {
      this.obey(face, count);
      this.echo = { face: turn.face, at: now };
      return true;
    }
    // The sensor is late, so it knows better by then.
    this.timer = window.setTimeout(() => this.obey(this.seen(turn), count), CALM);
    return false;
  }
}

/** After a game, the hands go on turning for a while. That means nothing until they were still for a moment. */
export class Breather {
  private timer = 0;
  private until = 0;

  constructor(private readonly onCalm: () => void) {}

  /** Waits at least so many milliseconds from now on. */
  wait(milliseconds: number): void {
    const now = performance.now();
    this.until = Math.max(this.until, now + milliseconds);
    this.stop();
    this.timer = window.setTimeout(this.onCalm, this.until - now);
  }

  stop(): void {
    clearTimeout(this.timer);
  }
}

/** The time is up in the middle of a turn, and the next ones are on their way. So long, they mean nothing. */
export const BREATH = 1200;
/** After that, the hands have to be still for a moment. */
export const STILL = 500;
