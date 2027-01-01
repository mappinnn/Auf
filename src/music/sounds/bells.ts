import { count, fade, hertz, knock, norm, random, RATE, release, shape, silence, TAU, wide, type Mono, type Stereo } from './basics';

/** Its height above the key, how loud it is, and how many seconds it rings. */
type Tone = [ratio: number, gain: number, ring: number];

/** Whatever rings after it was hit is a sum of tones that die away one after the other. */
function ringing(key: number, seconds: number, tones: Tone[], volume: number): Mono {
  const f = hertz(key);
  const data = silence(seconds);
  for (const [ratio, gain, ring] of tones) {
    if (f * ratio > 17000) continue;
    const step = (TAU * f * ratio) / RATE;
    const start = random() * TAU * 0.1;
    for (let i = 0; i < data.length; i++) data[i] += Math.sin(step * i + start) * gain * Math.exp((-6.9 * i) / (ring * RATE));
  }
  const attack = count(0.001);
  for (let i = 0; i < attack; i++) data[i] *= i / attack;
  return fade(norm(data, volume), 0.02);
}

export function marimba(key: number, volume = 0.8): Mono {
  const data = ringing(key, 0.9, [[1, 1, 0.8], [3.93, 0.3, 0.14], [9.4, 0.08, 0.05]], 0.8);
  return norm(knock(data, 700, 1, 0.2, 0.012), volume);
}

/** A long tube that is hit with a wooden hammer. */
export function bell(key: number): Mono {
  const tones: Tone[] = [[0.5, 0.25, 4.5], [1, 0.75, 4], [1.5, 0.5, 3.2], [2, 0.7, 3.4], [2.52, 0.3, 2], [3.01, 0.32, 1.8], [4.2, 0.26, 1.1], [5.43, 0.16, 0.7], [6.8, 0.1, 0.4]];
  return norm(knock(ringing(key, 4.2, tones, 0.8), 2400, 0.8, 0.2, 0.012), 0.8);
}

export function musicBox(key: number, volume = 0.8): Mono {
  const data = ringing(key, 1.6, [[1, 1, 1.5], [2.02, 0.12, 0.6], [6.24, 0.2, 0.22], [9.1, 0.06, 0.1]], 0.8);
  return norm(knock(data, 5200, 1, 0.12, 0.006), volume);
}

export function anvil(): Mono {
  const data = ringing(83, 1.3, [[1, 1, 0.9], [1.53, 0.7, 0.8], [2.71, 0.6, 0.5], [4.13, 0.5, 0.35], [6.9, 0.3, 0.15]], 0.7);
  return norm(knock(data, 4300, 0.8, 0.5, 0.01), 0.7);
}

export function timpani(key: number, long: number): Mono {
  const f = hertz(key);
  const data = silence(1.7);
  const tones: Tone[] = [[1, 1, 1.9], [1.5, 0.62, 1.5], [1.98, 0.42, 1.1], [2.44, 0.26, 0.8], [2.9, 0.15, 0.5], [0.85, 0.35, 0.25]];
  for (const [ratio, gain, ring] of tones) {
    let phase = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      phase += (f * ratio * (1 + 0.025 * Math.exp(-t * 30))) / RATE;
      data[i] += Math.sin(TAU * phase) * gain * Math.exp((-6.9 * t) / ring);
    }
  }
  norm(data, 0.8);
  knock(data, 420, 0.8, 0.64, 0.03);
  knock(data, 1500, 0.8, 0.12, 0.012);
  release(data, long, 0.5);
  return fade(norm(shape(data, 1.3), 0.8));
}

/** Two thin metal rods, one for each ear. They aren't quite in tune with each other. */
export function chime(key: number, long: number, { wrong = 0.28 } = {}): Stereo {
  const tones = [[1, 1, 3.2], [2.01, 0.42, 5], [4.17, 0.4, 9], [6.9, 0.28, 18], [11.3, 0.12, 34]];
  return norm(wide(long + 0.5, (data, side) => {
    for (const [ratio, gain, fall] of tones) {
      const step = (TAU * hertz(key + (side ? wrong / 2 : -wrong / 2)) * ratio) / RATE;
      for (let i = 0; i < data.length; i++) {
        const t = i / RATE;
        data[i] += Math.sin(step * i) * gain * Math.exp(-t * fall) * Math.min(1, t / 0.0012) * (t < long ? 1 : Math.exp(-(t - long) * 9));
      }
    }
    fade(data, 0.03);
  }), 0.85);
}

/** Small bells that shine for a moment. */
export function shine(key: number, long = 0.25): Mono {
  const data = silence(long + 0.12);
  const f = hertz(key);
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    data[i] = (Math.sin(TAU * f * t + 1.6 * Math.exp(-t * 18) * Math.sin(TAU * f * 3 * t)) + 0.35 * Math.sin(TAU * f * 2.01 * t) * Math.exp(-t * 9)) * Math.exp(-t * 7) * Math.min(1, t / 0.0015);
  }
  return norm(fade(data, 0.03), 0.8);
}

/** The bell at a railway crossing. */
export function crossing(key: number): Mono {
  const data = silence(0.5);
  const f = hertz(key);
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    data[i] = (Math.sin(TAU * f * t + 1.1 * Math.exp(-t * 9) * Math.sin(TAU * f * 1.41 * t)) + 0.4 * Math.sin(TAU * f * 2.63 * t) * Math.exp(-t * 14)) * Math.exp(-t * 7.5) * Math.min(1, t / 0.002);
  }
  return norm(fade(data, 0.05), 0.8);
}
