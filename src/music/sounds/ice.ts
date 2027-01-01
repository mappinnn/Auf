import { count, fade, Filter, filter, noise, norm, random, RATE, shape, silence, TAU, type Mono } from './basics';

/** Hits something hard. Every part of it rings at its own height. */
function ring(data: Mono, parts: [frequency: number, seconds: number, gain: number][], at = 0): Mono {
  for (const [frequency, seconds, gain] of parts) {
    const start = random() * 0.4;
    for (let i = count(at); i < data.length; i++) {
      const t = i / RATE - at;
      data[i] += Math.sin(TAU * frequency * t + start) * gain * Math.exp((-6.9 * t) / seconds) * Math.min(1, t / 0.0006);
    }
  }
  return data;
}

/** The moment of a hit. */
function click(data: Mono, frequency: number, q: number, gain: number, seconds: number, at = 0): Mono {
  const one = new Filter(frequency, q);
  const from = count(at);
  for (let i = from; i < data.length && i < from + count(seconds * 4); i++) data[i] += one.band(noise()) * gain * Math.exp(-(i - from) / RATE / seconds);
  return data;
}

/** On a frozen lake, the high tones of a crack travel faster than the low ones. Far away it sounds like a laser gun. */
export function pew(long = 0.5, { top = 7200, low = 170, bend = 0.03 } = {}): Mono {
  const data = silence(long);
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    phase += (low + (top - low) / (1 + t / bend) ** 1.9) / RATE;
    data[i] = (Math.sin(TAU * phase) + 0.25 * Math.sin(TAU * phase * 2.02)) * Math.min(1, t / 0.0008) * Math.exp((-4.6 * t) / long);
  }
  return norm(fade(data, 0.02), 0.85);
}

/** Ice breaks right below your foot. */
export function crack(size = 1): Mono {
  const data = silence(0.3 * size + 0.12);
  for (let at = 0, k = 0; k < 4 + 5 * size; k++) {
    click(data, 2300 + random() * 4200, 2.5, (1 - k * 0.07) * (k ? 0.75 : 1.4), 0.0012 + random() * 0.0025, at);
    at += 0.004 + random() ** 2 * 0.045 * size;
  }
  ring(data, [[118, 0.16, 0.85], [214, 0.09, 0.55]]);
  return norm(fade(shape(filter(data, 'high', 70), 1.7), 0.03), 0.9);
}
