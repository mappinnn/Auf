import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CLEAR_COLORS, USUAL_COLORS } from '../src/view/colors';
import { flow, SEAS, seaLike } from '../src/view/islands/seas';

/** How different two colours look: about 2 can just be told apart, 100 is black next to white. */
function apart(one: THREE.Color, other: THREE.Color): number {
  const lab = (color: THREE.Color) => {
    const [r, g, b] = color.toArray();
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const [x, y, z] = [f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), f(0.2126 * r + 0.7152 * g + 0.0722 * b), f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)];
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const [a, b] = [lab(one), lab(other)];
  return Math.hypot(...a.map((value, i) => value - b[i]));
}
/** What most of the water looks like. */
const water = ({ deep, shallow, sky }: (typeof SEAS)[number]) => deep.clone().lerp(shallow, 0.2).lerp(sky, 0.25);

const ALL_COLORS = [...Object.values(USUAL_COLORS), ...Object.values(CLEAR_COLORS)];

describe('seas', () => {
  it('never hide a tile', () => {
    for (const sea of SEAS) for (const color of ALL_COLORS) expect(apart(new THREE.Color(color), water(sea))).toBeGreaterThan(25);
  });

  it('are never followed by one that looks alike', () => {
    SEAS.forEach((sea, i) => expect(apart(water(sea), water(SEAS[(i + 1) % SEAS.length]))).toBeGreaterThan(20));
  });

  it('give the tiles without a turn a colour that no turn has', () => {
    for (const { stone, ribbon } of SEAS) for (const color of ALL_COLORS) for (const other of [stone, ribbon]) expect(apart(new THREE.Color(color), other)).toBeGreaterThan(20);
  });

  it('flow into each other without changing the next one', () => {
    const [from, to] = SEAS;
    const before = to.deep.getHex();
    const sea = seaLike(from);
    flow(sea, to, 0.5);
    expect(sea.waves).toBeCloseTo((from.waves + to.waves) / 2);
    flow(sea, to, 1);
    expect(sea.stone.getHex()).toBe(to.stone.getHex());
    expect([to.deep.getHex(), SEAS[0]]).toEqual([before, from]);
    expect(from.deep.getHex()).not.toBe(before);
  });
});
