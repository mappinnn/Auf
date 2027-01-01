import type { ComponentChildren } from 'preact';
import { caseById, type SetId } from '../algs/library';
import { reviewCards } from '../data/cases';
import { deck } from '../data/deck';
import { dayOf, startOfDay } from '../train/review';
import { BarChart, ChartCard } from './charts';
import { practiceDay } from './clock';
import { queue } from './drill';

const DAYS = 14;

/** How many cases there are on each of the next days, today's new ones included. For the whole deck or one set. */
export function upcoming(set?: SetId): number[] {
  const today = practiceDay.value;
  const counts = Array.from({ length: DAYS }, () => 0);
  counts[0] = queue.value.fresh.filter((id) => !set || caseById(id)!.set === set).length;
  for (const item of deck.value) {
    const card = reviewCards.value.get(item.id);
    if (!card || (set && item.set !== set)) continue;
    const day = Math.max(0, dayOf(card.due) - today);
    if (day < DAYS) counts[day]++;
  }
  return counts;
}

export function ReviewForecast({ set, end }: { set?: SetId; end?: ComponentChildren }) {
  const today = practiceDay.value;
  const counts = upcoming(set);
  const names = counts.map((_, i) => {
    const date = new Date(startOfDay(today + i));
    return i === 0 ? 'Today' : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
  });
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <ChartCard
      title="Upcoming reviews"
      end={end}
      table={() => ({ head: ['Day', 'Cases'], rows: counts.map((count, i) => [names[i], count]) })}
    >
      <BarChart
        label={`Reviews in the next ${DAYS} days: ${total}`}
        height={180}
        showValues
        start={0}
        format={String}
        bars={counts.map((value, i) => ({
          label: names[i].replace(/^(\w{3}) \d+$/, '$1'),
          value,
          reading: { value: String(value), name: `${value === 1 ? 'case' : 'cases'}, ${names[i].replace('Today', 'today')}` },
        }))}
      />
    </ChartCard>
  );
}
