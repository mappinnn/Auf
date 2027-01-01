import { add, clamp, count, fade, filter, Filter, hertz, knock, noise, norm, random, RATE, release, shape, silence, TAU, type Mono, type Stereo } from './basics';

interface Pluck {
  volume?: number;
  /** Seconds until it can't be heard any more. */
  ring?: number;
  /** How quickly it loses its brightness. */
  loss?: number;
  /** Where it is plucked, as a part of the string. */
  place?: number;
  bright?: number;
  /** A hard pick makes noise, a finger doesn't. */
  hard?: number;
  tail?: number;
  /** Semitones it is off at the very start. */
  bend?: number;
}

/** Karplus and Strong's string: a delay as long as one wave, which gets darker with every round. */
function string(key: number, long: number, { volume = 0.8, ring = 2, loss = 0.35, place = 0.13, bright = 9, hard = 0.7, tail = 0.09, bend = 0 }: Pluck = {}): Mono {
  const f = hertz(key);
  const data = silence(long + tail * 1.6);
  const dark = clamp(loss * Math.sqrt(330 / f), 0.02, 0.5);
  const back = 10 ** (-3 / (f * ring));
  const line = new Float32Array(Math.ceil(RATE / f) + 8);
  const wave = Math.round(RATE / f);
  const pick = new Float32Array(wave);
  const finger = new Filter(Math.min(16000, f * bright * (0.4 + volume * 0.8)), 0.6);
  for (let i = 0; i < wave; i++) {
    const u = i / wave;
    const bow = u < place ? u / place : (1 - u) / (1 - place);
    pick[i] = finger.low(noise() * hard + (1 - hard) * (bow * 1.6 - 0.8));
  }
  const comb = Math.max(1, Math.round(wave * place));
  let at = 0;
  let last = 0;
  let before = 0;
  let after = 0;
  for (let i = 0; i < data.length; i++) {
    const now = bend ? f * 2 ** ((bend * Math.exp((-i / RATE) * 14)) / 12) : f;
    const delay = RATE / now - dark;
    const whole = Math.floor(delay - 0.35);
    // The delay is hardly ever a whole number of values, and this filter adds the rest.
    const rest = (1 - delay + whole) / (1 + delay - whole);
    const x = line[(at - whole + line.length * 4) % line.length];
    const low = (1 - dark) * x + dark * last;
    last = x;
    after = rest * low + before - rest * after;
    before = low;
    const plucked = (i < wave ? pick[i] : 0) - (i >= comb && i < wave + comb ? pick[i - comb] * 0.9 : 0);
    data[i] = plucked + after * back;
    line[at] = data[i];
    at = (at + 1) % line.length;
  }
  return fade(release(data, long, tail));
}

/** An electric bass, played with fingers. */
export function bassGuitar(key: number, long: number, volume = 0.8): Mono {
  const data = norm(string(key, long, { volume, ring: 2.6, loss: 0.34, place: 0.16, bright: 16, hard: 0.5, tail: 0.035 }), 0.8);
  const step = (TAU * hertz(key)) / RATE;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    data[i] += Math.sin(step * i) * 0.55 * Math.min(1, t / 0.004) * Math.exp(-t * 2.5) * (t < long ? 1 : Math.exp(-(t - long) * 90));
  }
  filter(data, 'peak', 90, 1, 1.3);
  filter(data, 'peak', 1100, 1, 1.3);
  filter(data, 'low', 3600);
  return fade(norm(shape(data, 1.8), volume));
}

/** Shakes the pitch of a string, like the arm of an electric guitar. */
function tremolo(data: Mono, semitones: number): Mono {
  const shaken = new Float32Array(data.length);
  let at = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE - 0.28;
    at += t > 0 ? 2 ** ((Math.sin(t * TAU * 5.2) * semitones * Math.min(1, t * 3)) / 12) : 1;
    const whole = Math.floor(at);
    if (whole + 1 >= data.length) break;
    shaken[i] = data[whole] + (data[whole + 1] - data[whole]) * (at - whole);
  }
  return shaken;
}

/** An electric guitar with thin strings, played close to the bridge. */
export function twang(key: number, long: number, { volume = 0.8, arm = 0 } = {}): Mono {
  const plain = norm(string(key, long, { volume, ring: 3.4, loss: 0.2, place: 0.09, bright: 26, hard: 0.6, tail: 0.12, bend: -0.35 }));
  const data = arm ? tremolo(plain, arm) : plain;
  filter(data, 'high', 110);
  filter(data, 'peak', 2600, 0.9, 1.9);
  filter(data, 'low', 5600);
  return fade(norm(shape(data, 1.5), volume));
}

/** The same with a hand on the strings, for galloping. */
export function mutedGuitar(key: number): Mono {
  const data = norm(string(key, 0.1, { ring: 0.28, loss: 0.42, place: 0.12, bright: 14, hard: 0.8, tail: 0.07 }));
  filter(data, 'high', 90);
  filter(data, 'peak', 900, 0.9, 1.6);
  filter(data, 'low', 3400);
  return fade(norm(shape(data, 1.4), 0.8));
}

/** Two rows of strings, plucked by quills, and the quill that falls back. */
export function harpsichord(key: number, long: number, volume = 0.8): Mono {
  const data = silence(long + 0.2);
  add(data, norm(string(key, long, { volume: 1, ring: 3, loss: 0.09, place: 0.11, bright: 44, hard: 0.55, tail: 0.07 }), 0.7));
  add(data, norm(string(key + 12.03, long, { volume: 1, loss: 0.07, bright: 40, hard: 0.55, tail: 0.06 }), 0.45), 90);
  knock(data, 3800, 1.4, 0.18, 0.012);
  const quill = new Filter(2400, 1.5);
  for (let i = count(long); i < Math.min(data.length, count(long + 0.02)); i++) data[i] += quill.band(noise()) * 0.05;
  filter(data, 'high', 170);
  filter(data, 'peak', 2900, 0.8, 1.5);
  return fade(norm(data, volume));
}

/** Three violins or cellos, plucked. */
export function pizzicato(key: number, volume = 0.8): Stereo {
  const sound: Stereo = [silence(0.55), silence(0.55)];
  for (const place of [0, 0.5, 1]) {
    const one = norm(string(key + noise() * 0.045, 0.16, { volume, ring: 0.5, loss: 0.42, place: 0.24, hard: 0.4, tail: 0.28 }), 0.6);
    const late = count(random() * 0.012);
    add(sound[0], one, late, 1.1 - place * 0.7);
    add(sound[1], one, late, 0.4 + place * 0.7);
  }
  for (const data of sound) {
    filter(data, 'peak', 290, 1.6, 1.6);
    filter(data, 'peak', 560, 1.8, 1.4);
    knock(data, 900, 1, 0.09, 0.02);
    filter(data, 'low', 5200);
    fade(data);
  }
  return norm(sound, volume);
}

/** A piano: stiff strings whose overtones are a little too high, two for each key. */
export function piano(key: number, long: number, volume = 0.8): Mono {
  const f = hertz(key);
  const tail = 0.12;
  const data = silence(long + tail);
  const stiff = 0.00022 * 2 ** ((key - 60) / 9);
  const many = Math.min(26, Math.floor(9500 / f));
  for (let k = 1; k <= many; k++) {
    const gain = ((Math.abs(Math.sin((Math.PI * k) / 7.6)) + 0.08) / k ** (1.25 - 0.35 * volume)) * (k === 1 ? 0.8 : 1);
    const ring = (3.6 * 2 ** ((60 - key) / 14)) / (1 + 0.24 * k);
    const loss = Math.exp(-6.9 / (ring * RATE));
    for (const cents of [0, k > 2 ? 1.05 : 0.7]) {
      const angle = (TAU * k * f * 2 ** (cents / 1200) * Math.sqrt(1 + stiff * k * k)) / RATE;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      let re = Math.cos(random() * TAU) * gain;
      let im = Math.sin(random() * TAU) * gain;
      for (let i = 0; i < data.length; i++) {
        const x = re * cos - im * sin;
        im = (re * sin + im * cos) * loss;
        re = x * loss;
        data[i] += re;
      }
    }
  }
  for (let i = 0; i < Math.min(60, data.length); i++) data[i] *= i / 60;
  norm(data, 0.8);
  knock(data, 1900, 0.8, 0.3 * volume, 0.014);
  knock(data, 260, 1.2, 0.25 * volume, 0.04);
  release(data, long, tail);
  return fade(norm(data, volume));
}

/** A string whose first moment is only noise, so it speaks faster and brighter than the one above. */
function wire(key: number, long: number, { ring = 3, dark = 0.25, place = 0.12, soft = 0.3 } = {}): Mono {
  const f = hertz(key);
  const data = silence(long);
  const loss = clamp(dark * Math.sqrt(220 / f), 0.02, 0.5);
  const back = 10 ** (-3 / (f * ring));
  const size = Math.ceil(RATE / f) + 8;
  const line = new Float32Array(size);
  const delay = RATE / f - loss;
  const whole = Math.floor(delay - 0.3);
  const rest = (1 - delay + whole) / (1 + delay - whole);
  const wave = Math.round(RATE / f);
  const pick = new Float32Array(wave);
  let smooth = 0;
  for (let i = 0; i < wave; i++) pick[i] = smooth += (noise() - smooth) * (1 - soft);
  const comb = Math.max(1, Math.round(wave * place));
  let [last, before, after, at] = [0, 0, 0, 0];
  for (let i = 0; i < data.length; i++) {
    const x = line[(at - whole + size * 2) % size];
    const low = (1 - loss) * x + loss * last;
    last = x;
    after = rest * low + before - rest * after;
    before = low;
    data[i] = (i < wave ? pick[i] : 0) - (i >= comb && i < wave + comb ? pick[i - comb] * 0.92 : 0) + after * back;
    line[at] = data[i];
    if (++at === size) at = 0;
  }
  return data;
}

/** Ends a sound after so many seconds, as a hand on the string does. */
function stop(data: Mono, long: number): Mono {
  const from = count(long);
  for (let i = from; i < data.length; i++) data[i] *= 1 - (i - from) / (data.length - from);
  return fade(data, 0.006);
}

/** Three strings over a skin like a drum's. The lowest one touches the wood on purpose, and that is the buzz. A hard slap also hits the skin. */
export function shamisen(key: number, long: number, { slap = 1 } = {}): Mono {
  const data = norm(wire(key, long + 0.04, { ring: 1, dark: 0.22, place: 0.07, soft: 0.08 }));
  const [buzz, skin, wood, teeth, hit, click, floor, top] = [new Filter(1900, 0.7), new Filter(420, 1.6), new Filter(880, 1.8), new Filter(2700, 1), new Filter(540, 1.3), new Filter(3200, 0.9), new Filter(170, 0.7), new Filter(9500, 0.7)];
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    const x = data[i];
    const rattle = buzz.high(Math.tanh(x * 14)) * 0.34 * Math.min(1, t * 90) * Math.exp(-t * 3.2);
    const body = teeth.peak(wood.peak(skin.peak(x + rattle, 2.1), 1.9), 1.7);
    const n = noise();
    data[i] = top.low(floor.high(body + (hit.band(n) * 2.6 * Math.exp(-t * 62) + click.band(n) * 1.3 * Math.exp(-t * 210)) * slap));
  }
  return norm(stop(shape(data, 1.5), long), 0.85);
}

/** A harp, or whatever hangs in a window and sounds like one. */
export function harp(key: number, long: number): Mono {
  const data = norm(wire(key, long + 0.1, { ring: 2.8, dark: 0.34, place: 0.42, soft: 0.72 }));
  filter(data, 'high', 120);
  filter(data, 'peak', 420, 1, 1.4);
  return norm(stop(data, long), 0.8);
}

/** Picked close to the bridge, with a little dirt. */
export function pickBass(key: number, long: number, dirt = 0.8): Mono {
  const data = wire(key, long + 0.03, { ring: 3, dark: 0.26, place: 0.09, soft: 0.2 });
  const high = Float32Array.from(data);
  const [low, middle, top, floor] = [new Filter(320, 0.8), new Filter(900, 0.8), new Filter(3800, 0.8), new Filter(180)];
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    phase += hertz(key) / RATE;
    const dirty = top.low(Math.tanh(middle.peak(floor.high(high[i]), 2.4) * 7)) * 0.42 * dirt;
    data[i] = (Math.tanh(low.low(data[i]) * 2.4) * 0.8 + Math.sin(TAU * phase) * 0.55 * Math.min(1, t / 0.004) + dirty) * Math.min(1, (long + 0.03 - t) / 0.025);
  }
  return norm(fade(filter(data, 'high', 30)), 0.9);
}
