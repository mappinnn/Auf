import { add, count, fade, Filter, filter, hertz, noise, norm, random, RATE, shape, silence, TAU, Wave, type LineNote, type Mono, type Stereo } from './basics';

/** A note with a syllable. */
interface Syllable extends LineNote {
  word: string;
}
/** The first five places where a mouth lets sound through, for three vowels. */
const MOUTH: Record<string, number[]> = { a: [880, 1420, 2850, 4000, 5050], e: [560, 2250, 3000, 4100, 5100], o: [540, 960, 2850, 3950, 5000] };
const WIDTHS = [90, 110, 160, 260, 340];

interface Start {
  /** Seconds before the vowel in which the mouth is closed. */
  shut: number;
  /** What is still heard of the voice in this time. */
  hum: number;
  /** Where the vowel comes from. */
  from?: number[];
  /** How long it takes to get there. */
  way?: number;
  /** A burst or a hiss: how high, how strong, how long. It ends with the vowel's beginning. */
  air?: [frequency: number, gain: number, seconds: number];
}
/** Whatever comes before the vowel. */
const STARTS: Record<string, Start> = {
  '': { shut: 0, hum: 1 },
  y: { shut: 0.012, hum: 0.8, from: [320, 2650, 3300, 4200, 5100], way: 0.06 },
  h: { shut: 0.055, hum: 0, air: [1700, 0.35, 0.05] },
};
const partsOf = (word: string): [Start, string] => [STARTS[word.slice(0, -1)], word.at(-1)!];

/** One place where sound gets through, after Dennis Klatt. */
class Formant {
  private a = 1;
  private b = 0;
  private c = 0;
  private y1 = 0;
  private y2 = 0;
  set(frequency: number, width: number): void {
    const r = Math.exp((-Math.PI * width) / RATE);
    this.c = -r * r;
    this.b = 2 * r * Math.cos((TAU * frequency) / RATE);
    this.a = 1 - this.b - this.c;
  }
  run(x: number): number {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** How loud a vowel comes out of the mouth on a certain tone. */
function loudnessOf(mouth: number[], f: number): number {
  let sum = 0;
  for (let k = 1; k * f < 7000; k++) {
    let gain = 1 / k;
    mouth.forEach((place, i) => {
      const w = k * f;
      gain *= (place * place) / Math.hypot(place * place - w * w, WIDTHS[i] * w);
    });
    // The ear likes the middle.
    sum += (gain * Math.min(1, (k * f) / 900)) ** 2;
  }
  return Math.sqrt(sum);
}

interface Singer {
  shake?: number;
  /** Breath in the voice. */
  air?: number;
  /** A smaller head sounds younger. */
  size?: number;
  up?: number;
  /** Seconds from one tone to the next. A shout slides. */
  glide?: number;
  /** Nothing below this many hertz. Men need less. */
  bottom?: number;
}
/** Sings syllables such as "ha" and "yo", one after the other in one breath. */
function sing(notes: Syllable[], seconds: number, { shake = 0.24, air = 0.05, size = 1.04, up = 0, glide = 0.012, bottom = 190 }: Singer = {}): Mono {
  const data = silence(seconds);
  const wave = new Wave(0);
  const mouth = WIDTHS.map(() => new Formant());
  const [hiss, tilt, floor, shineOf, body, breath] = [new Filter(4000, 1.6), new Filter(6800, 0.6), new Filter(bottom), new Filter(3400, 0.8), new Filter(1300, 0.8), new Filter(6500, 0.7)];
  const list = notes.map((note, i) => {
    const [start, vowel] = partsOf(note.word);
    const f = hertz(note.key + up);
    // Nobody can sing a tone below the first of these places.
    const place = MOUTH[vowel].map((one, k) => (k ? one * size : Math.max(one * size, f * 1.04)));
    const before = notes[i - 1];
    return { ...note, start, place, loud: 0.5 / loudnessOf(place, f) ** 0.85, shutAt: Math.max(note.at - start.shut, before ? before.at + 0.04 : 0) };
  });
  const now = list[0].place.slice();
  let [k, level, loud] = [-1, 0, list[0].loud];
  let key = notes[0].key - 0.7;
  let drift = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    while (k + 1 < list.length && t >= list[k + 1].at) k++;
    const [note, next] = [list[k], list[k + 1]];
    const isShut = !!next && t >= next.shutAt;
    const since = note ? t - note.at : 0;
    const own = isShut ? next : (note ?? next);
    if (i % 16 === 0) {
      const wanted = isShut && next.start.from ? next.start.from : own.place;
      const speed = 1 - Math.exp(-16 / RATE / (isShut ? 0.009 : (own.start.way ?? 0.022) * 0.6));
      mouth.forEach((one, band) => one.set((now[band] += (wanted[band] - now[band]) * speed), WIDTHS[band]));
    }
    const wish = own.key + (note && !isShut && since > 0.2 ? shake * Math.min(1, (since - 0.2) * 5) * Math.sin(TAU * 5.7 * (since - 0.2)) : 0);
    key += (wish - key) * (1 / (glide * RATE));
    const isOn = !!note && since < note.long;
    const wanted = isShut ? next.start.hum * (note || next.start.hum ? 1 : 0) : isOn ? 0.85 + 0.15 * Math.exp(-since * 9) : 0;
    level += (wanted - level) * (wanted > level ? 0.0065 : isShut ? 0.012 : 0.0022);
    loud += (own.loud - loud) * 0.003;
    // Nobody holds a tone completely still.
    if (i % 512 === 0) drift += (noise() * 0.07 - drift) * 0.25;
    const throat = tilt.low(wave.saw(hertz(key + up + drift))) + noise() * air * (0.6 + 0.4 * level);
    let x = throat;
    for (const one of mouth) x = one.run(x);
    let burst = 0;
    if (next?.start.air && isShut) {
      const [frequency, gain, long] = next.start.air;
      const left = next.at - t;
      if (left < long) {
        if (i % 16 === 0) hiss.set(frequency);
        burst = hiss.band(noise()) * gain * Math.min(1, left / 0.004) * (long > 0.03 ? Math.min(1, (long - left) / 0.015) : Math.exp(-(long - left) * 60));
      }
    }
    data[i] = x * level * loud + burst * 0.42 + breath.high(noise()) * 0.035 * level;
  }
  for (let i = 0; i < data.length; i++) data[i] = Math.tanh(body.peak(shineOf.peak(floor.high(data[i]), 2.1), 1.1) * 1.25);
  return norm(fade(data, 0.012), 0.85);
}

/** The same singer three times: once in the middle, and once on each side, a little out of tune. */
export function trio(notes: Syllable[], seconds: number, size: number): Stereo {
  const middle = sing(notes, seconds, { size });
  const [left, right] = [sing(notes, seconds, { up: 0.07, size: 1.04 * size, shake: 0.16 }), sing(notes, seconds, { up: -0.07, size: 0.96 * size, shake: 0.18 })];
  const side = (other: Mono, late: number) => add(add(new Float32Array(middle.length), middle), other, count(late), 0.55);
  return norm([side(left, 0.011), side(right, 0.017)], 0.85);
}

/** A handful of people who shout or chant. They hit the same tone, more or less, and slide into it. */
function crowd(notes: Syllable[], seconds: number, people: number): Stereo {
  const sound: Stereo = [silence(seconds + 0.04), silence(seconds + 0.04)];
  for (let p = 0; p < people; p++) {
    const place = (p / (people - 1)) * 2 - 1;
    const one = sing(notes, seconds, { size: 0.9 * (0.93 + random() * 0.16), up: (random() - 0.5) * 0.5, shake: 0.08, air: 0.16, glide: 0.035 * (0.8 + random() * 0.5), bottom: 95 });
    const late = count(random() * 0.022);
    add(sound[0], one, late, 1 - place * 0.65);
    add(sound[1], one, late, 1 + place * 0.65);
  }
  for (const side of sound) fade(filter(shape(filter(norm(side), 'peak', 2500, 0.8, 2.4), 2.2), 'high', 140), 0.02);
  return norm(sound, 0.85);
}

/** Seconds that a shout needs before its vowel. */
export const BREATH = 0.09;
/** Somebody shouts, and the shout slides from one tone to another one. */
export function shout(word: string, from: number, to: number, long: number, people = 4): Stereo {
  const at = Math.max(BREATH, partsOf(word)[0].shut);
  const notes: Syllable[] = [{ at, long: long * 0.4, key: from, word, volume: 1, isTied: false }, { at: at + long * 0.4, long: long * 0.6, key: to, word: word.at(-1)!, volume: 1, isTied: true }];
  return crowd(notes, at + long + 0.06, people);
}
