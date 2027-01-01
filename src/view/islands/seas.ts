import * as THREE from 'three';

/** What the sea looks like. Every solve has another one, and they flow into each other. */
interface Mood {
  name: string;
  deep: string;
  /** Where light comes through a wave. */
  shallow: string;
  /** The sky, as it is mirrored: right above, and far away. */
  sky: string;
  far: string;
  /** How rough it is. */
  waves: number;
  /** How bright the net of light is that the waves throw on the ground. */
  net: number;
  /** How much of the sky is seen in it from the side. */
  glance: number;
}

/** Clear water with a lot of light in it takes turns with soft water in the morning. Two in a row never look alike. */
const CLEAR = { net: 0.75, glance: 0.42 };
const SOFT = { net: 0.6, glance: 0.5 };
const MOODS: Mood[] = [
  { name: 'Lagoon', deep: '#0091ad', shallow: '#62f0e0', sky: '#22b4cc', far: '#a4f0ee', waves: 1, ...CLEAR },
  { name: 'Morning', deep: '#3f8be0', shallow: '#c2e4ff', sky: '#78b4f2', far: '#e2f2ff', waves: 0.9, ...SOFT },
  { name: 'Palm bay', deep: '#00a08e', shallow: '#94f8d2', sky: '#34c0ae', far: '#c0f8e4', waves: 0.9, ...CLEAR },
  { name: 'Lilac', deep: '#7c78e2', shallow: '#d6d2ff', sky: '#a29ff0', far: '#ecebff', waves: 0.85, ...SOFT },
  { name: 'Reef', deep: '#0f74cc', shallow: '#74d8ff', sky: '#3a9ce4', far: '#b4e6ff', waves: 1.1, ...CLEAR },
  { name: 'Rose', deep: '#d97aa8', shallow: '#ffd2e4', sky: '#eba2c4', far: '#ffeaf3', waves: 0.8, ...SOFT },
];

/** Colours of the water itself. */
export const WATERS = ['deep', 'shallow', 'sky', 'far'] as const;
const NUMBERS = ['waves', 'net', 'glance'] as const;
/**
 * What lies on the water and isn't a turn has the colour of the sea, only stronger or paler: how much of its strength is
 * left, and how bright it is.
 */
const TINTS = {
  /** Beats without a turn, and islands. */
  stone: [0.45, 0.55],
  /** Its edge. */
  line: [0.8, 0.92],
  /** An island that is lit. */
  pearl: [0.7, 0.95],
  /** What holds the turns of a trigger together. */
  ribbon: [0.7, 0.3],
  /** The back of a blind tile. */
  night: [0.7, 0.11],
} as const;

type Colors = Record<(typeof WATERS)[number] | keyof typeof TINTS, THREE.Color>;
export type Sea = Colors & Record<(typeof NUMBERS)[number], number>;

function paint(mood: Mood): Sea {
  const colors = Object.fromEntries(WATERS.map((name) => [name, new THREE.Color(mood[name])])) as Colors;
  const { h, s } = colors.deep.clone().lerp(colors.shallow, 0.4).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  for (const [name, [strength, light]] of Object.entries(TINTS)) colors[name as keyof typeof TINTS] = new THREE.Color().setHSL(h, s * strength, light, THREE.SRGBColorSpace);
  const { waves, net, glance } = mood;
  return { ...colors, waves, net, glance };
}

export const SEAS = MOODS.map(paint);
const COLORS = [...WATERS, ...(Object.keys(TINTS) as (keyof typeof TINTS)[])];

/** A sea of its own that can change. */
export const seaLike = (sea: Sea): Sea => ({ ...sea, ...(Object.fromEntries(COLORS.map((name) => [name, sea[name].clone()])) as Colors) });

/** Gets some of the way to another sea, from 0 to 1. */
export function flow(sea: Sea, goal: Sea, part: number): void {
  for (const name of COLORS) sea[name].lerp(goal[name], part);
  for (const name of NUMBERS) sea[name] += (goal[name] - sea[name]) * part;
}
