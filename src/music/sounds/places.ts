import { count, fade, Filter, noise, norm, random, RATE, silence, TAU, WHOLE, wide, type Mono, type Share, type Stereo } from './basics';

// Places go on for many bars. Each piece knows where it belongs, so nobody hears where one ends.

/** Rain on leaves and stones. */
export function rain(long: number): Stereo {
  return wide(long, (data, side) => {
    const [floor, top] = [new Filter(1500, 0.6), new Filter(7800, 0.7)];
    for (let i = 0; i < data.length; i++) data[i] = top.low(floor.high(noise())) * 0.1;
    for (let k = 0; k < long * 46; k++) {
      const [from, f, size, fall] = [count(random() * long), 900 + 3600 * random() ** 1.6, 0.05 + 0.24 * random() ** 3, 90 + random() * 220];
      for (let i = 0; i < 900 && from + i < data.length; i++) data[from + i] += Math.sin((TAU * f * (1 + i * 0.00012) * i) / RATE + side) * size * Math.exp((-fall * i) / RATE) * Math.min(1, i / 20);
    }
  });
}

/** Wheels, a long way below the seats. */
export function rolling(long: number, share: Share = WHOLE): Stereo {
  const before = (share[0] * long) / (share[1] - share[0]);
  return wide(long, (data, side) => {
    const [low, floor, body, steel] = [new Filter(190, 0.7), new Filter(66, 0.7), new Filter(330, 1.6), new Filter(2400, 1.4)];
    for (let i = 0; i < data.length; i++) {
      const n = noise();
      const sway = 0.75 + 0.25 * Math.sin(TAU * (before + i / RATE) + side);
      data[i] = (floor.high(low.low(n)) * 1.5 + body.band(n) * 0.3 + steel.band(n) * 0.035) * sway * 0.5;
    }
  });
}

/** The fan of a computer, when nothing else can be heard any more. */
export function fan(long: number, share: Share = WHOLE): Stereo {
  const before = (share[0] * long) / (share[1] - share[0]);
  return wide(long, (data, side) => {
    const [body, blades, top] = [new Filter(210, 0.8), new Filter(520, 1.4), new Filter(1300, 0.7)];
    for (let i = 0; i < data.length; i++) {
      const n = noise();
      data[i] = top.low(body.low(n) * 0.5 + blades.band(n) * 0.28) * (0.85 + 0.15 * Math.sin(TAU * 0.3 * (before + i / RATE) + side)) * 0.5;
    }
  });
}

/** A key of a keyboard, late at night. */
export function typing(): Mono {
  const data = silence(0.05);
  const [cap, plate] = [new Filter(2300 + random() * 900, 2), new Filter(620 + random() * 160, 2.5)];
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    const n = noise() * (Math.exp(-t * 330) + (t > 0.017 ? 0.35 * Math.exp(-(t - 0.017) * 420) : 0));
    data[i] = cap.band(n) * 1.6 + plate.band(n) * 1.3;
  }
  return norm(fade(data, 0.008), 0.8);
}
