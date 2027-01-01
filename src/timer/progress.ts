import { dayOf } from '../train/review';
import { placeOf, trimmedMean } from './stats';

/** Numbers over time, for the statistics. */

export const meanValue = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Mean of the last `size` values at every position, or of all so far while there are fewer. Null before the first one. */
export function rollingMean(values: (number | null)[], size: number): (number | null)[] {
  const result: (number | null)[] = [];
  const window: number[] = [];
  let sum = 0;
  for (const value of values) {
    if (value !== null && Number.isFinite(value)) {
      window.push(value);
      sum += value;
      if (window.length > size) sum -= window.shift()!;
    }
    result.push(window.length ? sum / window.length : null);
  }
  return result;
}

/** How many values a mean takes, depending on the amount of data. */
export const windowFor = (count: number): number => (count >= 1000 ? 100 : count >= 60 ? 12 : 5);

/**
 * The same as cubing timers count it: as soon as there are enough values, the best and the worst 5% are left out. So the
 * end of the curve is the average that is next to it.
 */
export function rollingOfficial(values: (number | null)[], size: number): (number | null)[] {
  const window: number[] = [];
  // From one value to the next, only one leaves and one comes, so nothing has to be sorted again.
  const sorted: number[] = [];
  return values.map((value) => {
    if (value !== null && Number.isFinite(value)) {
      window.push(value);
      sorted.splice(placeOf(sorted, value), 0, value);
      if (window.length > size) sorted.splice(placeOf(sorted, window.shift()!), 1);
    }
    if (window.length === 0) return null;
    return window.length < size ? meanValue(window) : trimmedMean(sorted);
  });
}

/** What to call the mean of the last `size` out of `count` values. */
export const meanName = (count: number, size: number): string => (count < size ? 'mean so far' : `mean of ${size}`);
/** The same for averages. */
export const averageName = (count: number, size: number): string => (count < size ? 'average so far' : `average of ${size}`);

export interface Bin {
  from: number;
  to: number;
  count: number;
}

/** Counts values in equally wide bins with round limits. The more values, the finer the bins. */
export function histogram(values: number[]): Bin[] {
  if (values.length === 0) return [];
  const maxBins = Math.min(18, Math.max(5, Math.ceil(2 * Math.sqrt(values.length))));
  const low = values.reduce((a, b) => Math.min(a, b));
  const high = values.reduce((a, b) => Math.max(a, b));
  const sizes = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 30_000, 60_000, 120_000, 300_000, 600_000];
  const count = (size: number) => Math.floor(high / size) - Math.floor(low / size) + 1;
  let size = sizes.find((candidate) => count(candidate) <= maxBins) ?? 3_600_000;
  while (count(size) > maxBins) size *= 2;
  const first = Math.floor(low / size);
  const bins = Array.from({ length: count(size) }, (_, i) => ({ from: (first + i) * size, to: (first + i + 1) * size, count: 0 }));
  for (const value of values) bins[Math.floor(value / size) - first].count++;
  return bins;
}

export interface Period {
  /** Local midnight at its start. */
  start: Date;
  /** Whether it is a week rather than a day. */
  isWeek: boolean;
}

/** There were no smart cubes before. */
const EARLIEST = Date.UTC(2015, 0, 1);

/** Splits items into days, or weeks for longer times, without leaving out empty ones. */
export function byPeriod<T extends { date: string }>(all: T[], now: Date, maxDays = 45): (Period & { items: T[] })[] {
  // A computer whose clock was wrong for a day would otherwise add thousands of empty weeks.
  const latest = now.getTime() + 2 * 86_400_000;
  const items = all.filter(({ date }) => Date.parse(date) >= EARLIEST && Date.parse(date) <= latest);
  if (all.length === 0) return [];
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const next = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  let start = midnight(items.length ? new Date(items[0].date) : now);
  // With the end of summer time, one of the days has an hour more.
  const isWeek = Math.round((midnight(now).getTime() - start.getTime()) / 86_400_000) > maxDays;
  // Weeks start on Monday.
  if (isWeek) start = next(start, -((start.getDay() + 6) % 7));

  const periods: (Period & { items: T[] })[] = [];
  let index = 0;
  for (let day = start; day <= now || index < items.length; day = next(day, isWeek ? 7 : 1)) {
    const end = next(day, isWeek ? 7 : 1);
    const inside: T[] = [];
    while (index < items.length && new Date(items[index].date) < end) inside.push(items[index++]);
    periods.push({ start: day, isWeek, items: inside });
  }
  return periods;
}

/** Days in a row with practice, up to today or yesterday. Days begin at the same hour as for reviews. */
export function streak(dates: string[], now: Date): number {
  const days = new Set(dates.map((date) => dayOf(Date.parse(date))));
  const today = dayOf(now.getTime());
  const last = days.has(today) ? today : today - 1;
  let count = 0;
  while (days.has(last - count)) count++;
  return count;
}
