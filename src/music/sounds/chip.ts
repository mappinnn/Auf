import { fade, filter, hertz, norm, RATE, silence, TAU, type Mono, type Stereo } from './basics';

/** The sound chip of an old game console could change something once for every picture on the screen. */
const FRAME = 1 / 60;
/** It knew 16 steps of loudness. */
const LEVELS = 15;
/** Every value is the middle of so many, because the edges would scratch otherwise. */
const FINE = 4;
const levelOf = (volume: number, decay: number, t: number) => Math.round(LEVELS * volume * Math.exp(-Math.floor(t / FRAME) * FRAME * decay)) / LEVELS;

interface Pulse {
  volume?: number;
  /** The part of the wave that is up. */
  width?: number;
  decay?: number;
  vibrato?: number;
}

/** More than one key is played one after the other, a frame each, because the chip can't do chords. */
export function pulse(keys: number | number[], long: number, { volume = 0.8, width = 0.25, decay = 0, vibrato = 0 }: Pulse = {}): Mono {
  const data = silence(long + 0.002);
  const list = [keys].flat();
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    const key = list[Math.floor(t / FRAME) % list.length] + (vibrato && t > 0.15 ? Math.sin(TAU * 6 * t) * vibrato : 0);
    const step = hertz(key) / RATE / FINE;
    let x = 0;
    for (let k = 0; k < FINE; k++) {
      phase = (phase + step) % 1;
      x += phase < width ? 1 : -1;
    }
    data[i] = (x / FINE) * levelOf(volume, decay, t) * 0.5;
  }
  return fade(data, 0.002);
}

/** A triangle with 16 steps up and 16 steps down. */
export function triangle(key: number, long: number, { volume = 0.8, sweep = 0 } = {}): Mono {
  const data = silence(long + 0.002);
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const step = hertz(key + (sweep * i) / RATE) / RATE / FINE;
    let x = 0;
    for (let k = 0; k < FINE; k++) {
      phase = (phase + step) % 1;
      const place = Math.floor(phase * 32);
      x += (place < 16 ? place : 31 - place) / 7.5 - 1;
    }
    data[i] = (x / FINE) * volume;
  }
  return fade(data, 0.002);
}

/** A register that shifts its bits so quickly that it sounds like noise. */
export function chipNoise(long: number, rate: number, decay: number): Mono {
  const data = silence(long);
  let register = 1;
  let phase = 0;
  let x = 0;
  for (let i = 0; i < data.length; i++) {
    for (phase += rate / RATE; phase >= 1; phase--) {
      const bit = (register ^ (register >> 1)) & 1;
      register = (register >> 1) | (bit << 14);
      x = register & 1 ? 1 : -1;
    }
    data[i] = x * levelOf(0.8, decay, i / RATE) * 0.5;
  }
  return fade(data, 0.002);
}

/** The chip could play recordings, too, but only coarse ones. */
export function crush(data: Mono, rate: number, bits: number): Mono {
  const steps = 2 ** (bits - 1);
  let phase = 1;
  let x = 0;
  return data.map((value) => {
    phase += rate / RATE;
    if (phase >= 1) {
      phase -= 1;
      x = Math.round(value * steps) / steps;
    }
    return x;
  });
}

/** Whatever goes through an old sampler comes out a little coarser, and much nicer. */
export function sampled([left, right]: Stereo, { rate, bits, top }: { rate: number; bits: number; top: number }): Stereo {
  const work = (side: Mono) => filter(filter(crush(side, rate, bits), 'low', top, 0.7), 'low', top * 1.2, 0.6);
  return norm([work(left), work(right)], 0.85);
}
