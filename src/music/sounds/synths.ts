import { clamp, count, fade, Filter, filter, hertz, noise, norm, random, RATE, silence, TAU, walk, Wave, WHOLE, wide, type LineNote, type Mono, type Share, type Stereo } from './basics';

/** A bass that slides. Tied notes come from the one before, all others begin with a punch. */
export function slidingBass(notes: LineNote[], seconds: number, { drive = 2.2, decay = 1.1, slide = 0.09, grit = 0 } = {}): Mono {
  const data = silence(seconds);
  let phase = 0;
  let key = notes[0].key;
  let slidesFrom: number | null = null;
  let start = 0;
  let level = 0;
  for (let i = 0, k = -1; i < data.length; i++) {
    const t = i / RATE;
    while (k + 1 < notes.length && t >= notes[k + 1].at) {
      k++;
      slidesFrom = notes[k].isTied && k ? key : null;
      if (slidesFrom === null) start = notes[k].at;
    }
    if (k < 0) continue;
    const note = notes[k];
    const since = t - note.at;
    key = note.key + (slidesFrom === null ? 14 * Math.exp(-since * 55) : (slidesFrom - note.key) * Math.exp((-4.2 * since) / slide));
    phase += hertz(key) / RATE;
    const wanted = since < note.long ? Math.exp(-(t - start) / decay) * note.volume : 0;
    level += (wanted - level) * (wanted > level ? 0.02 : 0.0035);
    const x = Math.sin(TAU * phase);
    data[i] = (Math.tanh(x * drive + 0.18) + grit * Math.tanh(Math.sin(TAU * phase * 2) * 6 * x)) * level;
  }
  filter(data, 'high', 26);
  filter(data, 'low', 2600 + grit * 5000);
  return norm(fade(data, 0.02));
}

/** A small silver box from 1982: one saw, and a filter that screams. */
export function acid(notes: LineNote[], seconds: number, { from = 260, to = 2600, share = WHOLE as Share } = {}): Mono {
  const data = silence(seconds);
  const wave = new Wave(0);
  const [one, two] = [new Filter(500, 7), new Filter(500, 1)];
  let k = -1;
  let level = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    while (k + 1 < notes.length && t >= notes[k + 1].at) k++;
    if (k < 0) continue;
    const note = notes[k];
    const since = t - note.at;
    const key = note.isTied && k ? note.key + (notes[k - 1].key - note.key) * Math.exp(-since * 60) : note.key;
    const wanted = since < note.long ? note.volume * (0.5 + 0.5 * Math.exp(-since * 9)) : 0;
    level += (wanted - level) * 0.01;
    if (i % 8 === 0) {
      const u = share[0] + (share[1] - share[0]) * (t / seconds);
      const open = from + (to - from) * u ** 1.3 * (0.6 + 0.8 * note.volume);
      const cut = from + open * Math.exp(-since * (note.volume > 0.9 ? 7 : 15));
      one.set(cut);
      two.set(cut * 1.8);
    }
    data[i] = Math.tanh(two.low(one.low(wave.saw(hertz(key)))) * 3) * level;
  }
  return norm(fade(filter(data, 'high', 130)));
}

/** Where a mouth lets sound through. */
const VOWELS: Record<string, number[]> = { a: [820, 1200, 2900], e: [480, 1850, 2600], i: [310, 2350, 3100], o: [480, 850, 2700], u: [330, 720, 2500] };

/** A mouth moves evenly from one vowel of a word to the next. */
function mouthAt(word: string, u: number, band: number): number {
  const place = clamp(u, 0, 0.9999) * (word.length - 1);
  const i = Math.floor(place);
  const [from, to] = [VOWELS[word[i]][band], VOWELS[word[Math.min(word.length - 1, i + 1)]][band]];
  return from * (to / from) ** (place - i);
}

/** A synth that talks: a fat wave, crushed and pushed through a mouth. It says its word as often as you want. */
export function growl(key: number, long: number, { word = 'ao', times = 1, drive = 5, volume = 0.9 } = {}): Stereo {
  const f = hertz(key);
  return norm(wide(long + 0.02, (data, side) => {
    const [one, two, low] = [new Wave(0.1), new Wave(0.4 + side * 0.2), new Wave(0)];
    const mouth = [0, 1, 2].map(() => new Filter(500, 5));
    const body = new Filter(900, 1.1);
    let phase = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      const u = ((t / long) * times) % 1;
      if (i % 16 === 0) {
        const open = times > 1 ? 0.5 - 0.5 * Math.cos(TAU * u) : u;
        mouth.forEach((filter, band) => filter.set(mouthAt(word, open, band)));
        body.set(240 + 5200 * (times > 1 ? open : Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.12))) ** 1.6);
      }
      phase += (f * 2) / RATE;
      const x = one.saw(f * (1 + 0.036 * Math.sin(TAU * phase))) + two.saw(f * (side ? 1.007 : 0.993)) * 0.8 + low.pulse(f / 2) * 0.4;
      const loud = Math.tanh(x * drive * 0.6);
      const talk = mouth[0].band(loud) * 1.1 + mouth[1].band(loud) * 0.9 + mouth[2].band(loud) * 0.55;
      data[i] = Math.tanh((talk * 1.5 + body.low(loud) * 0.45) * 1.7) * Math.min(1, t / 0.004) * Math.min(1, (long + 0.02 - t) / 0.015);
    }
    filter(data, 'high', 85);
    fade(filter(data, 'low', 11000), 0.004);
  }), volume);
}

interface Reese {
  /** The filter opens from here to there and closes again. */
  from?: number;
  to?: number;
  turns?: number;
  drive?: number;
  /** Semitones it moves until the end. */
  bend?: number;
  share?: Share;
}

/** Saws that beat against each other. */
export function reese(key: number, long: number, { from = 300, to = 1400, turns = 1, drive = 2.4, bend = 0, share = WHOLE }: Reese = {}): Stereo {
  return wide(long + 0.03, (data, side) => {
    const waves = [-1, 0, 1].map((place) => ({ wave: new Wave(), off: place * 0.22 * (side ? 1.1 : 0.9) }));
    const [one, two] = [new Filter(from, 1.5), new Filter(from, 0.8)];
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      const u = share[0] + (share[1] - share[0]) * (t / long);
      if (i % 16 === 0) {
        const cut = from * (to / from) ** (0.5 - 0.5 * Math.cos(TAU * turns * u));
        one.set(cut);
        two.set(cut * 1.6);
      }
      let x = 0;
      for (const { wave, off } of waves) x += wave.saw(hertz(key + bend * u + off));
      data[i] = Math.tanh(two.low(one.low(x)) * drive) * Math.min(1, t / 0.005) * Math.min(1, (long + 0.03 - t) / 0.025) * 0.9;
    }
    fade(filter(data, 'high', 80), 0.004);
  });
}

/** A tone so low that you feel it more than you hear it. */
export function sub(key: number, long: number, { volume = 0.9, bend = 0 } = {}): Mono {
  const data = silence(long + 0.02);
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    phase += hertz(key + bend * (t / long)) / RATE;
    data[i] = (Math.sin(TAU * phase) + 0.12 * Math.sin(2 * TAU * phase)) * Math.min(1, t / 0.006) * Math.min(1, (long + 0.02 - t) / 0.02) * volume;
  }
  return data;
}

interface Saws {
  volume?: number;
  bright?: number;
  /** With a pluck, it gets this dark, so quickly. */
  dull?: number;
  pluck?: number;
  attack?: number;
  tail?: number;
  detune?: number;
}
/** Where the seven saws stand, from the left to the right speaker. */
const PLACES = [0.5, 0.05, 0.9, 0.5, 0.15, 0.98, 0.35];

/** Seven saws for each key, spread over both speakers. */
export function saws(keys: number[], long: number, { volume = 0.8, bright = 5200, dull = 900, pluck = 0, attack = 0.004, tail = 0.12, detune = 0.16 }: Saws = {}): Stereo {
  const sound: Stereo = [silence(long + tail), silence(long + tail)];
  const [left, right] = sound;
  for (const key of keys) {
    PLACES.forEach((place, k) => {
      const wave = new Wave();
      const f = hertz(key + ((k - 3) / 3) * detune * (k % 2 ? 1 : 0.86));
      const gain = k === 3 ? 1 : 0.75;
      const [l, r] = [Math.cos((place * Math.PI) / 2) * gain, Math.sin((place * Math.PI) / 2) * gain];
      for (let i = 0; i < left.length; i++) {
        const x = wave.saw(f);
        left[i] += x * l;
        right[i] += x * r;
      }
    });
  }
  for (const data of sound) {
    const [one, two] = [new Filter(bright, 0.8), new Filter(bright * 1.3)];
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      if (pluck && i % 16 === 0) {
        const cut = dull + (bright - dull) * Math.exp(-t * pluck);
        one.set(cut);
        two.set(cut * 1.3);
      }
      const loud = Math.min(1, t / attack) * (t < long ? 1 : Math.exp((-5 * (t - long)) / tail)) * (pluck ? 0.25 + 0.75 * Math.exp(-t * pluck * 0.5) : 1);
      data[i] = two.low(one.low(data[i])) * loud;
    }
    fade(filter(data, 'high', 160));
  }
  return norm(sound, volume);
}

interface Glass {
  volume?: number;
  /** The wave that shakes the other one: how much faster it is, and how strong. */
  ratio?: number;
  depth?: number;
  /** How quickly it is gone. */
  decay?: number;
}

/** Glass and metal: one wave shakes another. */
export function glass(key: number, long: number, { volume = 0.8, ratio = 3.5, depth = 3, decay = 5 }: Glass = {}): Mono {
  const step = hertz(key) / RATE;
  const data = silence(long + 0.5);
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    const angle = TAU * step * i;
    const x = Math.sin(angle + depth * Math.exp(-t * decay * 2.2) * Math.sin(angle * ratio)) + 0.25 * Math.sin(angle * 2) * Math.exp(-t * 12);
    data[i] = x * Math.min(1, t / 0.002) * Math.exp(-t * decay) * (t < long ? 1 : Math.exp(-(t - long) * 12));
  }
  return fade(norm(data, volume), 0.02);
}

/** A lead that bends into its notes. One player for the whole line. */
export function bendingLead(notes: LineNote[], seconds: number, { slide = 0.045, drive = 1.6, from = -2 } = {}): Stereo {
  return norm(wide(seconds, (data, side) => {
    const [one, two, low] = [new Wave(0), new Wave(0.3), new Filter(4200, 1.3)];
    let k = -1;
    let level = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      while (k + 1 < notes.length && t >= notes[k + 1].at) k++;
      if (k < 0) continue;
      const note = notes[k];
      const since = t - note.at;
      const start = note.isTied && k ? notes[k - 1].key : note.key + from;
      const vibrato = since > 0.16 ? Math.sin(TAU * 6 * since) * 0.22 * Math.min(1, (since - 0.16) * 5) : 0;
      const f = hertz(note.key + (start - note.key) * Math.exp((-4.5 * since) / slide) + vibrato + (side ? 0.05 : -0.05));
      const wanted = since < note.long ? note.volume : 0;
      level += (wanted - level) * (wanted > level ? 0.008 : 0.0022);
      if (i % 16 === 0) low.set(Math.min(12000, f * 1.5 + 4200 * (0.45 + 0.55 * Math.exp(-since * 9))));
      data[i] = Math.tanh(low.low(one.saw(f) + two.saw(f * 1.006) * 0.8) * drive) * level;
    }
    fade(filter(data, 'high', 200));
  }));
}

/** The rave sound: a wide wave that dives into its key and never stands still. */
export function hoover(key: number, long: number, volume = 0.8): Stereo {
  return norm(wide(long + 0.08, (data, side) => {
    const [one, two, three, four] = [new Wave(), new Wave(), new Wave(), new Wave()];
    const low = new Filter(4800, 1);
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      const f = hertz(key + 9 * Math.exp(-t * 26) * (t < 0.02 ? 1 - t * 20 : 1) + 0.13 * Math.sin(TAU * 5.1 * t + side * 1.7));
      const width = 0.5 + 0.36 * Math.sin(TAU * 1.7 * t + side);
      const x = one.pulse(f, width) + two.saw(f * 1.012) + three.pulse(f / 2, 1 - width) * 0.9 + four.saw(f * 1.976) * 0.35;
      data[i] = Math.tanh(low.low(x) * 1.1) * Math.min(1, t / 0.005) * (t < long ? 1 : Math.exp(-(t - long) * 60));
    }
    fade(filter(data, 'high', 170));
  }), volume);
}

interface Voice {
  /** The vowels it runs through. */
  word?: string;
  volume?: number;
  /** Semitones it moves until the end. */
  bend?: number;
  /** A smaller head has a higher voice. */
  size?: number;
  hard?: number;
  vibrato?: number;
  /** Begins with a T. */
  hasT?: boolean;
}

/** A sung or shouted syllable. */
export function voice(key: number, long: number, { word = 'a', volume = 0.8, bend = 0, size = 1.12, hard = 0, vibrato = 0.15, hasT = false }: Voice = {}): Mono {
  const before = hasT ? 0.045 : 0;
  const data = silence(long + before + 0.05);
  if (hasT) {
    const teeth = new Filter(4800, 0.9);
    for (let i = 0; i < count(0.04); i++) data[i] = teeth.band(noise()) * 1.3 * Math.exp(-i / count(0.012));
  }
  const wave = new Wave(0);
  const mouth = [6, 9, 10].map((q) => new Filter(800, q));
  const [air, chest] = [new Filter(3200), new Filter(300, 0.8)];
  for (let i = count(before); i < data.length; i++) {
    const t = i / RATE - before;
    const u = clamp(t / long, 0, 1);
    const f = hertz(key - 1.5 * Math.exp(-t * 32) + bend * u * u + (t > 0.18 ? vibrato * Math.sin(TAU * 5.6 * t) : 0));
    if (i % 16 === 0) mouth.forEach((filter, band) => filter.set(Math.max(band ? 0 : f * 1.02, mouthAt(word, u, band) * size)));
    const throat = wave.saw(f) + noise() * 0.08;
    const x = mouth[0].band(throat) + mouth[1].band(throat) * 0.75 + mouth[2].band(throat) * 0.5 + chest.low(throat) * 0.12 + air.band(noise()) * 0.028;
    data[i] += Math.tanh(x * (1.4 + hard * 3)) * Math.min(1, Math.max(0, t) / 0.008) * (t < long ? 1 : Math.exp(-120 * (t - long)));
  }
  return norm(fade(filter(data, 'high', 140)), volume);
}

/** Somebody breathes close to the ear. */
export function breath(long: number, isOut = false): Mono {
  const data = silence(long);
  const [one, two] = [new Filter(1500, 1.6), new Filter(3600, 1.2)];
  for (let i = 0; i < data.length; i++) {
    const u = i / data.length;
    if (i % 64 === 0) one.set(isOut ? 1700 - 800 * u : 1000 + 900 * u);
    const x = noise();
    const loud = isOut ? Math.min(1, u * 14) * Math.exp(-u * 4.5) : u ** 1.8 * Math.min(1, (1 - u) * 18);
    data[i] = (one.band(x) + two.band(x) * 0.45) * loud;
  }
  return norm(fade(data), 0.7);
}

/** Short sounds from nowhere, never the same twice: something drips, rings or sparks. */
export function odd(kind: 'drip' | 'ping' | 'zap'): Mono {
  const data = silence(0.3);
  const f = 300 + random() * 900;
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    if (kind === 'drip') {
      phase += (f * (1 + 18 * t)) / RATE;
      data[i] = Math.sin(TAU * phase) * Math.exp(-t * 34);
    } else if (kind === 'zap') {
      phase += (f * 7 * Math.exp(-t * 38) + 90) / RATE;
      data[i] = Math.tanh(Math.sin(TAU * phase) * 3) * Math.exp(-t * 26);
    } else {
      phase += (f * 1.9) / RATE;
      data[i] = Math.sin(TAU * phase + 5 * Math.sin(TAU * phase * 1.41) * Math.exp(-t * 40)) * Math.exp(-t * 48);
    }
  }
  return norm(fade(data), 0.7);
}

/** Everything goes up, and something is about to happen. */
export function riser(key: number, long: number, { up = 24, share = WHOLE as Share } = {}): Stereo {
  const all = long / (share[1] - share[0]);
  return wide(long, (data, side) => {
    const wave = new Wave(side * 0.4);
    const [air, low] = [new Filter(400, 1.4), new Filter(300)];
    for (let i = 0; i < data.length; i++) {
      const u = share[0] + i / RATE / all;
      const t = u * all;
      if (i % 32 === 0) air.set(300 * 30 ** u);
      const shake = 0.55 + 0.45 * Math.sin(TAU * (2 * t + 4.5 * t * u));
      const x = air.band(noise()) * 1.4 + low.high(wave.saw(hertz(key + up * u * u + side * 0.12))) * 0.2 * shake;
      data[i] = x * u ** 1.7 * 0.6;
    }
    if (share[1] === 1) fade(data, 0.01);
  });
}

/** The low blast from film trailers. */
export function blast(key: number, long: number): Stereo {
  return norm(wide(long, (data, side) => {
    const waves = [0, 0.13, -0.11, 12.05].map((off, k) => ({ wave: new Wave(), f: hertz(key + off * (side ? 1.1 : 0.9)), gain: k === 3 ? 0.5 : 1 }));
    const low = new Filter(200, 1);
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      let x = 0;
      for (const { wave, f, gain } of waves) x += wave.saw(f) * gain;
      if (i % 32 === 0) low.set(140 + 1900 * Math.min(1, t / 0.05) * Math.exp(-t * 2.2));
      data[i] = Math.tanh(low.low(x) * 2.6) * Math.min(1, t / 0.012) * Math.exp((-3.5 * t) / long);
    }
    fade(data, 0.08);
  }), 0.9);
}

/** Wind in an empty street. */
export function wind(long: number, share: Share = WHOLE): Mono {
  const data = silence(long);
  const air = new Filter(500, 3);
  const all = long / (share[1] - share[0]);
  for (let i = 0; i < data.length; i++) {
    const t = share[0] * all + i / RATE;
    if (i % 64 === 0) air.set(420 + 260 * Math.sin(t * 0.9) + 160 * Math.sin(t * 2.3));
    data[i] = air.band(noise()) * Math.min(1, t) * Math.min(1, (all - t) * 1.2) * (0.6 + 0.4 * Math.sin(t * 1.4));
  }
  return data;
}

interface Hero {
  bright?: number;
  /** How much of the tone an octave higher, and lower. */
  over?: number;
  under?: number;
  /** How many semitones the saws lie apart. */
  width?: number;
}
/** The lead synth: five saws that slide together, wide and bright. */
export function hero(notes: LineNote[], seconds: number, { bright = 6200, over = 0.3, under = 0.25, width = 0.13 }: Hero = {}): Stereo {
  return norm(wide(seconds, (data, side) => {
    const waves = [-1, -0.45, 0, 0.55, 1].map((place, k) => ({ wave: new Wave(k * 0.21 + side * 0.13), ratio: 2 ** ((place * width * (side ? 1 : -1)) / 12), gain: k === 2 ? 1 : 0.62 }));
    const [high, deep, low, floor] = [new Wave(0.4), new Wave(0.1), new Filter(bright, 1), new Filter(210)];
    let level = 0;
    for (const { i, note, since, key, isOn } of walk(notes, data.length, { from: -0.6, shake: 0.2, slide: 0.03 })) {
      const f = hertz(key);
      if (i % 16 === 0) low.set(Math.min(15000, f * 1.6 + 1.25 * bright * (0.42 + 0.58 * Math.exp(-since * 8))));
      let x = high.saw(f * 2) * over + deep.pulse(f / 2, 0.5) * under;
      for (const { wave, ratio, gain } of waves) x += wave.saw(f * ratio) * gain;
      const wanted = isOn ? (0.5 + 0.5 * note.volume) * (0.72 + 0.28 * Math.exp(-since * 6)) : 0;
      level += (wanted - level) * (wanted > level ? 0.012 : 0.003);
      data[i] = Math.tanh(floor.high(low.low(x)) * 0.55) * level;
    }
    fade(data, 0.012);
  }), 0.85);
}

interface Warm {
  /** The filter goes from one frequency to another one while the chord stays. */
  from?: number;
  to?: number;
  attack?: number;
  tail?: number;
}
/** A wide and soft chord that opens or closes while it stays. */
export function warm(keys: number[], long: number, { from = 500, to = 1600, attack = 0.2, tail = 0.35 }: Warm = {}): Stereo {
  return norm(wide(long + tail, (data, side) => {
    const voices = keys.flatMap((key, k) => [-0.07, 0.08].map((off, i) => ({ f: hertz(key + off * (side ? 1.15 : -1)), wave: new Wave(random()), isRound: i > 0, gain: k ? 0.8 : 1 })));
    const [one, two, floor] = [new Filter(from, 0.9), new Filter(from * 1.3, 0.6), new Filter(110, 0.7)];
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      if (i % 64 === 0) {
        const place = Math.min(1, t / long);
        const open = from * (to / from) ** place * (1 + 0.12 * Math.sin(TAU * 0.7 * t + side * 1.6));
        one.set(open);
        two.set(open * 1.3);
      }
      let x = 0;
      for (const { f, wave, isRound, gain } of voices) x += (isRound ? wave.pulse(f, 0.4) * 0.55 : wave.saw(f)) * gain;
      const loud = Math.min(1, t / attack) * (t < long ? 1 : Math.max(0, 1 - (t - long) / tail));
      data[i] = (floor.high(two.low(one.low(x))) / Math.sqrt(voices.length)) * loud;
    }
    fade(data, 0.02);
  }), 0.8);
}

/** A chord on an old tape. It never stays exactly where it is. */
export function dream(keys: number[], long: number, { bright = 1700, tail = 0.4, attack = 0.12 } = {}): Stereo {
  return norm(wide(long + tail, (data, side) => {
    const voices = keys.flatMap((key) => [-0.08, 0.09].map((off) => ({ key: key + off * (side ? 1.2 : -1), wave: new Wave(), rate: 0.4 + random() * 0.5, start: random() })));
    const [one, two, floor, air] = [new Filter(bright, 0.8), new Filter(bright * 1.4, 0.6), new Filter(150, 0.7), new Filter(6000, 0.6)];
    const f = voices.map(({ key }) => hertz(key));
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      if (i % 64 === 0) voices.forEach(({ key, rate, start }, k) => (f[k] = hertz(key + 0.11 * Math.sin(TAU * (rate * t + start)))));
      let x = 0;
      voices.forEach(({ wave }, k) => (x += wave.saw(f[k])));
      const loud = Math.min(1, t / attack) * (t < long ? 1 : Math.max(0, 1 - (t - long) / tail));
      data[i] = (floor.high(two.low(one.low(x))) / Math.sqrt(voices.length) + air.high(noise()) * 0.012) * loud;
    }
    fade(data, 0.02);
  }), 0.8);
}
