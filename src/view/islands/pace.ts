/** Seconds of the latest frames that count, when they have to tell whether the screen gets its pictures in time. */
const LOOKS_AT = 0.7;
/** So many frames at least, before anything is decided. */
const ENOUGH = 14;
/** A frame came late if it took so many times as long as usual. */
const LATE = 1.4;
/** Part of the frames that came late: far too many, a few, and hardly any. */
const [TOO_MANY, SOME, FEW] = [0.12, 0.04, 0.02];
/** A few late ones can happen by accident, but not so many looks in a row. */
const AGAIN = 3;
/** The next step, down and up again. */
const [LESS, MORE] = [0.85, 1.12];
/** Seconds without trouble before the picture gets finer again, and at most if that went wrong before. */
const [PATIENCE, MOST_PATIENCE] = [8, 240];
/** If the finer picture is too much, that shows within so many seconds, and at first every few frames are looked at. */
const TRIAL = 4;
const FIRST_LOOK = 1;
/** A break this long isn't a slow frame. Somebody was in another tab, for example. */
const BREAK = 0.25;
/** So many steps down without any effect, and the screen itself has become slower. */
const IN_VAIN = 2;
/** Up to this difference, frames take equally long. */
const SAME = 0.08;
/** So much of the frames shows how fast the screen is. The others may have waited for the graphics card. */
const FASTEST = 0.15;
/** Screens with fewer pictures per second than this need every one of them. */
const SPARE_RATE = 100;

/**
 * Keeps the pictures coming as steadily as the screen shows them. While they come late, the scene is drawn with fewer
 * pixels, and with more of them again as soon as there is room. A fast screen gets every second picture if nothing else
 * helps, because steps of the same length look smoother than short and long ones in turn.
 */
export class Pace {
  /** Part of the width and the height that is drawn, from 0 to 1. */
  scale = 1;
  /** Only every second picture is drawn. */
  isHalved = false;
  /** Seconds between two pictures of the screen. */
  private usual = Infinity;
  private readonly frames: number[] = [];
  private sum = 0;
  private late = 0;
  /** Looks in a row with a few late frames. */
  private worn = 0;
  private calmFor = 0;
  private patience = PATIENCE;
  private sinceMore = Infinity;
  /** What was fine before the last step up. */
  private safe = { scale: 1, isHalved: false };
  /** What the frames took before the latest steps down that didn't change it, and how many there were. */
  private before = 0;
  private steps = 0;

  /** @param least the smallest scale that still looks good */
  constructor(private readonly least = 0.5) {}

  /** The screen was asked for pictures without drawing any, so this is what it can do. */
  learn(seconds: number[]): void {
    if (seconds.length < 4) return;
    this.usual = [...seconds].sort((a, b) => a - b)[Math.floor(seconds.length * FASTEST)];
  }

  /**
   * One more frame.
   *
   * @param seconds since the one before it, by the clock of the screen
   */
  frame(seconds: number): void {
    if (seconds > BREAK || seconds <= 0) return this.forget();
    const { frames } = this;
    frames.push(seconds);
    this.sum += seconds;
    this.sinceMore += seconds;
    this.calmFor += seconds;
    if (frames.length < ENOUGH || (this.sum < LOOKS_AT && this.sinceMore > FIRST_LOOK)) return;
    const sorted = [...frames].sort((a, b) => a - b);
    const [fast, middle] = [FASTEST, 0.5].map((part) => sorted[Math.floor(frames.length * part)]);
    // The screen is faster than it seemed. If only a part of the frames shows that, it has to be a clear difference.
    this.usual = Math.min(this.usual, fast * LATE < this.usual ? fast : middle);
    this.late = frames.filter((one) => one > this.usual * LATE).length / frames.length;
    this.worn = this.late > SOME ? this.worn + 1 : 0;
    this.forget();
    if (this.late > TOO_MANY || this.worn >= AGAIN) this.less(fast, middle);
    else {
      this.steps = 0;
      if (this.late > FEW) this.calmFor = Math.min(this.calmFor, this.patience / 2);
      else if ((this.scale < 1 || this.isHalved) && this.calmFor >= this.patience) this.more();
    }
  }

  private forget(): void {
    this.frames.length = 0;
    this.sum = 0;
  }

  private less(fast: number, middle: number): void {
    this.calmFor = this.worn = 0;
    if (this.sinceMore < TRIAL) {
      // It was fine before the last step up, so back to that, and the next one has to wait longer.
      this.patience = Math.min(MOST_PATIENCE, this.patience * 2);
      this.sinceMore = Infinity;
      const { scale, isHalved } = this.safe;
      if (this.scale !== scale || this.isHalved !== isHalved) return this.goTo(scale, isHalved);
    }
    const isAll = fast > this.usual * LATE;
    // Not even every second picture comes in time. A screen that got slower needs all of them, and any other loses nothing.
    if (this.isHalved && isAll) {
      this.usual = middle;
      this.steps = 0;
      return this.goTo(this.scale, false);
    }
    // While the screen changes, some frames still take as long as before, so that look doesn't count.
    if (!this.steps || Math.abs(middle / this.before - 1) > SAME) {
      this.before = middle;
      this.steps = 0;
    }
    // All frames are late by the same, and fewer pixels don't change that: it is the screen, which may save power.
    if (this.steps >= IN_VAIN && isAll) {
      this.usual = middle;
      this.scale = 1;
      this.steps = 0;
      return;
    }
    this.steps++;
    if (this.scale > this.least) this.goTo(Math.max(this.least, this.scale * (this.late > 0.4 ? LESS * LESS : LESS)));
    else if (!this.isHalved && 1 / this.usual > SPARE_RATE) this.goTo(this.scale, true);
  }

  private goTo(scale: number, isHalved = this.isHalved): void {
    if (isHalved !== this.isHalved) this.usual *= isHalved ? 2 : 0.5;
    this.scale = scale;
    this.isHalved = isHalved;
  }

  private more(): void {
    this.safe = { scale: this.scale, isHalved: this.isHalved };
    if (this.scale < 1) this.goTo(Math.min(1, this.scale * MORE));
    else this.goTo(1, false);
    this.calmFor = 0;
    this.sinceMore = 0;
  }
}
