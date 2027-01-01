import { describe, expect, it } from 'vitest';
import { curvePath, rangeOf, shortTime, type Point } from '../src/timer/curve';
import { byPeriod, histogram, meanName, meanValue, rollingMean, rollingOfficial, streak, windowFor } from '../src/timer/progress';
import { trimmedMean } from '../src/timer/stats';

const at = (day: number, hour = 12, month = 11) => ({ date: new Date(2026, month, day, hour).toISOString() });

describe('progress', () => {
  it('averages the last values, and all so far while there are fewer', () => {
    expect(rollingMean([1, 2, 3, 4], 2)).toEqual([1, 1.5, 2.5, 3.5]);
    expect(rollingMean([1, null, 3, 5], 2)).toEqual([1, 1, 2, 4]);
    expect(rollingMean([null, 4, 6], 5)).toEqual([null, 4, 5]);
    expect(rollingMean([null, null], 5)).toEqual([null, null]);
    expect([meanName(3, 5), meanName(5, 5), meanName(80, 12)]).toEqual(['mean so far', 'mean of 5', 'mean of 12']);
  });

  it('leaves out the best and the worst of the last values, like other timers', () => {
    expect(rollingOfficial([10, 20, 90, 30, 40, 50, null], 5)).toEqual([10, 15, 40, 37.5, 30, 40, 40]);
    // The same as sorting every window anew, with values that come up more than once.
    let seed = 7;
    const values = Array.from({ length: 700 }, () => ((seed = (seed * 16807) % 2147483647) % 11 === 0 ? null : 8000 + (seed % 60) * 100));
    for (const size of [5, 12, 100]) {
      const window: number[] = [];
      const slow = values.map((value) => {
        if (value !== null) window.push(value);
        const last = window.slice(-size);
        return !last.length ? null : last.length < size ? meanValue(last) : trimmedMean([...last].sort((a, b) => a - b));
      });
      expect(rollingOfficial(values, size)).toEqual(slow);
    }
  });

  it('draws a curve through every point that never leaves the range between two of them', () => {
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 200; round++) {
      const points = Array.from({ length: 2 + Math.floor(random() * 30) }, (_, i): Point => [i * 20, random() < 0.2 ? 50 : random() * 200]);
      const parts = curvePath(points).split(/[MC]/).slice(1).map((part) => part.split(' ').map(Number));
      expect(parts).toHaveLength(points.length);
      parts.forEach((part, i) => {
        // It arrives at the point itself.
        expect(Math.abs(part.at(-2)! - points[i][0])).toBeLessThanOrEqual(0.051);
        expect(Math.abs(part.at(-1)! - points[i][1])).toBeLessThanOrEqual(0.051);
        if (i === 0) return;
        const [y0, y3] = [points[i - 1][1], points[i][1]];
        const [, y1, , y2] = part;
        for (let t = 0; t <= 1; t += 0.05) {
          const y = (1 - t) ** 3 * y0 + 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3 * y3;
          expect(y).toBeGreaterThanOrEqual(Math.min(y0, y3) - 0.2);
          expect(y).toBeLessThanOrEqual(Math.max(y0, y3) + 0.2);
        }
      });
    }
    expect(curvePath([])).toBe('');
    expect(curvePath([[3, 4]])).toBe('M3.0 4.0');
    expect(curvePath(Array.from({ length: 900 }, (_, i): Point => [i, i % 7]))).not.toContain('C');
  });

  it('does not blow tiny differences up to the whole height', () => {
    expect(rangeOf([60_000, 90_000])).toEqual([60_000, 90_000]);
    const [low, high] = rangeOf([10_000, 10_010]);
    expect(high - low).toBeCloseTo(1001);
    expect((low + high) / 2).toBeCloseTo(10_005);
    expect(rangeOf([0, 0])).toEqual([-0.5, 0.5]);
  });

  it('writes the time at the end of a curve in short', () => {
    expect([950, 4720, 9949, 9950, 29_400, 59_600, 64_130, 119_700].map(shortTime)).toEqual(['1.0s', '4.7s', '9.9s', '10s', '29s', '1:00', '1:04', '2:00']);
  });

  it('counts every value in exactly one bin', () => {
    const values = [41_000, 41_999, 42_000, 45_100, 45_200, 44_500, 43_800];
    const bins = histogram(values);
    expect(bins.map(({ from, count }) => [from, count])).toEqual([[41_000, 2], [42_000, 1], [43_000, 1], [44_000, 1], [45_000, 2]]);
    expect(histogram([])).toEqual([]);
    expect(histogram([10_000, 1e13]).length).toBeLessThan(100);
    expect(histogram([12_340])).toEqual([{ from: 12_300, to: 12_400, count: 1 }]);
    const many = Array.from({ length: 400 }, (_, i) => 20_000 + i * 97);
    expect(histogram(many).reduce((sum, bin) => sum + bin.count, 0)).toBe(400);
    expect(histogram(many).length).toBeLessThanOrEqual(18);
  });

  it('keeps empty days and switches to weeks that start on Monday', () => {
    const now = new Date(2026, 11, 22, 9);
    const days = byPeriod([at(19), at(19, 23), at(21, 0)], now);
    expect(days.map(({ items }) => items.length)).toEqual([2, 0, 1, 0]);
    const weeks = byPeriod([at(1, 12, 9), at(22, 8)], now);
    expect(weeks[0].isWeek).toBe(true);
    expect(weeks.every(({ start }) => start.getDay() === 1 && start.getHours() === 0)).toBe(true);
    expect(weeks.at(-1)!.items).toHaveLength(1);
    expect(weeks.reduce((sum, { items }) => sum + items.length, 0)).toBe(2);
    // No matter on which day, and whether the clocks have changed in between.
    for (let month = 0; month < 12; month++) {
      const start = { date: new Date(2026, month, 3, 12).toISOString() };
      expect([45, 46].map((after) => byPeriod([start], new Date(2026, month, 3 + after, 9))[0].isWeek)).toEqual([false, true]);
    }
  });

  it('leaves out dates from a clock that was wrong', () => {
    const now = new Date(2026, 11, 22, 9);
    const odd = [{ date: '1970-01-01T00:00:00.000Z' }, at(21), at(22), { date: '9999-12-31T00:00:00.000Z' }];
    expect(byPeriod(odd, now).map(({ items }) => items.length)).toEqual([1, 1]);
    expect(byPeriod([odd[0], odd[3]], now).map(({ items }) => items.length)).toEqual([0]);
    expect(byPeriod([], now)).toEqual([]);
  });

  it('counts days in a row up to today or yesterday', () => {
    const now = new Date(2026, 11, 22, 9);
    expect(streak([at(22), at(21), at(20), at(18)].map(({ date }) => date), now)).toBe(3);
    expect(streak([at(21), at(20)].map(({ date }) => date), now)).toBe(2);
    expect(streak([at(20)].map(({ date }) => date), now)).toBe(0);
    // Half past midnight still belongs to the evening before, like in reviews.
    expect(streak([at(20, 23), at(22, 0)].map(({ date }) => date), now)).toBe(2);
  });

  it('smooths more, the more values there are', () => {
    expect([3, 4, 10, 60, 1000].map(windowFor)).toEqual([5, 5, 5, 12, 100]);
  });
});
