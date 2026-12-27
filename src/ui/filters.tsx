import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import type { Period } from '../timer/progress';
import { isDemo, place } from '../data/store';
import { calendarDay } from './clock';
import { Picker } from './parts';
import { goTo, type Page } from './route';
import { shortDate } from './text';

/** What the pages about the progress have in common. */

type Range = 'all' | '90' | '30' | '7';

/** The time that all of them are about. */
export const range = signal<Range>('all');

export function RangePicker() {
  return (
    <Picker
      label="Time"
      value={range.value}
      options={[['all', 'All time'], ['90', '90 days'], ['30', '30 days'], ['7', '7 days']]}
      onChange={(value) => void (range.value = value)}
    />
  );
}

export function inRange<T extends { date: string }>(list: T[]): T[] {
  const days = range.value;
  if (days === 'all') return list;
  const now = new Date(calendarDay.value);
  // Whole days: "7 days" is today and the six days before.
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - Number(days) + 1);
  return list.filter((item) => new Date(item.date) >= start);
}

export const periodName = ({ start, isWeek }: Period) => (isWeek ? `Week of ${shortDate(start)}` : shortDate(start));
export const periodInText = (period: Period) => periodName(period).replace('Week', 'week');
/** The last day or week with anything in it. */
export const latestPeriod = (periods: { items: unknown[] }[]) => periods.findLastIndex(({ items }) => items.length > 0);

/** Instead of numbers that don't exist yet. */
export function Nothing({ to, action, children }: { to?: Page; action?: string; children: ComponentChildren }) {
  return (
    <section class="panel nothing">
      <p>{children}</p>
      {to && (
        <button type="button" class="primary" onClick={() => goTo(to)}>
          {action}
        </button>
      )}
    </section>
  );
}

/** Whose results these are, if they aren't those of the user. */
export function WhoseResults() {
  if (isDemo.value) return <p class="muted aside-note">You're using the demo cube. Its results and settings aren't saved, and your own are back when you disconnect it.</p>;
  if (place.value === 'guest') return <p class="muted aside-note">These are only the results of your guest. Your own are back when you are.</p>;
  return null;
}
