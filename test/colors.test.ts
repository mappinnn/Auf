import { describe, expect, it } from 'vitest';
import { CLEAR_COLORS, USUAL_COLORS } from '../src/view/colors';

/** What is left of red, green and blue light without one kind of cones (Machado and others, 2009). */
const SIGHT: Record<string, number[][]> = {
  'without red cones': [[0.1523, 1.0526, -0.2049], [0.1145, 0.7863, 0.0992], [-0.0039, -0.0481, 1.052]],
  'without green cones': [[0.3673, 0.8606, -0.228], [0.2801, 0.6725, 0.0474], [-0.0118, 0.0429, 0.9689]],
  'without blue cones': [[1.2555, -0.0767, -0.1788], [-0.0784, 0.9308, 0.1476], [0.0047, 0.6914, 0.3039]],
};

type Three = [number, number, number];
const light = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as Three;
const seen = (rgb: Three, sight: number[][]) => sight.map((row) => Math.min(1, Math.max(0, row.reduce((sum, part, i) => sum + part * rgb[i], 0)))) as Three;
/** Brightness, and how far a colour is from grey in two directions. */
function lab([r, g, b]: Three): Three {
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), f(0.2126 * r + 0.7152 * g + 0.0722 * b), f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** How different the two sides look that are hardest to tell apart. */
function closest(colors: Record<string, string>, sight: number[][]): number {
  const all = Object.values(colors).map((hex) => lab(seen(light(hex), sight)));
  return Math.min(...all.flatMap((one, i) => all.slice(i + 1).map((other) => Math.hypot(...one.map((value, n) => value - other[n])))));
}

describe('the colours of the colour blind mode', () => {
  it.each(Object.entries(SIGHT))('can be told apart %s', (_, sight) => {
    expect(closest(CLEAR_COLORS, sight)).toBeGreaterThan(24);
  });

  it('are better than the usual ones for those who have trouble with red and green', () => {
    for (const sight of Object.values(SIGHT).slice(0, 2)) expect(closest(CLEAR_COLORS, sight)).toBeGreaterThan(1.25 * closest(USUAL_COLORS, sight));
  });
});
