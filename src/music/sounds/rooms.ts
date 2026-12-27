import { count, fade, Filter, filter, noise, random, RATE, reseed, silence, TAU, withSeed, type Mono, type Stereo } from './basics';

/** Turns sound into its tones and back, for one length. */
class Fourier {
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly places: Uint32Array;

  constructor(readonly size: number) {
    this.cos = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos((TAU * i) / size));
    this.sin = Float64Array.from({ length: size / 2 }, (_, i) => -Math.sin((TAU * i) / size));
    this.places = new Uint32Array(size);
    for (let i = 1; i < size; i++) this.places[i] = (this.places[i >> 1] >> 1) | (i & 1 ? size >> 1 : 0);
  }

  run(re: Float64Array, im: Float64Array): void {
    const { size, cos, sin, places } = this;
    for (let i = 0; i < size; i++) {
      const j = places[i];
      if (i >= j) continue;
      const [a, b] = [re[i], im[i]];
      re[i] = re[j];
      im[i] = im[j];
      re[j] = a;
      im[j] = b;
    }
    for (let half = 1; half < size; half *= 2) {
      const stride = size / 2 / half;
      for (let from = 0; from < size; from += half * 2) {
        for (let k = 0, at = 0; k < half; k++, at += stride) {
          const p = from + k;
          const q = p + half;
          const a = re[q] * cos[at] - im[q] * sin[at];
          const b = re[q] * sin[at] + im[q] * cos[at];
          re[q] = re[p] - a;
          im[q] = im[p] - b;
          re[p] += a;
          im[p] += b;
        }
      }
    }
  }
}

const fouriers = new Map<number, Fourier>();
function fourierOf(size: number): Fourier {
  const known = fouriers.get(size) ?? new Fourier(size);
  fouriers.set(size, known);
  return known;
}

/** A place that answers everything that is played in it. */
class Room {
  /** Its answer to a clap, by its tones. */
  private readonly tones = new Map<number, [Float64Array, Float64Array]>();

  constructor(private readonly answer: Stereo) {}

  get length(): number {
    return this.answer[0].length;
  }

  private tonesOf(size: number): [Float64Array, Float64Array] {
    const known = this.tones.get(size);
    if (known) return known;
    const made: [Float64Array, Float64Array] = [new Float64Array(size), new Float64Array(size)];
    this.answer.forEach((side, i) => made[i].set(side));
    fourierOf(size).run(...made);
    this.tones.set(size, made);
    return made;
  }

  /** Adds the answer to a sound. Both sides go through the calculation at once, one as its real and one as its imaginary part. */
  play([left, right]: Stereo, to: Stereo): void {
    const size = 2 ** Math.ceil(Math.log2(left.length + this.length));
    const fourier = fourierOf(size);
    const [hr, hi] = this.tonesOf(size);
    const [re, im] = [new Float64Array(size), new Float64Array(size)];
    re.set(left);
    im.set(right);
    fourier.run(re, im);
    const [yr, yi] = [new Float64Array(size), new Float64Array(size)];
    for (let k = 0; k < size; k++) {
      const m = (size - k) & (size - 1);
      const [lr, li] = [(re[k] + re[m]) / 2, (im[k] - im[m]) / 2];
      const [rr, ri] = [(im[k] + im[m]) / 2, (re[m] - re[k]) / 2];
      const [ar, ai] = [(hr[k] + hr[m]) / 2, (hi[k] - hi[m]) / 2];
      const [br, bi] = [(hi[k] + hi[m]) / 2, (hr[m] - hr[k]) / 2];
      const [pr, pi] = [lr * ar - li * ai, lr * ai + li * ar];
      const [qr, qi] = [rr * br - ri * bi, rr * bi + ri * br];
      // The way back is the same calculation with both parts swapped.
      yi[k] = pr - qi;
      yr[k] = pi + qr;
    }
    fourier.run(yr, yi);
    const end = Math.min(to[0].length, size);
    for (let i = 0; i < end; i++) {
      to[0][i] += yi[i] / size;
      to[1][i] += yr[i] / size;
    }
  }
}

/** Every answer has the same energy, so all rooms are equally loud. */
function even(data: Mono, tail: number): Mono {
  const energy = Math.sqrt(data.reduce((sum, x) => sum + x * x, 0));
  return fade(data.map((x) => x / energy), tail);
}

interface Walls {
  seconds: number;
  /** Seconds until the first wall answers. */
  before: number;
  /** It gets darker while it fades, from one frequency to the other. */
  bright: number;
  dark: number;
  low: number;
  /** Single echoes at the start. */
  early: number;
}

function hall({ seconds, before, bright, dark, low, early }: Walls): Stereo {
  const side = (seed: number) => {
    reseed(seed);
    const data = silence(seconds * 1.15 + before);
    const [one, two, floor] = [new Filter(bright), new Filter(bright), new Filter(low)];
    const start = count(before);
    for (let i = start; i < data.length; i++) {
      const t = (i - start) / RATE;
      if (i % 64 === 0) {
        const top = dark + (bright - dark) * Math.exp((-3.2 * t) / seconds);
        one.set(top);
        two.set(top);
      }
      data[i] = floor.high(two.low(one.low(noise()))) * Math.min(1, t / 0.012) * 10 ** ((-3 * t) / seconds);
    }
    for (let k = 0; k < early; k++) {
      const at = count(before * 0.4 + 0.004 + random() * 0.05);
      if (at < data.length) data[at] += (random() < 0.5 ? -1 : 1) * (0.9 - k * 0.08) * 0.8;
    }
    return even(data, 0.02);
  };
  return [side(679), side(710)];
}

/** The metal spring in an old guitar amplifier: every echo is a short downward chirp. */
function spring(): Stereo {
  const seconds = 1.9;
  const side = (i: 0 | 1) => {
    const data = silence(seconds);
    for (const [gap, first] of [[0.033 + i * 0.002, 1], [0.041 - i * 0.0015, 0.8]]) {
      for (let k = 1; k * gap < seconds; k++) {
        const at = count(k * gap);
        const gain = first * 0.86 ** k * (k % 2 ? 1 : -1);
        const long = count(0.012 + k * 0.0045);
        let phase = 0;
        for (let j = 0; j < long && at + j < data.length; j++) {
          const u = j / long;
          phase += (4200 * (1 - u) ** 1.7 + 160) / RATE;
          data[at + j] += Math.sin(TAU * phase) * Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.7 * gain * (0.4 + 0.6 * u);
        }
      }
    }
    filter(data, 'high', 220);
    filter(data, 'low', 4300);
    return even(data, 0.05);
  };
  return [side(0), side(1)];
}

const ROOMS = {
  room: () => hall({ seconds: 0.55, before: 0.004, bright: 8000, dark: 2600, low: 200, early: 14 }),
  club: () => hall({ seconds: 0.95, before: 0.01, bright: 7000, dark: 2000, low: 180, early: 12 }),
  plate: () => hall({ seconds: 1.5, before: 0.008, bright: 9500, dark: 4200, low: 300, early: 2 }),
  hall: () => hall({ seconds: 2.2, before: 0.026, bright: 6500, dark: 1500, low: 160, early: 10 }),
  church: () => hall({ seconds: 3.6, before: 0.034, bright: 6000, dark: 1300, low: 150, early: 7 }),
  canyon: () => hall({ seconds: 2.8, before: 0.09, bright: 4500, dark: 1200, low: 220, early: 5 }),
  spring,
} satisfies Record<string, () => Stereo>;
export type RoomName = keyof typeof ROOMS;

const built = new Map<RoomName, Room>();
export function roomOf(name: RoomName): Room {
  const known = built.get(name) ?? withSeed(1, () => new Room(ROOMS[name]()));
  built.set(name, known);
  return known;
}

/** A small room with bright walls for short sounds. It rings for so many seconds. */
export const brightRoom = (seconds: number) => withSeed(1, () => new Room(hall({ seconds, before: 0.004, bright: 9000, dark: 3000, low: 300, early: 6 })));
