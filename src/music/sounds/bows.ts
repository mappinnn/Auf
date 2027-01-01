import { add, count, fade, Filter, hertz, noise, norm, random, RATE, silence, TAU, walk, Wave, type LineNote, type Mono, type Stereo } from './basics';

interface Bow {
  players?: number;
  /** Seconds until the string sounds. A short one bites. */
  attack?: number;
  bright?: number;
  /** Semitones that it starts below a tone. */
  from?: number;
  shake?: number;
  tail?: number;
}
/** One violin, or as many as a balcony holds. They slide into their notes, tremble when they stay, and swell. */
export function violins(notes: LineNote[], seconds: number, { players = 1, attack = 0.045, bright = 1, from = -0.5, shake = 0.3, tail = 0.09 }: Bow = {}): Stereo {
  const sound: Stereo = [silence(seconds), silence(seconds)];
  for (let p = 0; p < players; p++) {
    const wave = new Wave();
    const [off, rate, place, late] = [players > 1 ? (random() - 0.5) * 0.17 : 0, 5.4 + random() * 0.8, players > 1 ? (p / (players - 1)) * 2 - 1 : 0, players > 1 ? count(random() * 0.018) : 0];
    const [bow, breath] = [new Filter(3000, 0.6), new Filter(3400, 0.5)];
    let [level, close] = [0, 0];
    for (const { i, note, since, key, isOn, isNew } of walk(notes, sound[0].length - late, { slide: 0.07, from, shake: shake * (0.85 + random() * 0.3), rate, wait: 0.14 })) {
      if (isNew) close = 1;
      close *= 0.99965;
      const f = hertz(key + off);
      // A long note opens up like a door.
      const wanted = isOn ? (0.55 + 0.45 * note.volume) * (0.72 + 0.28 * Math.min(1, since * 2.2)) : 0;
      level += (wanted - level) * (wanted > level ? 3 / (attack * RATE) : 3.2 / (tail * RATE));
      if (i % 16 === 0) bow.set(Math.min(11000, f * 1.3 + (1500 + 4600 * level) * bright));
      const x = wave.saw(f);
      const y = (bow.low(x) + breath.band(noise()) * (0.05 + 0.32 * close) * (0.6 + 0.4 * Math.abs(x))) * level;
      sound[0][i + late] += y * (1 - place * 0.6);
      sound[1][i + late] += y * (1 + place * 0.6);
    }
  }
  // The wooden body. A tone that trembles runs over its peaks, and that makes it alive.
  for (const side of sound) {
    const [floor, air, wood, nose, bridge, top] = [new Filter(185, 0.7), new Filter(285, 4), new Filter(470, 4.5), new Filter(1150, 2.2), new Filter(2700, 1.1), new Filter(8200, 0.7)];
    for (let i = 0; i < side.length; i++) side[i] = top.low(bridge.peak(nose.peak(wood.peak(air.peak(floor.high(side[i]), 1.9), 2.1), 0.72), 1.75));
    fade(side, 0.03);
  }
  return norm(sound, 0.85);
}

/** Many bows on a chord that stays. */
export function section(keys: number[], long: number, { attack = 0.18, bright = 0.6, players = 3, tail = 0.3 } = {}): Stereo {
  const sound: Stereo = [silence(long + tail), silence(long + tail)];
  for (const key of keys) violins([{ at: 0, long, key, volume: 1, isTied: false }], long + tail, { players, attack, bright, from: 0, shake: 0.18, tail }).forEach((side, i) => add(sound[i], side, 0, 0.5));
  return norm(sound, 0.8);
}

/** A cello. It sings where a voice would, and its wood hums along. */
export function cello(notes: LineNote[], seconds: number, { attack = 0.09, bright = 1, from = -0.3 } = {}): Mono {
  const data = silence(seconds);
  const wave = new Wave(random());
  const rate = 4.9 + random() * 0.6;
  const [bow, hair] = [new Filter(1800, 0.6), new Filter(2300, 0.6)];
  let level = 0;
  for (const { i, note, since, key, isOn } of walk(notes, data.length, { slide: 0.09, from, shake: 0.24, rate, wait: 0.18 })) {
    const f = hertz(key);
    const wanted = isOn ? (0.55 + 0.45 * note.volume) * (0.7 + 0.3 * Math.min(1, since * 1.8)) : 0;
    level += (wanted - level) * (3 / ((wanted > level ? attack : 0.16) * RATE));
    if (i % 16 === 0) bow.set(Math.min(7000, f * 2 + (900 + 2600 * level) * bright));
    data[i] = (bow.low(wave.saw(f)) + hair.band(noise()) * 0.1) * level;
  }
  const [floor, air, wood, chest, bridge, top] = [new Filter(62, 0.7), new Filter(215, 3), new Filter(420, 3.4), new Filter(900, 2), new Filter(2100, 1.1), new Filter(5200, 0.7)];
  for (let i = 0; i < data.length; i++) data[i] = top.low(bridge.peak(chest.peak(wood.peak(air.peak(floor.high(data[i]), 1.9), 1.8), 0.85), 1.5));
  return norm(fade(data, 0.03), 0.85);
}

/** A bamboo flute held to the side. Each note begins with a little too much air. */
export function flute(notes: LineNote[], seconds: number, { air = 1 } = {}): Mono {
  const data = silence(seconds);
  const [mouth, wind, floor] = [new Filter(900, 5), new Filter(4200, 0.6), new Filter(250, 0.7)];
  let [phase, level, chiff] = [0, 0, 0];
  for (const { i, note, since, key, isOn, isNew } of walk(notes, data.length, { slide: 0.045, from: -0.9, shake: 0.26, rate: 5.1, wait: 0.2 })) {
    if (isNew) chiff = 1;
    chiff *= 0.9994;
    const f = hertz(key);
    phase += f / RATE;
    const wanted = isOn ? (0.6 + 0.4 * note.volume) * (0.85 + 0.15 * Math.sin(TAU * 5.1 * Math.max(0, since - 0.2))) : 0;
    level += (wanted - level) * (wanted > level ? 0.004 : 0.0016);
    if (i % 32 === 0) mouth.set(f, 6);
    const n = noise();
    const a = TAU * phase;
    const tone = Math.sin(a + 0.22 * Math.sin(a)) + (0.34 * level + 0.3 * chiff) * Math.sin(2 * a + 0.4) + 0.17 * level * Math.sin(3 * a + 1.1) + 0.07 * Math.sin(4 * a);
    data[i] = floor.high(tone * (1 + n * 0.09 * air) + mouth.band(n) * (0.5 + chiff) * air + wind.band(n) * (0.09 + 0.55 * chiff) * air) * level;
  }
  return norm(fade(data, 0.015), 0.85);
}
