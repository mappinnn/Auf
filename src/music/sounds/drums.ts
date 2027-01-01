import { add, count, fade, Filter, filter, hertz, knock, noise, norm, random, RATE, shape, silence, TAU, Wave, wide, type Mono, type Stereo } from './basics';
import { crush } from './chip';

/** A skin on a barrel. It begins higher than it ends. */
export function kick({ deep = 47, long = 0.34, click = 0.35, fall = 3.2 } = {}): Mono {
  const data = silence(long * 1.2);
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    phase += (deep * (1 + fall * Math.exp(-t * 48))) / RATE;
    data[i] = Math.sin(TAU * phase) * Math.exp((-5.5 * t) / long) + Math.sin(TAU * phase * 1.9) * 0.12 * Math.exp((-11 * t) / long);
  }
  knock(data, 3200, 0.7, click * 1.6, 0.016);
  for (let i = 0; i < 30; i++) data[i] *= i / 30;
  return fade(norm(shape(data, 1.9), 0.9));
}

/** The kick of a machine, turned up until it breaks. */
export function hardKick({ deep = 48, long = 0.3, drive = 5, top = 260, speed = 34, click = 0.5 } = {}): Mono {
  const data = silence(long + 0.03);
  const beater = new Filter(3500, 0.7);
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    phase += (deep + top * Math.exp(-t * speed) + 900 * Math.exp(-t * 420)) / RATE;
    const body = Math.tanh(Math.sin(TAU * phase) * drive * (0.35 + 0.65 * Math.exp(-t * 9)));
    data[i] = body * Math.min(1, (long + 0.03 - t) / 0.05) + beater.band(noise()) * click * Math.exp(-t * 380);
  }
  filter(data, 'low', 7500);
  filter(data, 'high', 30);
  return norm(fade(data), 0.95);
}

/** A skin, and wires that rattle below it. */
export function snare({ tune = 190, wires = 1, long = 0.2, crack = 0.6, bright = 9000 } = {}): Mono {
  const data = silence(long * 1.6);
  const [high, low, middle] = [new Filter(1500, 0.6), new Filter(bright, 0.6), new Filter(3400, 0.8)];
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    phase += (tune * (1 + 0.35 * Math.exp(-t * 60))) / RATE;
    const x = noise();
    const wire = low.low(high.high(x)) * 0.55 + middle.band(x) * 0.35;
    const skin = Math.sin(TAU * phase) * 0.75 * Math.exp((-7 * t) / (long * 0.62)) + Math.sin(TAU * phase * 1.78) * 0.4 * Math.exp((-9 * t) / (long * 0.5));
    data[i] = skin + wire * wires * (0.35 * Math.exp(-250 * t) + Math.exp((-6 * t) / long));
  }
  knock(data, 4200, 0.6, crack, 0.006);
  return fade(norm(shape(data, 1.7), 0.8));
}

/** Snare and clap in one, with a short burst of room. */
export function crackSnare({ tune = 185, long = 0.17, claps = 0.5 } = {}): Mono {
  const data = silence(0.45);
  add(data, norm(snare({ tune, long, crack: 1.1, bright: 12000 })));
  add(data, puff({ frequency: 1350, q: 1.1, long: 0.13, times: [0, 0.011, 0.021, 0.03] }), 0, claps);
  const air = new Filter(3800);
  for (let i = 0; i < data.length; i++) data[i] += air.high(noise()) * 0.18 * Math.exp((-i / RATE) * 16);
  return norm(fade(shape(data, 1.8)), 0.9);
}

/** Many hands, once. */
export function clap(long = 0.2): Mono {
  const data = silence(long * 1.7);
  const [one, two] = [new Filter(1250, 1.3), new Filter(3100, 0.8)];
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    const burst = [0, 0.009, 0.019].reduce((sum, at) => sum + (t >= at ? Math.exp(-(t - at) * 260) : 0), 0) + (t >= 0.027 ? 0.75 * Math.exp((-6 * (t - 0.027)) / long) : 0);
    const x = noise() * burst;
    data[i] = one.band(x) + two.band(x) * 0.5;
  }
  return norm(fade(shape(data, 1.5), 0.01), 0.85);
}

/** A snare as wide as a street. */
export function bigSnare({ tune = 175, long = 0.26, dirt = 2.2 } = {}): Mono {
  const data = silence(0.6);
  add(data, norm(snare({ tune, long, crack: 1.3, bright: 11000 })));
  add(data, clap(0.24), 0, 0.45);
  return norm(fade(shape(data, dirt), 0.03), 0.9);
}

/** The bad tones that metal is made of. */
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800, 1123, 1487];

interface Metal {
  volume?: number;
  long?: number;
  high?: number;
  tone?: number;
  wash?: number;
  attack?: number;
  ping?: number;
}

function cymbal({ volume = 0.6, long = 0.05, high = 7000, tone = 1.6, wash = 0.5, attack = 0.0005, ping = 0 }: Metal): Mono {
  const data = silence(long * 1.5 + 0.01);
  const waves = METAL.map(() => new Wave());
  const [one, two, middle] = [new Filter(high), new Filter(high * 0.8), new Filter(high * 1.35, 1.2)];
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    let x = noise() * wash;
    for (let k = 0; k < waves.length; k++) x += waves[k].pulse(METAL[k] * tone * 4) * 0.12;
    data[i] = (two.high(one.high(x)) + middle.band(x) * 0.6) * Math.min(1, t / attack) * Math.exp((-5.5 * t) / long);
    if (ping) data[i] += (Math.sin(TAU * 3170 * t) + Math.sin(TAU * 4730 * t) * 0.7) * ping * Math.exp(-t * 24);
  }
  return fade(norm(data, volume));
}

export const hat = (long = 0.045) => cymbal({ long });
export const crash = (volume = 0.6) => cymbal({ volume, long: 1.5, high: 3300, tone: 1.1, wash: 0.8, attack: 0.002 });

/** A cymbal backwards: it swells and stops. */
export function swell(seconds: number): Mono {
  const data = silence(seconds);
  const waves = METAL.slice(0, 6).map(() => new Wave());
  const [high, middle] = [new Filter(2500), new Filter(6000, 0.8)];
  for (let i = 0; i < data.length; i++) {
    const u = i / data.length;
    let x = noise() * 0.8;
    for (let k = 0; k < waves.length; k++) x += waves[k].pulse(METAL[k] * 4.6) * 0.1;
    if (i % 64 === 0) high.set(4200 - 2400 * u);
    data[i] = (high.high(x) + middle.band(x) * 0.5) * u ** 2.6;
  }
  return fade(norm(data, 0.7), 0.012);
}

/** The hat of a machine: only the top of some noise. */
export function crispHat({ long = 0.035, high = 8200 } = {}): Mono {
  const data = silence(long * 2);
  const [one, two, middle] = [new Filter(high, 0.8), new Filter(high * 0.9), new Filter(10500, 1.6)];
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    const x = two.high(one.high(noise()));
    data[i] = (x + middle.band(x) * 0.8) * Math.min(1, t / 0.0006) * Math.exp((-5 * t) / long);
  }
  return norm(fade(data), 0.6);
}

/** Air in one place, once or a few times in a row. */
function puff({ frequency, q, long, times = [0] }: { frequency: number; q: number; long: number; times?: number[] }): Mono {
  const data = silence(long * 1.6 + times.at(-1)!);
  const length = count(long);
  for (const at of times) for (let i = 0; i < length && count(at) + i < data.length; i++) data[count(at) + i] += noise() * Math.exp((-7 * i) / length);
  const one = new Filter(frequency, q);
  for (let i = 0; i < data.length; i++) data[i] = one.band(data[i]);
  return fade(norm(data));
}

export function snap(): Mono {
  const data = puff({ frequency: 2100, q: 2.4, long: 0.05, times: [0, 0.007] });
  return norm(add(data, puff({ frequency: 4300, q: 1.2, long: 0.02 }), 0, 0.5), 0.7);
}

export function shaker(long: number): Mono {
  const data = silence(long * 1.6);
  const [high, low] = [new Filter(5200), new Filter(11000)];
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    data[i] = low.low(high.high(noise())) * Math.min(1, t / (long * 0.35)) * Math.exp((-5 * t) / long);
  }
  return fade(norm(data, 0.5));
}

/** Something hollow made of wood. */
export function block(frequency: number, { long = 0.055, second = 1.47 } = {}): Mono {
  const data = silence(long * 2);
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    data[i] = (Math.sin(TAU * frequency * t) + 0.5 * Math.sin(TAU * frequency * second * t)) * Math.exp((-7 * t) / long);
  }
  knock(data, frequency * 1.6, 1.5, 0.35, 0.006);
  return fade(norm(data, 0.7));
}

/** A leather whip: a rush of air, then the crack. */
export function whip(): Mono {
  const data = silence(0.5);
  const air = new Filter(700, 1.4);
  const end = count(0.17);
  for (let i = 0; i < end; i++) {
    const u = i / end;
    if (i % 32 === 0) air.set(500 + 3800 * u * u);
    data[i] = air.band(noise()) * u ** 2.4 * 0.35;
  }
  add(data, puff({ frequency: 3300, q: 0.6, long: 0.07 }), end);
  return fade(norm(data, 0.8));
}

/** A watch. The tick is higher than the tock. */
export function tick(isTock: boolean): Mono {
  const data = norm(block(isTock ? 1650 : 2350, { long: 0.018, second: 2.7 }));
  return norm(add(data, puff({ frequency: 6500, q: 1, long: 0.008 }), 0, 0.5), 0.6);
}

/** A ride cymbal: the stick, then a wash. Its tones are others in every take, so none of them becomes a whistle. */
export function wash(): Mono {
  const data = silence(0.36);
  const [floor, air] = [new Filter(5000, 0.7), new Filter(9500, 0.6)];
  const tones = Array.from({ length: 10 }, () => ({ wave: new Wave(random()), hz: 2900 + random() * 7000 }));
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    let ring = 0;
    for (const { wave, hz } of tones) ring += wave.pulse(hz, 0.5);
    const hiss = noise();
    data[i] = floor.high(ring * 0.045 + hiss * 0.8) * (0.55 * Math.exp(-t * 9) + 0.75 * Math.exp(-t * 95)) + air.high(hiss) * 0.4 * Math.exp(-t * 14);
  }
  return norm(fade(data, 0.05), 0.8);
}

/** A large drum with a tone. Low ones are those that two people carry through a village. */
export function tom(key: number, long = 0.28): Mono {
  const data = silence(long * 1.3);
  const skin = new Filter(2400, 0.7);
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    phase += (hertz(key) * (1 + 0.5 * Math.exp(-t * 32))) / RATE;
    data[i] = (Math.sin(TAU * phase) + 0.28 * Math.sin(TAU * phase * 1.59) * Math.exp(-t * 20)) * Math.exp((-4.6 * t) / long) + skin.band(noise()) * 0.7 * Math.exp(-t * 120);
  }
  return norm(fade(shape(data, 2), 0.02), 0.9);
}

/** Two pieces of hard wood. In a theatre, they tell everybody that it begins. */
export function clappers(): Mono {
  const data = silence(0.22);
  const modes = [[1180, 1, 60], [2410, 0.75, 85], [3520, 0.5, 110], [5230, 0.28, 160]];
  const edge = new Filter(4200, 0.8);
  const start = random() * 0.02;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    for (const [hz, gain, fall] of modes) data[i] += Math.sin(TAU * hz * (1 + start) * t) * gain * Math.exp(-t * fall);
    data[i] += edge.band(noise()) * 1.8 * Math.exp(-t * 420);
  }
  return norm(fade(data, 0.02), 0.85);
}

/** A small drum on the shoulder. The hand pulls its cords, so its tone goes up: pon. */
export function pon(key: number): Mono {
  const data = silence(0.42);
  const skin = new Filter(1300, 0.9);
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    phase += (hertz(key) * (0.8 + 0.27 * (1 - Math.exp(-t * 26)))) / RATE;
    data[i] = (Math.sin(TAU * phase) + 0.3 * Math.sin(TAU * phase * 1.52) * Math.exp(-t * 24)) * Math.exp(-t * 10) * Math.min(1, t / 0.002) + skin.band(noise()) * 0.8 * Math.exp(-t * 150);
  }
  return norm(fade(data, 0.04), 0.85);
}

/** One slice of a drum break: a drum, the hat that was hit with it, and the small room around both. A higher pitch means that it runs faster. */
export function slice(kind: 'kick' | 'snare' | 'ghost', pitch = 1): Mono {
  const data = silence((kind === 'ghost' ? 0.13 : 0.3) / pitch ** 0.5);
  add(data, kind === 'kick' ? kick({ deep: 56 * pitch, long: 0.19 / pitch, click: 0.9, fall: 3.4 }) : snare({ tune: 208 * pitch, long: (kind === 'ghost' ? 0.06 : 0.16) / pitch, crack: 1.1, bright: 9500, wires: 1.25 }));
  add(data, hat(0.05), 0, kind === 'kick' ? 0.2 : 0.3);
  const room = filter(filter(data.slice(), 'low', 3400), 'high', 260);
  [0.011, 0.019, 0.031, 0.044].forEach((at, i) => add(data, room, count(at), 0.3 - i * 0.05));
  return norm(fade(filter(crush(shape(data, 2.3), 27000, 10), 'low', 12500), 0.02), 0.92);
}

/** The floor shakes, and then the whole hall answers. */
export function impact(long = 1.5): Stereo {
  return norm(wide(long, (data, side) => {
    const [dust, air] = [new Filter(230, 0.8), new Filter(1500 + side * 300, 0.6)];
    let phase = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      phase += (34 + 74 * Math.exp(-t * 13)) / RATE;
      const n = noise();
      data[i] = Math.tanh(Math.sin(TAU * phase) * 1.8) * Math.exp(-t * 3.1) + dust.band(n) * 1.5 * Math.exp(-t * 7) + air.band(n) * 0.22 * Math.exp(-t * 4.5);
    }
    fade(data, 0.08);
  }), 0.9);
}
