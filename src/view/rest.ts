/** What a game is doing: a round is running, it waits for somebody, or it was stopped on purpose. */
export type Doing = 'plays' | 'waits' | 'paused';

/** After the last turn, everything moves on as before for a while. Then half of the pictures do, and at last none. */
const [LIVELY, AWAKE] = [5000, 30_000];
/** A pause needs a moment until everything has faded. */
const FADES = 1000;

/**
 * Saves power while nobody plays: a sea or a tunnel that is drawn 60 times per second warms the phone, also if
 * somebody only reads their result. The last picture stays on the screen by itself.
 */
export class Rest {
  private doing: Doing = 'waits';
  private isSkipped = false;

  constructor(private stirredAt = performance.now()) {}

  /** Something has changed, such as a turn or the size of the window. */
  stir(now = performance.now()): void {
    this.stirredAt = now;
  }

  /** Whether to draw this picture. Asks once for every picture that the screen could show. */
  wants(doing: Doing, now = performance.now()): boolean {
    if (doing === 'plays' || doing !== this.doing) this.stirredAt = now;
    this.doing = doing;
    const still = now - this.stirredAt;
    if (still < (doing === 'paused' ? FADES : LIVELY)) return true;
    if (doing === 'paused' || still >= AWAKE) return false;
    return (this.isSkipped = !this.isSkipped);
  }

  /** Every picture is drawn, so the time between two of them shows how well that works. */
  isLively(now = performance.now()): boolean {
    return now - this.stirredAt < LIVELY;
  }
}
