import { signal } from '@preact/signals';
import { caseById, setById, SETS, type AlgCase, type SetId } from '../algs/library';
import { attemptsByCase, chosenAlg } from '../data/cases';
import { isInDeck } from '../data/deck';
import { formatTime } from '../timer/stats';
import { attemptTime, bestOf, isFromMemory, isTest, recentTime } from '../train/insights';
import { CasePicture, groupName } from './casePicture';
import { trainCases } from './drill';
import { learnCases } from './lesson';
import { PageHead } from './pageParts';
import { Chips, Icon, Menu, MenuItem } from './parts';
import { changeReviews } from './reviews';
import { goTo } from './route';
import { SetupMenu } from './setupMenu';
import { count } from './text';
import { showCase } from './windows';

const openSet = signal<SetId>('f2l');
/** Picked cases, also from several sets. */
const picked = signal<ReadonlySet<string>>(new Set());

const pick = (ids: Iterable<string>) => void (picked.value = new Set(ids));

function toggle(id: string): void {
  const next = new Set(picked.value);
  if (!next.delete(id)) next.add(id);
  picked.value = next;
}

const WEAKEST = 8;

/** Trained cases with the longest times first, those with mistakes counting more. */
function weakest(cases: AlgCase[]): AlgCase[] {
  const score = (item: AlgCase) => {
    const list = (attemptsByCase.value.get(item.id) ?? []).filter(isTest).slice(-12);
    if (list.length === 0) return null;
    const missed = list.filter((attempt) => !isFromMemory(attempt)).length / list.length;
    return (recentTime(list) ?? 10_000) * (1 + missed);
  };
  return cases
    .map((item) => ({ item, score: score(item) }))
    .filter((entry): entry is { item: AlgCase; score: number } => entry.score !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, WEAKEST)
    .map(({ item }) => item);
}

/** Shows a set, with the given cases picked in it. */
export function openAlgorithms(set: SetId, chosen: string[]): void {
  openSet.value = set;
  pick(chosen);
  goTo('train/algorithms');
}

const ids = (cases: AlgCase[]) => cases.map((item) => item.id);

/** All cases of a set. A tap opens one, and the circle picks it. */
export function AlgorithmsPage() {
  const set = setById(openSet.value);
  const isPicking = picked.value.size > 0;
  return (
    <main class="page has-bar">
      <PageHead end={<SetupMenu />} />
      <Chips
        label="Set"
        value={set.id}
        options={SETS.map(({ id, name, cases }) => [id, name, cases.length])}
        onChange={(id) => {
          openSet.value = id;
          scrollTo(0, 0);
        }}
      />
      {set.groups.map((group) => (
        <section class="case-group" key={set.id + group.name}>
          <h2>{groupName(group.name)}</h2>
          <ul class="cases">
            {group.cases.map((item) => (
              <CaseCard key={item.id} item={item} isPicked={picked.value.has(item.id)} isPicking={isPicking} />
            ))}
          </ul>
        </section>
      ))}
      <p class="muted source">
        Cases and algorithms by J Perm (<a href="https://jperm.net/algs" target="_blank" rel="noreferrer">jperm.net</a>).
      </p>
      <Bar />
    </main>
  );
}

function CaseCard({ item, isPicked, isPicking }: { item: AlgCase; isPicked: boolean; isPicking: boolean }) {
  const list = attemptsByCase.value.get(item.id);
  const best = bestOf(list ?? []);
  return (
    <li class="case" data-picked={isPicked}>
      <button type="button" class="case-open" onClick={() => (isPicking ? toggle(item.id) : showCase(item.id))}>
        <CasePicture item={item} />
        <b>{item.name}</b>
        <span class="alg">{chosenAlg(item)}</span>
        <small>
          {best ? (
            <>
              {formatTime(recentTime(list))}
              <span class="on-wide">, best {formatTime(attemptTime(best))}</span>
            </>
          ) : list ? (
            'Not yet from memory'
          ) : (
            'New'
          )}
        </small>
      </button>
      <button type="button" class="case-pick" aria-pressed={isPicked} aria-label={`Pick ${item.label}`} onClick={() => toggle(item.id)}>
        <span>{isPicked && <Icon name="check" />}</span>
      </button>
      {isInDeck(item.id) && (
        <span class="case-reviewed" title="In your reviews">
          <Icon name="review" />
          <span class="hidden-text">In your reviews</span>
        </span>
      )}
    </li>
  );
}

/** What to train. It stays at the bottom, however long the list is. */
function Bar() {
  const set = setById(openSet.value);
  const chosen = [...picked.value];
  if (chosen.length === 0) {
    return (
      <div class="pick-bar">
        <Menu key="pick" text="Pick cases" label="Pick cases">
          {(close) => (
            <>
              <PickItems close={close} />
              <p class="muted menu-note">Or tap the circle in the corner of a case.</p>
            </>
          )}
        </Menu>
        <button type="button" class="primary" onClick={() => trainCases(ids(set.cases), `All of ${set.name}`)}>
          Train all {set.cases.length}
        </button>
      </div>
    );
  }
  const latest = caseById(chosen.at(-1)!)!;
  const elsewhere = chosen.filter((id) => caseById(id)!.set !== set.id).length;
  const reviewed = chosen.filter(isInDeck);
  const missing = chosen.filter((id) => !isInDeck(id));
  const change = (list: string[], isWanted: boolean) =>
    changeReviews(list, isWanted, `${count(list.length, 'case')} ${isWanted ? 'added to' : 'removed from'} your reviews.`);
  return (
    <div class="pick-bar">
      <p class="pick-count" role="status">
        <span>
          <b>{chosen.length} picked</b>
          {elsewhere > 0 && <small>{elsewhere} in other sets</small>}
        </span>
        <button type="button" class="quiet" aria-label="Pick none" title="Pick none" onClick={() => pick([])}>
          <Icon name="close" />
        </button>
      </p>
      <Menu key="more" text="More" label="More for the picked cases">
        {(close) => {
          const then = (act: () => void) => () => {
            close();
            act();
          };
          return (
            <>
              <MenuItem note="Times, attempts and other algorithms" onClick={then(() => showCase(latest.id))}>
                Look at {latest.label}
              </MenuItem>
              <MenuItem note="A few turns at a time, until the whole algorithm works from memory" onClick={then(() => learnCases(chosen))}>
                Learn in parts
              </MenuItem>
              {missing.length > 0 && <MenuItem onClick={then(() => change(missing, true))}>Add to your reviews</MenuItem>}
              {reviewed.length > 0 && <MenuItem onClick={then(() => change(reviewed, false))}>Remove from your reviews</MenuItem>}
              <hr />
              <PickItems close={close} />
            </>
          );
        }}
      </Menu>
      <button type="button" class="primary" onClick={() => trainCases(chosen)}>
        Train {chosen.length}
      </button>
    </div>
  );
}

/** Replaces what is picked in this set only. */
function PickItems({ close }: { close: () => void }) {
  const set = setById(openSet.value);
  const others = [...picked.value].filter((id) => caseById(id)!.set !== set.id);
  const untrained = set.cases.filter((item) => !attemptsByCase.value.has(item.id));
  const groups: [string, AlgCase[]][] = [
    ['Your weakest', weakest(set.cases)],
    ['Not trained yet', untrained.length < set.cases.length ? untrained : []],
    ['In your reviews', set.cases.filter((item) => isInDeck(item.id))],
    [`All of ${set.name}`, set.cases],
  ];
  return groups.map(
    ([name, cases]) =>
      cases.length > 0 && (
        <MenuItem
          key={name}
          end={<span class="muted">{cases.length}</span>}
          onClick={() => {
            close();
            pick([...others, ...ids(cases)]);
          }}
        >
          {name}
        </MenuItem>
      ),
  );
}
