/** What all instruments are made of: random numbers, filters and waves. Nothing here is a recording. */

/** Values per second. */
export const RATE = 44100;
export const TAU = Math.PI * 2;

export type Mono = Float32Array<ArrayBuffer>;
export type Stereo = [Mono, Mono];
export type Sound = Mono | Stereo;

/** Keys are numbered like on a piano: 60 is the C in the middle. */
export const hertz = (key: number) => 440 * 2 ** ((key - 69) / 12);
export const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));
/** How many values last so many seconds. */
export const count = (seconds: number) => Math.floor(seconds * RATE);
export const silence = (seconds: number): Mono => new Float32Array(Math.max(1, Math.ceil(seconds * RATE)));

let seed = 1;
/** From here on, the same random numbers come again, so a song sounds the same every time. */
export const reseed = (value: number) => void (seed = value >>> 0);
export function random(): number {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let mixed = seed;
  mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
}
/** Leaves the random numbers of everybody else alone. */
export function withSeed<T>(value: number, make: () => T): T {
  const before = seed;
  reseed(value);
  const made = make();
  seed = before;
  return made;
}
export const noise = () => random() * 2 - 1;

/** A filter that can be moved while something runs through it. */
export class Filter {
  private a = 0;
  private b = 0;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private damping = 1;

  constructor(frequency: number, private q = 0.707) {
    this.set(frequency);
  }

  set(frequency: number, q = this.q): void {
    this.q = q;
    const g = Math.tan(Math.PI * Math.min(0.49, Math.max(5, frequency) / RATE));
    this.damping = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.damping));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  /** Lets low tones through. */
  low(x: number): number {
    const rest = x - this.b;
    const band = this.a1 * this.a + this.a2 * rest;
    const low = this.b + this.a2 * this.a + this.a3 * rest;
    this.a = 2 * band - this.a;
    this.b = 2 * low - this.b;
    return low;
  }

  high(x: number): number {
    const before = this.a;
    const low = this.low(x);
    return x - ((this.a + before) / 2) * this.damping - low;
  }

  /** Lets only the surroundings of its frequency through. */
  band(x: number): number {
    const before = this.a;
    this.low(x);
    return ((this.a + before) / 2) * this.damping;
  }

  /** Lifts or lowers the surroundings of its frequency. */
  peak(x: number, gain: number): number {
    return x + (gain - 1) * this.band(x);
  }
}

export function filter(data: Mono, kind: 'low' | 'high' | 'peak', frequency: number, q = 0.707, gain = 1): Mono {
  const one = new Filter(frequency, q);
  for (let i = 0; i < data.length; i++) data[i] = kind === 'peak' ? one.peak(data[i], gain) : one[kind](data[i]);
  return data;
}

/** An amplifier that is turned up too far. */
export function shape(data: Mono, drive: number): Mono {
  const most = Math.tanh(drive);
  for (let i = 0; i < data.length; i++) data[i] = Math.tanh(data[i] * drive) / most;
  return data;
}

const sides = (sound: Sound): Mono[] => (Array.isArray(sound) ? sound : [sound]);
/** The same sound for both speakers, if it has only one side. */
export const bothSides = (sound: Sound): Stereo => (Array.isArray(sound) ? sound : [sound, sound]);

/** Makes the loudest moment of a sound this loud. */
export function norm<T extends Sound>(sound: T, peak = 1): T {
  let most = 1e-9;
  for (const side of sides(sound)) for (let i = 0; i < side.length; i++) most = Math.max(most, Math.abs(side[i]));
  for (const side of sides(sound)) for (let i = 0; i < side.length; i++) side[i] *= peak / most;
  return sound;
}

/** Adds a sound to another one, from some value on. */
export function add(to: Mono, from: Mono, at = 0, gain = 1): Mono {
  const end = Math.min(from.length, to.length - at);
  for (let i = Math.max(0, -at); i < end; i++) to[at + i] += from[i] * gain;
  return to;
}

/** Ends without a click. */
export function fade(data: Mono, seconds = 0.006): Mono {
  const long = Math.min(data.length, count(seconds));
  for (let i = 0; i < long; i++) data[data.length - 1 - i] *= i / long;
  return data;
}

/** Two sounds on top of each other. */
export function layer(one: Sound, other: Sound, gain = 0.5, peak = 0.85): Stereo {
  const [a, b] = [bothSides(one), bothSides(other)];
  const side = (i: 0 | 1) => add(add(new Float32Array(Math.max(a[0].length, b[0].length)), a[i]), b[i], 0, gain);
  return norm([side(0), side(1)], peak);
}

/** Several keys at once. */
export function chordOf(make: (key: number) => Sound, keys: number[], peak = 0.8): Stereo {
  const all = keys.map((key) => bothSides(make(key)));
  const long = Math.max(...all.map(([left]) => left.length));
  const side = (i: 0 | 1) => all.reduce((sum, sound) => add(sum, sound[i]), new Float32Array(long));
  return norm([side(0), side(1)], peak);
}

/** Rounds the corner of a wave, which would sound like glass otherwise. */
function corner(at: number, step: number): number {
  if (at < step) {
    const x = at / step;
    return x + x - x * x - 1;
  }
  if (at > 1 - step) {
    const x = (at - 1) / step;
    return x * x + x + x + 1;
  }
  return 0;
}

/** A tone with all its overtones, for a filter to take some away. */
export class Wave {
  constructor(private at = random()) {}

  private go(frequency: number): number {
    const step = frequency / RATE;
    this.at += step;
    if (this.at >= 1) this.at -= 1;
    return step;
  }

  saw(frequency: number): number {
    const step = this.go(frequency);
    return 2 * this.at - 1 - corner(this.at, step);
  }

  pulse(frequency: number, width = 0.5): number {
    const step = this.go(frequency);
    return (this.at < width ? 1 : -1) + corner(this.at, step) - corner((this.at + 1 - width) % 1, step) - (2 * width - 1);
  }
}

/** A note as a player reads it who plays many of them in one go. */
export interface LineNote {
  /** Seconds since the first one. */
  at: number;
  long: number;
  key: number;
  /** From 0 to 1. */
  volume: number;
  /** Slides from the note before. */
  isTied: boolean;
}

/** Where a piece lies in a longer sound, from 0 to 1. */
export type Share = [from: number, to: number];
export const WHOLE: Share = [0, 1];

/** Knocks on something: a short push of noise. */
export function knock(data: Mono, frequency: number, q: number, gain: number, seconds: number): Mono {
  const one = new Filter(frequency, q);
  const long = count(seconds);
  for (let i = 0; i < Math.min(data.length, long); i++) data[i] += one.band(noise()) * gain * Math.exp((-6 * i) / long);
  return data;
}

/** Rises, stays and falls again. */
export function envelope(t: number, attack: number, long: number, tail: number): number {
  if (t < attack) return t / attack;
  return t < long ? 1 : Math.max(0, 1 - (t - long) / tail);
}

/** Somebody lets go of the key. */
export function release(data: Mono, long: number, tail: number): Mono {
  const from = count(long);
  for (let i = from; i < data.length; i++) data[i] *= Math.exp((-6.9 * (i - from)) / (tail * RATE));
  return data;
}

/** Makes both sides of a sound for itself, so that it is wide. */
export function wide(seconds: number, play: (data: Mono, side: 0 | 1) => void): Stereo {
  const sound: Stereo = [silence(seconds), silence(seconds)];
  play(sound[0], 0);
  play(sound[1], 1);
  return sound;
}

/** Follows written notes: which one it is, since when, and how high it is right now. */
export function* walk(notes: LineNote[], length: number, { slide = 0.04, from = -1, shake = 0.3, rate = 5.8, wait = 0.16 } = {}): Generator<{ i: number; note: LineNote; since: number; key: number; isOn: boolean; isNew: boolean }> {
  let k = -1;
  let start = 0;
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    let isNew = false;
    while (k + 1 < notes.length && t >= notes[k + 1].at) {
      k++;
      isNew = !notes[k].isTied || !k;
      if (isNew) start = notes[k].at;
    }
    if (k < 0) continue;
    const note = notes[k];
    const since = t - note.at;
    const origin = note.isTied && k ? notes[k - 1].key : note.key + from;
    const wave = since > wait ? shake * Math.min(1, (since - wait) * 5) * Math.sin(TAU * rate * (since - wait)) : 0;
    yield { i, note, since: t - start, key: note.key + (origin - note.key) * Math.exp((-4.5 * since) / slide) + wave, isOn: since < note.long, isNew };
  }
}

/** Whatever is held steps back right after the hit, so that the next one has something to stand out from. */
export function struck(sound: Sound, { to = 0.45, fall = 0.09 } = {}): Stereo {
  return bothSides(sound).map((side) => side.map((value, i) => value * (to + (1 - to) * Math.exp(-Math.max(0, i / RATE - 0.05) / fall)))) as unknown as Stereo;
}

/** The same sound, but it comes out of nowhere and stops when it is loudest. */
export function turned(sound: Sound, seconds: number): Stereo {
  const long = count(seconds);
  return norm(bothSides(sound).map((side) => {
    const data = new Float32Array(long);
    for (let i = 0; i < Math.min(long, side.length); i++) data[long - 1 - i] = side[i] * Math.min(1, i / 300);
    return data;
  }) as Stereo, 0.85);
}
