import { clamp, count, envelope, fade, Filter, filter, hertz, noise, norm, random, RATE, shape, silence, TAU, Wave, WHOLE, type LineNote, type Mono, type Share, type Stereo } from './basics';

/** Trumpets in unison. The louder they blow, the brighter it gets: this is what brass is about. */
export function brass(key: number, long: number, { volume = 0.8, players = 3, vibrato = 0.1 } = {}): Stereo {
  const f = hertz(key);
  const tail = 0.07;
  const sound: Stereo = [silence(long + tail), silence(long + tail)];
  for (let k = 0; k < players; k++) {
    const wave = new Wave();
    const off = noise() * 0.06;
    const late = random() * 0.009;
    const rate = 5 + random() * 0.7;
    const place = players > 1 ? k / (players - 1) : 0.5;
    const [one, two, breath] = [new Filter(f * 2, 0.8), new Filter(f * 3, 0.6), new Filter(2500)];
    let drift = 0;
    for (let i = count(late); i < sound[0].length; i++) {
      const t = i / RATE - late;
      drift += (noise() * 0.02 - drift) * 0.0012;
      const loud = envelope(t, 0.018, long, tail);
      const hit = 1 + 0.6 * Math.exp(-t * 16);
      const shake = t > 0.22 ? Math.sin(TAU * rate * t) * vibrato * Math.min(1, (t - 0.22) * 4) : 0;
      if (i % 16 === 0) {
        const bright = f * (1.2 + 9 * clamp(loud * hit * volume, 0, 1.5) ** 1.7);
        one.set(bright);
        two.set(bright * 1.3);
      }
      const bent = f * 2 ** ((-0.6 * Math.exp(-t * 38) + drift * 8 + off + shake) / 12);
      const x = (two.low(one.low(wave.saw(bent))) * (0.7 + 0.3 * hit) + breath.band(noise()) * 0.012) * loud;
      sound[0][i] += x * (1.05 - place * 0.6);
      sound[1][i] += x * (0.45 + place * 0.6);
    }
  }
  for (const data of sound) {
    filter(data, 'high', 220);
    filter(data, 'peak', 1250, 0.9, 1.7);
    filter(data, 'peak', 2600, 0.8, 1.35);
    fade(shape(data, 1.2), 0.004);
  }
  return norm(sound, volume);
}

/** Rows of pipes: how high above the key they are, and how loud. */
export type Stops = [ratio: number, gain: number][];
const FULL: Stops = [[0.5, 0.5], [1, 1], [2, 0.7], [3, 0.35], [4, 0.45], [6, 0.22], [8, 0.2]];

/** Every pipe spits a little when it starts to speak. */
export function organ(key: number, long: number, { volume = 0.8, stops = FULL, spit = 0.25 } = {}): Stereo {
  const f = hertz(key);
  const tail = 0.11;
  const sound: Stereo = [silence(long + tail), silence(long + tail)];
  const [left, right] = sound;
  stops.forEach(([ratio, gain], row) => {
    const side = row % 2 ? 0.65 : 1;
    [1, 0.32, 0.18, 0.07].forEach((part, i) => {
      const frequency = f * ratio * (i + 1) * (1 + noise() * 0.0008);
      if (frequency > 12000) return;
      const step = (TAU * frequency) / RATE;
      const start = random() * TAU;
      for (let j = 0; j < left.length; j++) {
        const x = Math.sin(step * j + start) * gain * part;
        left[j] += x * side;
        right[j] += x * (1.65 - side);
      }
    });
  });
  const mouth = new Filter(f * 3, 1.2);
  for (let i = 0; i < left.length; i++) {
    const t = i / RATE;
    const loud = envelope(t, 0.016, long, tail);
    const x = mouth.band(noise()) * spit * 5 * Math.exp(-t * 55);
    left[i] = (left[i] + x) * loud;
    right[i] = (right[i] + x) * loud;
  }
  fade(left);
  fade(right);
  return norm(sound, volume);
}

/** Violins, either with short strokes or with a bow that trembles. */
export function strings(keys: number[], long: number, { volume = 0.8, isShort = true, players = 4, attack = 0.09 } = {}): Stereo {
  const tail = isShort ? 0.07 : 0.22;
  const sound: Stereo = [silence(long + tail), silence(long + tail)];
  for (const key of keys) {
    for (let k = 0; k < players; k++) {
      const wave = new Wave();
      const f = hertz(key + noise() * 0.08);
      const rate = 4.8 + random() * 1.3;
      const start = random() * TAU;
      const place = k / Math.max(1, players - 1);
      const late = random() * (isShort ? 0.006 : 0.02);
      const deep = isShort ? 0 : 0.12 + random() * 0.08;
      const shake = 11.5 + random() * 3;
      const [body, bow] = [new Filter(5200, 0.6), new Filter(2600, 0.6)];
      for (let i = count(late); i < sound[0].length; i++) {
        const t = i / RATE - late;
        const loud = isShort
          ? Math.min(1, t / 0.009) * Math.exp(-t * 13) * (t < long ? 1 : Math.exp(-(t - long) * 60))
          : envelope(t, attack, long, tail) * (0.45 + 0.55 * Math.abs(Math.sin(Math.PI * shake * t + start)));
        const bend = deep * Math.sin(TAU * rate * t + start) * Math.min(1, t * 3);
        const x = (body.low(wave.saw(f * (1 + bend * 0.0578))) + bow.band(noise()) * (isShort ? 0.5 * Math.exp(-t * 70) : 0.035)) * loud;
        sound[0][i] += x * (1.05 - place * 0.75);
        sound[1][i] += x * (0.3 + place * 0.75);
      }
    }
  }
  for (const data of sound) {
    filter(data, 'high', 170);
    filter(data, 'peak', 480, 1.3, 1.4);
    filter(data, 'peak', 1250, 1.2, 1.35);
    filter(data, 'peak', 3100, 1, 1.3);
    fade(data);
  }
  return norm(sound, volume);
}

/** Where a mouth lets sound through when it sings a vowel. */
const MOUTH = { oh: [[430, 1], [820, 0.6], [2700, 0.18]], ah: [[720, 1], [1150, 0.7], [2800, 0.3]], oo: [[320, 1], [700, 0.35], [2300, 0.08]] };

/** People who sing together. */
export function choir(keys: number[], long: number, { volume = 0.8, vowel = 'ah' as keyof typeof MOUTH, players = 4, attack = 0.12 } = {}): Stereo {
  const tail = 0.3;
  const sound: Stereo = [silence(long + tail), silence(long + tail)];
  for (const key of keys) {
    for (let k = 0; k < players; k++) {
      const wave = new Wave();
      const f = hertz(key + noise() * 0.15);
      const rate = 4.6 + random() * 1.6;
      const start = random() * TAU;
      const late = random() * 0.03;
      const place = k / (players - 1);
      const size = 0.93 + random() * 0.14;
      const mouth = MOUTH[vowel].map(([frequency, gain]) => ({ one: new Filter(frequency * size, 7), gain }));
      const air = new Filter(1900, 0.6);
      for (let i = count(late); i < sound[0].length; i++) {
        const t = i / RATE - late;
        const throat = wave.saw(f * (1 + 0.011 * Math.sin(TAU * rate * t + start) * Math.min(1, t * 2.5))) + noise() * 0.1;
        let x = throat * 0.03 + air.band(noise()) * 0.01;
        for (const { one, gain } of mouth) x += one.band(throat) * gain;
        x *= envelope(t, attack, long, tail);
        sound[0][i] += x * (1.05 - place * 0.7);
        sound[1][i] += x * (0.35 + place * 0.7);
      }
    }
  }
  for (const data of sound) fade(filter(data, 'high', 120));
  return norm(sound, volume);
}

/** How somebody moves from one note to the next. */
interface Manner {
  /** Seconds of a slide, */
  glide: number;
  /** until a note is there, */
  attack: number;
  /** and until it is gone. */
  tail: number;
  /** The vibrato: how fast, how deep, and after how many seconds. */
  rate: number;
  deep: number;
  wait: number;
  /** How much quieter it gets between two notes. */
  dip: number;
}

/** The pitch and the loudness of a whole line, value by value. */
function phrase(notes: LineNote[], seconds: number, { glide, attack, tail, rate, deep, wait, dip }: Manner) {
  const length = count(seconds);
  const [pitch, loud, since] = [new Float32Array(length), new Float32Array(length), new Float32Array(length).fill(9)];
  let wobble = 0;
  notes.forEach((note, i) => {
    const [last, next] = [notes[i - 1], notes[i + 1]];
    const joins = last && note.at - last.at - last.long < 0.012;
    const start = joins ? last.key : note.key - 0.4;
    const end = Math.min(length, count(note.at + note.long + tail), next ? count(next.at) : Infinity);
    for (let j = count(note.at); j < end; j++) {
      const t = Math.max(0, j / RATE - note.at);
      if (j % 64 === 0) wobble = noise() * 0.02;
      const vibrato = t > wait ? Math.sin(TAU * rate * (t - wait)) * deep * Math.min(1, (t - wait) * 3.2) : 0;
      pitch[j] = note.key + (start - note.key) * Math.exp((-4.6 * t) / (joins ? glide : 0.02)) + wobble + vibrato;
      const begins = joins ? 1 - dip * Math.exp(-t / 0.018) : Math.min(1, t / attack);
      loud[j] = begins * (t < note.long ? 1 : Math.exp((-6 * (t - note.long)) / tail)) * note.volume * (1 - 0.12 * Math.min(1, t));
      since[j] = t;
    }
  });
  // The pitch stays where it is while nobody plays.
  let last = notes[0].key;
  for (let i = 0; i < length; i++) {
    pitch[i] ||= last;
    last = pitch[i];
  }
  return { length, pitch, loud, since };
}

export function whistle(notes: LineNote[], seconds: number): Mono {
  const { length, pitch, loud } = phrase(notes, seconds, { glide: 0.075, attack: 0.05, tail: 0.09, rate: 5.8, deep: 0.28, wait: 0.2, dip: 0.25 });
  const data = new Float32Array(length);
  const [lips, air] = [new Filter(1500, 9), new Filter(3000, 0.6)];
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const f = hertz(pitch[i]);
    if (i % 32 === 0) lips.set(f);
    phase += f / RATE;
    const x = noise();
    data[i] = (Math.sin(TAU * phase) + Math.sin(2 * TAU * phase) * 0.035 + lips.band(x) * 0.5 + air.band(x) * 0.022) * loud[i];
  }
  return norm(data);
}

/** The water boils, and the kettle whistles until somebody takes it away. */
export function kettle(key: number, long: number, share: Share = WHOLE): Mono {
  const data = silence(long);
  const all = long / (share[1] - share[0]);
  const lips = new Filter(hertz(key), 9);
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = share[0] * all + i / RATE;
    phase += hertz(key + Math.sin(TAU * 5.8 * t) * 0.28) / RATE;
    data[i] = (Math.sin(TAU * phase) + lips.band(noise()) * 0.5) * Math.min(1, t / 0.05) * 0.8;
  }
  return data;
}

export function trumpet(notes: LineNote[], seconds: number): Mono {
  const { length, pitch, loud, since } = phrase(notes, seconds, { glide: 0.03, attack: 0.016, tail: 0.055, rate: 5.6, deep: 0.24, wait: 0.24, dip: 0.55 });
  const data = new Float32Array(length);
  const wave = new Wave();
  const [one, two, air] = [new Filter(2500, 0.8), new Filter(2500, 0.6), new Filter(4000)];
  for (let i = 0; i < length; i++) {
    const f = hertz(pitch[i]);
    if (i % 16 === 0) {
      const bright = f * (1.4 + 8 * (loud[i] * (0.8 + 0.45 * Math.exp(-since[i] * 13))) ** 1.6);
      one.set(bright);
      two.set(bright * 1.4);
    }
    data[i] = (two.low(one.low(wave.saw(f))) + air.band(noise()) * 0.012) * loud[i];
  }
  filter(data, 'high', 230);
  filter(data, 'peak', 1250, 0.9, 1.6);
  filter(data, 'peak', 2700, 0.9, 1.4);
  return norm(shape(norm(data), 1.3));
}

export function harmonica(notes: LineNote[], seconds: number): Mono {
  const { length, pitch, loud, since } = phrase(notes, seconds, { glide: 0.06, attack: 0.05, tail: 0.08, rate: 5.2, deep: 0.1, wait: 0.3, dip: 0.4 });
  const data = new Float32Array(length);
  const [reed, other] = [new Wave(), new Wave()];
  const [hand, air] = [new Filter(1600, 1.1), new Filter(3000, 0.8)];
  for (let i = 0; i < length; i++) {
    const f = hertz(pitch[i]);
    const t = since[i];
    // The hand opens and closes in front of it.
    const open = 0.5 + 0.5 * Math.sin(TAU * 5.2 * Math.max(0, t - 0.25)) * Math.min(1, t * 1.6);
    if (i % 16 === 0) hand.set(1100 + 1500 * open);
    const x = reed.pulse(f, 0.22) + other.pulse(f * 1.004, 0.28) * 0.7;
    data[i] = ((x * 0.35 + hand.band(x) * 1.4) * (0.72 + 0.28 * open) + air.band(noise()) * 0.05) * loud[i];
  }
  filter(data, 'high', 320);
  filter(data, 'peak', 2400, 1, 1.6);
  filter(data, 'low', 6500);
  return norm(shape(norm(data), 1.5));
}
