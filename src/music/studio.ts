import { RATE, type Stereo } from './sounds/basics';

/** Something to play: a bar of a song or the sound of one turn. */
export interface Order {
  song: string;
  bar?: number;
  /** How much faster than written the bar is. */
  pace?: number;
  /** With drums at half time. */
  isHalf?: boolean;
  /** The tone of a turn. */
  key?: number;
}

export interface Clip {
  order: Order;
  /** The whole band, or the band and the tune apart from each other. */
  parts: AudioBuffer[];
}

/** So many bars stay in memory. Each one takes about three megabytes. */
const MOST = 26;
const idOf = ({ song, bar, pace, isHalf, key }: Order) => (key === undefined ? `${song} ${bar} ${pace!.toFixed(4)}${isHalf ? ' half' : ''}` : `${song} turn ${key}`);

function bufferOf(part: Stereo): AudioBuffer {
  const buffer = new AudioBuffer({ length: part[0].length, numberOfChannels: 2, sampleRate: RATE });
  part.forEach((side, i) => buffer.copyToChannel(side, i));
  return buffer;
}

/** Has the music made a few bars before it is needed, away from the page. */
export class Studio {
  /** The ones that were used last are at the end. */
  private readonly clips = new Map<string, Clip>();
  private readonly workers: { worker: Worker; busy: string | null }[] = [];
  private wanted: Order[] = [];

  constructor(count = navigator.hardwareConcurrency >= 6 ? 2 : 1) {
    for (let i = 0; i < count; i++) {
      const one = { worker: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), busy: null as string | null };
      one.worker.onmessage = ({ data: { id, parts } }: MessageEvent<{ id: string; parts: Stereo[] }>) => {
        this.keep(id, parts);
        one.busy = null;
        this.goOn();
      };
      this.workers.push(one);
    }
  }

  /** What has to be ready soon, the most urgent first. It replaces everything that was wanted before. */
  want(orders: Order[]): void {
    this.wanted = orders;
    this.goOn();
  }

  get(order: Order): Clip | undefined {
    const id = idOf(order);
    const clip = this.clips.get(id);
    if (clip) {
      this.clips.delete(id);
      this.clips.set(id, clip);
    }
    return clip;
  }

  /** The same bar at a pace that differs by no more than a part of it. */
  near({ song, bar, pace, isHalf }: Order, most: number): Clip | undefined {
    const far = ({ order }: Clip) => Math.abs(order.pace! / pace! - 1);
    const [best] = [...this.clips.values()].filter((clip) => clip.order.song === song && clip.order.bar === bar && !clip.order.isHalf === !isHalf && clip.order.key === undefined && far(clip) <= most).sort((a, b) => far(a) - far(b));
    return best && this.get(best.order);
  }

  close(): void {
    for (const { worker } of this.workers) worker.terminate();
    this.workers.length = 0;
    this.clips.clear();
  }

  private goOn(): void {
    for (const one of this.workers) {
      if (one.busy) continue;
      const order = this.wanted.find((wish) => !this.clips.has(idOf(wish)) && !this.workers.some(({ busy }) => busy === idOf(wish)));
      if (!order) return;
      one.busy = idOf(order);
      one.worker.postMessage({ id: one.busy, order });
    }
  }

  private keep(id: string, parts: Stereo[]): void {
    const order = this.wanted.find((wish) => idOf(wish) === id);
    // Somebody has changed their mind.
    if (!order) return;
    this.clips.set(id, { order, parts: parts.map(bufferOf) });
    const needed = new Set(this.wanted.map(idOf));
    let tooMany = [...this.clips.values()].filter((clip) => clip.order.key === undefined).length - MOST;
    for (const [old, clip] of this.clips) {
      // The tones of a turn belong to one song. Bars may come again.
      if (!needed.has(old) && (clip.order.key !== undefined || tooMany-- > 0)) this.clips.delete(old);
    }
  }
}
