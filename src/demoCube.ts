import type { CubeEvent, CubeSource } from './bluetooth/source';
import { holdMap, type Face, type Hold } from './cube/geometry';
import { SOLVED, type Turn } from './cube/model';

/** Same keys as csTimer's virtual cube, for the faces as the user sees them. */
const KEYS: Record<string, [Face, 1 | 3]> = {
  j: ['U', 1], f: ['U', 3],
  i: ['R', 1], k: ['R', 3],
  h: ['F', 1], g: ['F', 3],
  s: ['D', 1], l: ['D', 3],
  d: ['L', 1], e: ['L', 3],
  w: ['B', 1], o: ['B', 3],
};

/** Stands in for a real cube and is turned with the keyboard, or on a phone with a finger. */
export class DemoCube implements CubeSource {
  readonly name = 'Demo cube';
  readonly isDemo = true;
  readonly facelets = SOLVED;
  /** How the cube is shown on the screen. */
  hold: Hold = { up: 'U', front: 'F' };
  private playing = 0;

  constructor(private readonly onEvent: (event: CubeEvent) => void) {
    document.addEventListener('keydown', this.onKey);
  }

  /** Performs turns one after another, as quarter turns like a real cube. Replaces those that are still to come. */
  play(turns: Turn[], interval = 90): void {
    const quarters = turns.flatMap(({ face, amount }): Turn[] =>
      amount === 2 ? [{ face, amount: 1 }, { face, amount: 1 }] : [{ face, amount }],
    );
    clearInterval(this.playing);
    if (!quarters.length) return;
    this.playing = window.setInterval(() => {
      const turn = quarters.shift();
      if (turn) this.turn(turn);
      else clearInterval(this.playing);
    }, interval);
  }

  async markSolved(): Promise<void> {
    this.onEvent({ type: 'state', facelets: SOLVED });
  }

  /** Nothing turns it any more. */
  stop(): void {
    clearInterval(this.playing);
    document.removeEventListener('keydown', this.onKey);
  }

  async disconnect(): Promise<void> {
    this.stop();
    this.onEvent({ type: 'disconnect' });
  }

  private readonly onKey = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    if (document.querySelector('dialog[open]') || (event.target as HTMLElement).closest('input, select, textarea')) return;
    const key = KEYS[event.key.toLowerCase()];
    if (key) this.turn({ face: holdMap(this.hold).toCube[key[0]], amount: key[1] });
  };

  turn(turn: Turn): void {
    const time = performance.now();
    this.onEvent({ type: 'turn', turn, cubeTime: time, hostTime: time });
  }
}
