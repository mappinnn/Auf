import { clamp, count, fade, Filter, hertz, noise, norm, random, RATE, silence, TAU, type Stereo } from './basics';

/** A grand piano. Every tone has two strings: one that speaks at once, and one that goes on singing. */
export function grand(keys: number[], long: number, { touch = 0.7, tail = 0.22 } = {}): Stereo {
  const seconds = long + tail;
  const sound: Stereo = [silence(seconds), silence(seconds)];
  const [left, right] = sound;
  for (const key of keys) {
    const f = hertz(key);
    const stiff = 0.00028 * 2 ** ((key - 60) / 10);
    const felt = 700 + 5200 * touch ** 1.6;
    const many = Math.min(26, Math.floor(11000 / f));
    const place = clamp((key - 64) / 46, -0.55, 0.55);
    for (let k = 1; k <= many; k++) {
      const hz = k * f * Math.sqrt(1 + stiff * k * k);
      const gain = (Math.abs(Math.sin((Math.PI * k) / 7.4)) + 0.06) / (1 + (hz / felt) ** 1.6) / k ** 0.35;
      if (gain < 0.0025) continue;
      const ring = (8 * 2 ** ((52 - key) / 16)) / (1 + hz / 2400);
      const width = (random() - 0.5) * 1.7;
      const [turned, over] = [Math.cos(width), Math.sin(width)];
      for (const [cents, share, faster] of [[0, 0.74, 3.6], [0.7 + random() * 0.6, 0.4, 0.85]]) {
        const angle = (TAU * hz * 2 ** (cents / 1200)) / RATE;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const loss = Math.exp((-6.9 * faster) / (ring * RATE));
        const start = random() * 0.9;
        let re = Math.sin(start) * gain * share;
        let im = -Math.cos(start) * gain * share;
        const [a, b] = [1 - place, 1 + place];
        for (let i = 0; i < left.length; i++) {
          const x = (re * cos - im * sin) * loss;
          im = (re * sin + im * cos) * loss;
          re = x;
          left[i] += x * a;
          right[i] += (x * turned - im * over) * b;
        }
      }
    }
  }
  const from = count(long);
  const speed = count(0.0011);
  const [hammer, board, key] = [new Filter(1700, 0.9), new Filter(210, 1.1), new Filter(95, 1)];
  norm(sound, 0.8);
  for (let i = 0; i < left.length; i++) {
    const n = noise();
    const wood = (hammer.band(n) * 0.24 * touch * Math.exp((-i / RATE) * 190) + board.band(n) * 0.5 * Math.exp((-i / RATE) * 42) + key.band(n) * 0.3 * Math.exp((-i / RATE) * 24)) * (0.4 + touch);
    const loud = Math.min(1, i / speed) * (i < from ? 1 : Math.exp((-5.5 * (i - from)) / (tail * RATE)));
    left[i] = left[i] * loud + wood;
    right[i] = right[i] * loud + wood * 0.85;
  }
  fade(left, 0.02);
  fade(right, 0.02);
  return norm(sound, 0.85);
}
