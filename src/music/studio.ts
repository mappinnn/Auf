import type { Bar } from './band';
import { RATE, type Mono } from './sounds/basics';
import type { RoomName } from './sounds/rooms';

/** A bar of a song. */
export interface BarOrder {
  song: string;
  bar: number;
  /** How much faster than written the bar is. */
  pace: number;
}
/** A sound that a turn causes, and a bar in which that happens. */
export interface SoundOrder {
  song: string;
  sound: string;
  from: Bar;
}
/** What a room answers to a clap. */
export interface RoomOrder {
  room: RoomName;
}
export type Order = BarOrder | SoundOrder | RoomOrder;

interface Clip {
  order: Order;
  /** A bar has two for Turn Tide, the band and the tune. Everything else has one. */
  parts: AudioBuffer[];
}

/** So many of each kind stay in memory. A bar takes about three megabytes, and a sound much less than one. */
const MOST = { bar: 26, sound: 400, room: Infinity };
const kindOf = (order: Order) => ('room' in order ? 'room' : 'sound' in order ? 'sound' : 'bar');

function idOf(order: Order): string {
  if ('room' in order) return order.room;
  return 'sound' in order ? `${order.song} ${order.sound}` : `${order.song} ${order.bar} ${order.pace.toFixed(4)}`;
}

function bufferOf(sides: Mono[]): AudioBuffer {
  const buffer = new AudioBuffer({ length: sides[0].length, numberOfChannels: sides.length, sampleRate: RATE });
  sides.forEach((side, i) => buffer.copyToChannel(side, i));
  return buffer;
}

/** Has the music made a few bars before it is needed, away from the page. */
export class Studio {
  /** The ones that were used last are at the end. */
  private readonly clips = new Map<string, Clip>();
  private readonly workers: { worker: Worker; busy: string | null }[] = [];
  private wanted = new Map<string, Order>();

  constructor(count = navigator.hardwareConcurrency >= 6 ? 2 : 1) {
    for (let i = 0; i < count; i++) {
      const one = { worker: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), busy: null as string | null };
      one.worker.onmessage = ({ data: { id, parts } }: MessageEvent<{ id: string; parts: Mono[][] }>) => {
        this.keep(id, parts);
        one.busy = null;
        this.goOn();
      };
      // A sound that can't be made is left out, and the others still come.
      one.worker.onerror = () => {
        if (one.busy) this.wanted.delete(one.busy);
        one.busy = null;
        this.goOn();
      };
      this.workers.push(one);
    }
  }

  /** What has to be ready soon, the most urgent first. It replaces everything that was wanted before. */
  want(orders: Order[]): void {
    this.wanted = new Map();
    for (const order of orders) if (!this.wanted.has(idOf(order))) this.wanted.set(idOf(order), order);
    this.goOn();
  }

  get(order: Order): AudioBuffer[] | undefined {
    const id = idOf(order);
    const clip = this.clips.get(id);
    if (clip) {
      this.clips.delete(id);
      this.clips.set(id, clip);
    }
    return clip?.parts;
  }

  /** The same bar at a pace that differs by no more than a part of it. */
  near(wish: BarOrder, most: number): BarOrder | undefined {
    const far = ({ pace }: BarOrder) => Math.abs(pace / wish.pace - 1);
    return [...this.clips.values()]
      .map(({ order }) => order)
      .filter((order): order is BarOrder => 'pace' in order && order.song === wish.song && order.bar === wish.bar && far(order) <= most)
      .sort((a, b) => far(a) - far(b))[0];
  }

  close(): void {
    for (const { worker } of this.workers) worker.terminate();
    this.workers.length = 0;
    this.clips.clear();
  }

  private goOn(): void {
    for (const one of this.workers) {
      if (one.busy) continue;
      const next = [...this.wanted].find(([id]) => !this.clips.has(id) && !this.workers.some(({ busy }) => busy === id));
      if (!next) return;
      const [id, order] = next;
      one.busy = id;
      one.worker.postMessage({ id, order });
    }
  }

  private keep(id: string, parts: Mono[][]): void {
    const order = this.wanted.get(id);
    // Somebody has changed their mind.
    if (!order) return;
    this.clips.set(id, { order, parts: parts.map(bufferOf) });
    const kind = kindOf(order);
    const same = [...this.clips].filter(([, clip]) => kindOf(clip.order) === kind);
    let tooMany = same.length - MOST[kind];
    for (const [old] of same) if (tooMany > 0 && !this.wanted.has(old)) (this.clips.delete(old), tooMany--);
  }
}
