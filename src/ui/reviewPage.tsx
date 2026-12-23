import { SETS, type SetId } from '../algs/library';
import { attempts, cards, changeSettings, settings } from '../data/store';
import { dayOf, describeDue } from '../train/review';
import { deck, finished, openReviews, queue, run, startReview } from './drill';
import { DrillScreen, Grading } from './drillScreen';
import { ReviewForecast } from './forecast';
import { SessionReport } from './sessionReport';
import { clock } from './clock';
import { count } from './text';

export function ReviewPage() {
  if (run.value?.mode === 'review') return <DrillScreen />;
  if (finished.value?.mode === 'review') return <Summary />;
  return <Overview />;
}

function Summary() {
  const { id, mode, title } = finished.value!;
  const session = { id, mode, attempts: attempts.value.filter((attempt) => attempt.session === id) };
  if (session.attempts.length === 0) return <Overview />;
  return (
    <SessionReport
      session={session}
      title={title}
      actions={
        <>
          {openReviews.value > 0 && (
            <button type="button" class="primary" onClick={startReview}>
              Go on, {count(openReviews.value, 'case')} left
            </button>
          )}
          <button type="button" onClick={() => void (finished.value = null)}>
            Back to your reviews
          </button>
          <Grading isOpen />
        </>
      }
    />
  );
}

function Overview() {
  const { learning, due, fresh } = queue.value;
  const total = openReviews.value;
  const size = deck.value.length;
  const known = deck.value.flatMap((item) => cards.value.get(item.id) ?? []);
  const next = known.filter((card) => dayOf(card.due) > dayOf(clock.value)).sort((a, b) => a.due - b.due)[0];

  return (
    <main class="page review">
      <div class="page-head">
        <h1>{total ? `${count(total, 'case')} to review` : size ? 'All done for today' : 'Your review deck is empty'}</h1>
        <p>
          {size === 0
            ? 'Choose at least one set below.'
            : 'Solve a case from memory and it comes back after a longer break each time: 1 day, 3 days, 8 days and so on. Miss it and it comes back within minutes.'}
        </p>
      </div>

      {total > 0 && (
        <div class="review-start">
          <dl class="counts">
            <div>
              <dt>New</dt>
              <dd>{fresh.length}</dd>
            </div>
            <div>
              <dt>Learning</dt>
              <dd>{learning.length}</dd>
            </div>
            <div>
              <dt>Due</dt>
              <dd>{due.length}</dd>
            </div>
          </dl>
          <button type="button" class="primary big" onClick={startReview}>
            Start review
          </button>
        </div>
      )}
      {total === 0 && next && <p>Next review {describeDue(next, clock.value)}.</p>}

      <div class="columns">
        {known.length > 0 && <ReviewForecast />}
        <DeckSettings />
      </div>
    </main>
  );
}

function DeckSettings() {
  const { deck: sets, newPerDay, setup, reviewAnyAngle } = settings.value;
  const toggle = (id: SetId) =>
    changeSettings({ deck: SETS.map((set) => set.id).filter((other) => (other === id) !== sets.includes(other)) });
  return (
    <section class="panel deck">
      <h2>Your deck</h2>
      <div class="checks column">
        {SETS.map((set) => {
          const started = set.cases.filter((item) => cards.value.has(item.id)).length;
          return (
            <label key={set.id}>
              <input type="checkbox" checked={sets.includes(set.id)} onChange={() => toggle(set.id)} />
              {set.name}
              <small>
                {started} of {set.cases.length} started
              </small>
            </label>
          );
        })}
      </div>
      <label class="number">
        New cases per day
        <input
          type="number"
          min="0"
          max="200"
          value={newPerDay}
          onChange={(event) => {
            const value = Math.round(Number(event.currentTarget.value));
            if (Number.isFinite(value)) changeSettings({ newPerDay: Math.min(200, Math.max(0, value)) });
            event.currentTarget.value = String(settings.value.newPerDay);
          }}
        />
      </label>
      <div class="checks column">
        <label>
          <input type="checkbox" checked={setup === 'screen'} onChange={() => changeSettings({ setup: setup === 'screen' ? 'cube' : 'screen' })} />
          On screen only
          <small>Without turning the cube to the case first</small>
        </label>
        <label>
          <input type="checkbox" checked={reviewAnyAngle} onChange={() => changeSettings({ reviewAnyAngle: !reviewAnyAngle })} />
          Any angle
          <small>The top layer is turned at random</small>
        </label>
      </div>
    </section>
  );
}
