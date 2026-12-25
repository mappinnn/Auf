import { setById, type SetId } from '../algs/library';
import { reviewCards } from '../data/cases';
import { deck } from '../data/deck';
import { dayOf, startOfDay } from '../train/review';
import { BarChart, ChartCard } from './charts';
import { practiceDay } from './clock';

const DAYS = 14;

/** How many reviews are coming in the next two weeks, for the whole deck or one set. */
export function ReviewForecast({ set }: { set?: SetId }) {
  const today = practiceDay.value;
  const counts = Array.from({ length: DAYS }, () => 0);
  for (const item of deck.value) {
    const card = reviewCards.value.get(item.id);
    if (!card || (set && item.set !== set)) continue;
    const day = Math.max(0, dayOf(card.due) - today);
    if (day < DAYS) counts[day]++;
  }
  const names = counts.map((_, i) => {
    const date = new Date(startOfDay(today + i));
    return i === 0 ? 'Today' : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
  });
  const total = counts.reduce((a, b) => a + b, 0);
  if (set && total === 0) return null;
  return (
    <ChartCard
      title={set ? `Coming reviews of ${setById(set).name}` : 'Coming reviews'}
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
