import { add, bothSides, count, fade, hertz, layer, norm, RATE, silence, TAU, type Mono, type Stereo } from './sounds/basics';
import { brightRoom } from './sounds/rooms';
import { glass } from './sounds/synths';

/** Short sounds for what happens in the app, all of them like glass. Their notes fit together in any order. */

interface Bell {
  key: number;
  /** Seconds after the first one. */
  at?: number;
  long?: number;
  volume?: number;
  /** From -1 on the left to 1 on the right. */
  side?: number;
  /** How the glass is made: a whole ratio rings clean, one in between sounds cracked. */
  ratio?: number;
  depth?: number;
  decay?: number;
}

function bells(list: Bell[]): Stereo {
  const all = list.map(({ key, at = 0, long = 0.1, volume = 1, side = 0, ratio = 3, depth = 1.5, decay = 9 }) => ({ from: count(at), sound: glass(key, long, { ratio, depth, decay }), volume, side }));
  const seconds = Math.max(...all.map(({ from, sound }) => from + sound.length)) / RATE;
  const mix = (way: number) => all.reduce((sum, { from, sound, volume, side }) => add(sum, sound, from, volume * (1 - 0.6 * Math.max(0, side * way))), silence(seconds));
  return [mix(1), mix(-1)];
}

/** One after the other, from the left to the right. */
const run = (keys: number[], gap: number, how: Omit<Bell, 'key'> = {}): Bell[] => keys.map((key, i) => ({ ...how, key, at: (how.at ?? 0) + i * gap, side: (i / (keys.length - 1) - 0.5) * 0.8 }));
const chord = (keys: number[], how: Omit<Bell, 'key'>): Bell[] => keys.map((key) => ({ ...how, key }));

/** A drop that falls into water. */
function drop(key: number, long: number): Mono {
  const data = silence(long + 0.05);
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    phase += (TAU * hertz(key) * (0.52 + 0.48 * Math.min(1, t / 0.016) ** 0.7)) / RATE;
    const x = Math.sin(phase) + 0.28 * Math.sin(phase * 2) * Math.exp(-t * 50) + 0.12 * Math.sin(phase * 3);
    data[i] = x * Math.min(1, t / 0.0015) * Math.exp((-t * 3.4) / long);
  }
  return norm(fade(data, 0.01), 0.8);
}

const peakOf = (sound: Stereo) => sound.reduce((most, side) => side.reduce((peak, x) => Math.max(peak, Math.abs(x)), most), 0);

/** Puts a sound into a room that rings for so many seconds. */
function inRoom(sound: Stereo, gain: number, seconds: number): Stereo {
  const room = brightRoom(seconds);
  const long = sound[0].length + room.length;
  const answer: Stereo = [new Float32Array(long), new Float32Array(long)];
  room.play(sound, answer);
  const much = (gain * peakOf(sound)) / peakOf(answer);
  return bothSides(answer).map((side, i) => fade(add(side.map((x) => x * much), sound[i]), 0.05)) as Stereo;
}

/** How each one is made, and its loudest moment. That way all of them sound equally loud, as far as they should. */
const EFFECTS = {
  /** A new best time: up the stairs, and light at the top. */
  best: [0.44, () => inRoom(bells([
    ...run([62, 66, 69, 74, 78, 81, 86, 90], 0.07, { long: 0.3, decay: 5 }).map((bell, i) => ({ ...bell, volume: 0.6 + i * 0.05 })),
    ...chord([66, 69, 74, 78, 86], { at: 0.62, long: 1, decay: 2.4, volume: 0.55 }),
    ...run([93, 98, 90, 95], 0.09, { at: 0.74, ratio: 2, volume: 0.25 }),
  ]), 0.4, 1.5)],
  solved: [0.24, () => inRoom(bells([{ key: 74 }, { key: 81, at: 0.08, long: 0.3, decay: 5 }]), 0.25, 0.7)],
  /** Low and soft, so that nobody is scared. */
  missed: [0.28, () => inRoom(bells([{ key: 62, ratio: 1, depth: 0.8 }, { key: 57, at: 0.12, long: 0.25, ratio: 1, depth: 0.8, decay: 6 }]), 0.2, 0.7)],
  /** 3, 2, 1. */
  count: [0.18, () => inRoom(bells([{ key: 69, long: 0.12, ratio: 2 }]), 0.2, 0.5)],
  go: [0.26, () => inRoom(bells(chord([62, 69, 74, 81], { long: 0.4, decay: 4, volume: 0.7 })), 0.3, 0.7)],
  /** A row of right turns or cases breaks. */
  broken: [0.22, () => bells(run([74, 69, 65, 59], 0.05, { ratio: 1.41, depth: 2, decay: 13 }))],
  /** The time is up. */
  over: [0.3, () => inRoom(bells([{ key: 50, long: 1, ratio: 1.41, depth: 3, decay: 2.6 }, { key: 62, long: 0.8, decay: 3, volume: 0.7 }, { key: 69, long: 0.6, decay: 4, volume: 0.5 }]), 0.35, 1.2)],
  /** Not on the beat. */
  slip: [0.32, () => layer(drop(57, 0.1), glass(63, 0.1, { ratio: 1.41, depth: 3, decay: 14 }), 0.8)],
  /** The cube is gone. */
  lost: [0.31, () => inRoom(bells(run([74, 69, 62], 0.11, { long: 0.2, ratio: 1, depth: 0.7, decay: 6 })), 0.3, 0.7)],
} satisfies Record<string, [peak: number, make: () => Stereo]>;

export type Effect = keyof typeof EFFECTS;
export const EFFECT_NAMES = Object.keys(EFFECTS) as Effect[];

export function makeEffect(effect: Effect): Stereo {
  const [peak, make] = EFFECTS[effect];
  return norm(make(), peak);
}
