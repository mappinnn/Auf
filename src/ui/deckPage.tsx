import { signal } from '@preact/signals';
import { SETS, type AlgCase, type AlgSet, type SetId } from '../algs/library';
import { isInDeck } from '../data/deck';
import { cards, changeSettings, settings } from '../data/store';
import { CasePicture, groupName } from './casePicture';
import { nextReview } from './drill';
import { PageHead } from './pageParts';
import { Icon, Switch } from './parts';
import { changeReviews } from './reviews';
import { count } from './text';

/** What the reviews ask for, whole sets or single cases, and how. */
export function DeckPage() {
  const { newPerDay, setup, reviewAnyAngle } = settings.value;
  return (
    <main class="page">
      <PageHead />
      <div class="columns deck">
        <section class="panel">
          <h2>Cases</h2>
          <ul class="deck-sets">
            {SETS.map((set) => (
              <DeckSet key={set.id} set={set} />
            ))}
          </ul>
        </section>
        <section class="panel">
          <h2>Every day</h2>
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
          <Switch isOn={setup === 'screen'} onChange={() => changeSettings({ setup: setup === 'screen' ? 'cube' : 'screen' })}>
            On screen only
            <small>Without turning the cube to the case first</small>
          </Switch>
          <Switch isOn={reviewAnyAngle} onChange={() => changeSettings({ reviewAnyAngle: !reviewAnyAngle })}>
            Any angle
            <small>The top layer is turned at random</small>
          </Switch>
        </section>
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
          <Icon name="down" />
        </button>
      </div>
      {isOpen &&
        set.groups.map((group) => (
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
