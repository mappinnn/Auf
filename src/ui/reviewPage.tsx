import { signal } from '@preact/signals';
import { SETS, type AlgCase, type AlgSet, type SetId } from '../algs/library';
import { broughtBack, reviewCards } from '../data/cases';
import { deck, isInDeck } from '../data/deck';
import { attempts, cards, changeSettings, settings } from '../data/store';
import { dayOf, describeDue } from '../train/review';
import { CasePicture, groupName } from './casePicture';
import { finished, nextReview, openReviews, queue, run, startReview } from './drill';
import { DrillScreen, Grading } from './drillScreen';
import { ReviewForecast } from './forecast';
import { Icon } from './parts';
import { changeReviews } from './reviews';
import { SessionReport } from './sessionReport';
import { clock } from './clock';
import { count, listOf } from './text';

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
  const known = deck.value.flatMap((item) => reviewCards.value.get(item.id) ?? []);
  const slow = deck.value.filter(({ id }) => broughtBack.value.has(id)).map(({ label }) => label);
  const next = known.filter((card) => dayOf(card.due) > dayOf(clock.value)).sort((a, b) => a.due - b.due)[0];

  return (
    <main class="page review">
      <div class="page-head">
        <h1>{total ? `${count(total, 'case')} to review` : size ? 'All done for today' : 'Your review deck is empty'}</h1>
        <p>
          {size === 0
            ? 'Choose what you want to learn below: whole sets or single cases.'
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
      {slow.length > 0 && (
        <p class="muted">
          {listOf(slow)} {slow.length === 1 ? 'comes back sooner, because it was' : 'come back sooner, because they were'} slow in a solve.
        </p>
      )}

      <div class="columns">
        {known.length > 0 && <ReviewForecast />}
        <DeckSettings />
      </div>
    </main>
  );
}

/** The set whose cases are listed. */
const openSet = signal<SetId | null>(null);

function DeckSet({ set }: { set: AlgSet }) {
  const all = set.cases.length;
  const asked = set.cases.filter((item) => isInDeck(item.id));
  const started = asked.filter((item) => cards.value.has(item.id)).length;
  const isOpen = openSet.value === set.id;
  const isPart = asked.length > 0 && asked.length < all;
  const toggle = () =>
    changeReviews(set.cases.map((item) => item.id), asked.length < all, isPart ? `All ${all} cases of ${set.name} are in your reviews now.` : '');
  return (
    <li>
      <div class="deck-set">
        <label class="check">
          <input type="checkbox" checked={asked.length === all} indeterminate={isPart} onChange={toggle} />
          {set.name}
        </label>
        <small>{started > 0 && `${started} started`}</small>
        <button type="button" class="quiet" aria-expanded={isOpen} aria-label={`Cases of ${set.name}, ${asked.length} of ${all} chosen`} onClick={() => void (openSet.value = isOpen ? null : set.id)}>
          {asked.length ? `${asked.length} of ${all}` : count(all, 'case')}
          <Icon name="open" />
        </button>
      </div>
      {isOpen && set.groups.map((group) => (
        <section class="deck-group" key={group.name}>
          {set.groups.length > 1 && <h3>{groupName(group.name)}</h3>}
          <div class="deck-cases">
            {group.cases.map((item) => (
              <DeckCase key={item.id} item={item} />
            ))}
          </div>
        </section>
      ))}
    </li>
  );
}

function DeckCase({ item }: { item: AlgCase }) {
  const isAsked = isInDeck(item.id);
  return (
    <label class="deck-case">
      <input type="checkbox" checked={isAsked} onChange={() => changeReviews([item.id], !isAsked)} />
      <CasePicture item={item} size={56} />
      <span>{item.name}</span>
      <small>{isAsked && nextReview(item)}</small>
    </label>
  );
}

function DeckSettings() {
  const { newPerDay, setup, reviewAnyAngle } = settings.value;
  return (
    <section class="panel deck">
      <h2>Your deck</h2>
      <ul class="deck-sets">
        {SETS.map((set) => (
          <DeckSet key={set.id} set={set} />
        ))}
      </ul>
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
