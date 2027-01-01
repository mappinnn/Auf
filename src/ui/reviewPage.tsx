import { signal } from '@preact/signals';
import { setById, type SetId } from '../algs/library';
import { broughtBack, reviewCards } from '../data/cases';
import { deck, deckSets } from '../data/deck';
import { settings } from '../data/store';
import { dayOf, describeDue } from '../train/review';
import { clock } from './clock';
import { openReviews, queue, runs, startReview } from './drill';
import { ReviewForecast, upcoming } from './forecast';
import { GoLink, HowItWorks, PageHead } from './pageParts';
import { Picker } from './parts';
import { follow, goTo } from './route';
import { count, listOf } from './text';

/** How much there is to review today, and what comes after it. */
export function ReviewPage() {
  // One bar next to 13 empty days says nothing that isn't above it already.
  const hasMore = upcoming().slice(1).some((cases) => cases > 0);
  const slow = deck.value.filter(({ id }) => broughtBack.value.has(id)).map(({ label }) => label);
  const sets = deckSets.value.filter((cases) => cases.length > 0).length;
  const { newPerDay } = settings.value;
  return (
    <main class="page review">
      <PageHead />
      <Today />
      {slow.length > 0 && (
        <p class="muted aside-note">
          {listOf(slow)} {slow.length === 1 ? 'comes back sooner, because it was' : 'come back sooner, because they were'} slow in a solve.
        </p>
      )}
      {hasMore && <Coming />}
      <GoLink to="review/deck" title="Cases in your reviews">
        {deck.value.length ? `${count(deck.value.length, 'case')} from ${count(sets, 'set')}, ${newPerDay ? `${count(newPerDay, 'new one')} per day` : 'no new ones'}` : 'Choose what you want to learn'}
      </GoLink>
      <HowItWorks>
        <p>Solve a case from memory and it comes back after a longer break each time: 1 day, 3 days, 8 days and so on. Miss it and it comes back within minutes.</p>
        <p>After each case you can say how well you knew it. A case that was slow in one of your solves comes back on the day after.</p>
      </HowItWorks>
    </main>
  );
}

function Today() {
  const { learning, due, fresh } = queue.value;
  const total = openReviews.value;
  if (deck.value.length === 0) {
    return (
      <section class="panel lead">
        <div>
          <h2>No cases in your reviews yet</h2>
          <p>Choose what you want to learn: whole sets or single cases.</p>
        </div>
        <div class="actions">
          <button type="button" class="primary" onClick={() => goTo('review/deck')}>
            Choose cases
          </button>
        </div>
      </section>
    );
  }
  if (runs.value.review) {
    return (
      <section class="panel lead">
        <div>
          <h2>Your review is waiting</h2>
          {total > 0 && <p>{count(total, 'case')} left for today.</p>}
        </div>
        <div class="actions">
          <button type="button" class="primary big" onClick={() => follow('review/now')}>
            Go on
          </button>
        </div>
      </section>
    );
  }
  if (total === 0) {
    const known = deck.value.flatMap((item) => reviewCards.value.get(item.id) ?? []);
    const next = known.filter((card) => dayOf(card.due) > dayOf(clock.value)).sort((a, b) => a.due - b.due)[0];
    return (
      <section class="panel lead">
        <div>
          <h2>All done for today</h2>
          {next && <p>Next review {describeDue(next, clock.value)}.</p>}
        </div>
      </section>
    );
  }
  const parts: [string, number][] = [
    ['new', fresh.length],
    ['to repeat', learning.length + due.length],
  ];
  return (
    <section class="panel lead to-review">
      <b class="big-number" aria-hidden="true">
        {total}
      </b>
      <div>
        <h2>
          <span class="hidden-text">{total} </span>
          {total === 1 ? 'case' : 'cases'} for today
        </h2>
        <ul class="counts">
          {parts.map(([name, number]) => (
            <li key={name}>
              <b>{number}</b> {name}
            </li>
          ))}
        </ul>
      </div>
      <div class="actions">
        <button type="button" class="primary big" onClick={startReview}>
          Start review
        </button>
      </div>
    </section>
  );
}

const forecastSet = signal<SetId | 'all'>('all');

/** The next two weeks, for all sets or one of them. */
function Coming() {
  const sets = [...new Set(deck.value.filter(({ id }) => reviewCards.value.has(id)).map(({ set }) => set))];
  const chosen = forecastSet.value !== 'all' && sets.includes(forecastSet.value) ? forecastSet.value : 'all';
  return (
    <ReviewForecast
      set={chosen === 'all' ? undefined : chosen}
      end={
        sets.length > 1 && (
          <Picker
            label="Set"
            value={chosen}
            options={[['all', 'All sets'], ...sets.map((id): [SetId, string] => [id, setById(id).name])]}
            onChange={(value) => void (forecastSet.value = value)}
          />
        )
      }
    />
  );
}
