import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { caseById, setById, SETS, type AlgCase, type SetId } from '../algs/library';
import { attemptsByCase, chosenAlg } from '../data/cases';
import { isInDeck } from '../data/deck';
import { attempts, changeSettings, settings } from '../data/store';
import { formatTime } from '../timer/stats';
import { attemptTime, bestOf, isFromMemory, isTest, recentTime } from '../train/insights';
import { kindOf } from '../train/layer';
import { showCase } from './caseDialog';
import { CasePicture, groupName } from './casePicture';
import { crossRun } from './cross';
import { GuidedPage, GuidedScreen } from './guidedScreen';
import { guidedRun } from './guided';
import { gameRun } from './game';
import { GamePage } from './gamePage';
import { GameScreen } from './gameScreen';
import { learnCases, lessonRun } from './lesson';
import { LessonScreen } from './lessonScreen';
import { trainArea } from './route';
import { rushRun } from './rush';
import { RushScreen } from './rushScreen';
import { tacticRun } from './tactics';
import { TacticsPage, TacticsScreen } from './tacticsScreen';
import { CrossPage, CrossScreen } from './crossScreen';
import { finished, layers, run, trainAgain, trainCases, trainLayers } from './drill';
import { DrillScreen } from './drillScreen';
import { Choice, Icon } from './parts';
import { changeReviews } from './reviews';
import { SessionReport } from './sessionReport';
import { count } from './text';

const openSet = signal<SetId>('f2l');
const selected = signal<ReadonlySet<string>>(new Set());

const select = (ids: Iterable<string>) => void (selected.value = new Set(ids));

function toggle(id: string): void {
  const next = new Set(selected.value);
  if (!next.delete(id)) next.add(id);
  selected.value = next;
}

export function TrainPage() {
  if (run.value?.mode === 'train') return <DrillScreen />;
  if (lessonRun.value) return <LessonScreen />;
  if (crossRun.value) return <CrossScreen />;
  if (guidedRun.value) return <GuidedScreen />;
  if (tacticRun.value) return <TacticsScreen />;
  if (gameRun.value) return <GameScreen />;
  if (rushRun.value) return <RushScreen />;
  if (finished.value?.mode === 'train') return <Summary />;
  if (trainArea.value === 'cross') {
    return (
      <main class="page">
        <PageHead title="Train the cross">
          A good solve starts with a short cross. Begin with easy ones and work your way up.
        </PageHead>
        <CrossPage />
      </main>
    );
  }
  if (trainArea.value === 'guided') {
    return (
      <main class="page">
        <PageHead title="Guided solve">The way from layer by layer to pairs, on your own cube and without a clock.</PageHead>
        <GuidedPage />
      </main>
    );
  }
  if (trainArea.value === 'tactics') {
    return (
      <main class="page">
        <PageHead title="Cube tactics">Short puzzles that train your eyes instead of your hands.</PageHead>
        <TacticsPage />
      </main>
    );
  }
  if (trainArea.value === 'game') {
    return (
      <main class="page">
        <PageHead title="Games">Two games of a minute each: one for faster scrambles, one for the last layer.</PageHead>
        <GamePage />
      </main>
    );
  }
  return <Library />;
}

function PageHead({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <div class="page-head with-filter">
      <div>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      <Choice
        label="What to train"
        value={trainArea.value}
        options={[['algorithms', 'Algorithms'], ['cross', 'Cross'], ['guided', 'Guided solve'], ['tactics', 'Tactics'], ['game', 'Games']]}
        onChange={(value) => void (trainArea.value = value)}
      />
    </div>
  );
}

const meanTime = (times: number[]) => times.reduce((a, b) => a + b, 0) / times.length;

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

function Library() {
  const set = setById(openSet.value);
  const chosen = selected.value;
  const untrained = set.cases.filter((item) => !attemptsByCase.value.has(item.id));
  const weak = weakest(set.cases);
  const ids = (cases: AlgCase[]) => cases.map((item) => item.id);
  const elsewhere = [...chosen].filter((id) => caseById(id)!.set !== set.id);
  const reviewed = set.cases.filter((item) => isInDeck(item.id));
  const notReviewed = [...chosen].filter((id) => !isInDeck(id));
  const changeChosen = () => {
    const isWanted = notReviewed.length > 0;
    const changed = isWanted ? notReviewed : [...chosen];
    changeReviews(changed, isWanted, `${count(changed.length, 'case')} ${isWanted ? 'added to' : 'removed from'} your reviews.`);
  };
  /** Replaces what is chosen in this set only. */
  const selectHere = (cases: AlgCase[]) => select([...elsewhere, ...ids(cases)]);

  return (
    <main class="page library">
      <PageHead title="Train algorithms">
        Pick single cases or train a whole set. The clock starts with your first turn, and the app notices when you have
        solved it.
      </PageHead>

      <TrainSetup />

      <div class="toolbar">
        <Choice
          label="Set"
          value={openSet.value}
          options={SETS.map((item) => [item.id, `${item.name} ${item.cases.length}`])}
          onChange={(id) => {
            openSet.value = id;
            scrollTo(0, 0);
          }}
        />
        <div class="toolbar-end">
          {chosen.size > 0 && (
            <button type="button" onClick={changeChosen}>
              {notReviewed.length ? 'Add to reviews' : 'Remove from reviews'}
            </button>
          )}
          {chosen.size > 0 && (
            <button type="button" title="A few turns at a time, until the whole algorithm works from memory" onClick={() => learnCases([...chosen])}>
              Learn in parts
            </button>
          )}
          <button
            type="button"
            class={chosen.size ? '' : 'primary'}
            onClick={() => trainCases(ids(set.cases), `All of ${set.name}`)}
          >
            Train all {set.cases.length}
          </button>
          <button type="button" class={chosen.size ? 'primary' : ''} disabled={!chosen.size} onClick={() => trainCases([...chosen])}>
            Train selected{chosen.size ? ` (${chosen.size})` : ''}
          </button>
        </div>
      </div>

      <div class="options">
        <div class="select-tools">
          <span class="muted">Select</span>
          <button type="button" class="link" onClick={() => selectHere(set.cases)}>
            all
          </button>
          {weak.length > 0 && (
            <button type="button" class="link" onClick={() => selectHere(weak)}>
              weakest
            </button>
          )}
          {untrained.length > 0 && untrained.length < set.cases.length && (
            <button type="button" class="link" onClick={() => selectHere(untrained)}>
              not trained yet ({untrained.length})
            </button>
          )}
          {reviewed.length > 0 && reviewed.length < set.cases.length && (
            <button type="button" class="link" onClick={() => selectHere(reviewed)}>
              in your reviews ({reviewed.length})
            </button>
          )}
          <button type="button" class="link" disabled={!chosen.size} onClick={() => select([])}>
            none
          </button>
          {elsewhere.length > 0 && <span class="muted">{elsewhere.length} selected in other sets</span>}
        </div>
      </div>

      {set.groups.map((group) => (
        <section class="case-group" key={group.name}>
          <h2>{groupName(group.name)}</h2>
          <ul class="cases">
            {group.cases.map((item) => (
              <CaseCard key={item.id} item={item} isSelected={chosen.has(item.id)} />
            ))}
          </ul>
        </section>
      ))}
      <p class="muted source">
        Cases and algorithms by J Perm (<a href="https://jperm.net/algs" target="_blank" rel="noreferrer">jperm.net</a>).
      </p>
    </main>
  );
}

/** How cases appear, and training OLL and PLL together. Everything here applies to any set. */
function TrainSetup() {
  const { showAlg, trainAnyAngle, setup } = settings.value;
  return (
    <div class="columns">
      <section class="panel train-options">
        <h2>Where cases appear</h2>
        <Choice
          label="Where cases appear"
          value={setup}
          options={[['cube', 'On my cube'], ['screen', 'On screen only']]}
          onChange={(value) => changeSettings({ setup: value })}
        />
        <p class="muted">
          {setup === 'cube'
            ? 'You turn your cube to each case first. The turns never give the algorithm away.'
            : 'No turning beforehand: the case shows up on screen and you solve it as if your cube looked the same.'}
        </p>
        <div class="checks">
          <label>
            <input type="checkbox" checked={showAlg} onChange={() => changeSettings({ showAlg: !showAlg })} />
            Show algorithms
          </label>
          <label title="Turns the top layer at random, as in a real solve">
            <input type="checkbox" checked={trainAnyAngle} onChange={() => changeSettings({ trainAnyAngle: !trainAnyAngle })} />
            Any angle
          </label>
        </div>
      </section>
      <LayerTraining />
    </div>
  );
}

function LayerTraining() {
  const { layer: kind } = settings.value;
  const list = layers.value.filter(({ attempts }) => kindOf(attempts) === kind);
  const clean = list.filter(({ isClean }) => isClean);
  const times = clean.map(({ time }) => time);
  return (
    <section class="panel train-options">
      <h2>OLL and PLL together</h2>
      <Choice
        label="Algorithms"
        value={kind}
        options={[['two', '2-look'], ['full', 'Full']]}
        onChange={(value) => changeSettings({ layer: value })}
      />
      <p class="muted">
        Get a last layer and solve one case after the other until the cube is done.
        {times.length > 0 && ` Best ${formatTime(Math.min(...times))}, lately ${formatTime(meanTime(times.slice(-12)))}.`}
      </p>
      <button type="button" class="primary" onClick={() => trainLayers(kind)}>
        Train last layers
      </button>
    </section>
  );
}

function CaseCard({ item, isSelected }: { item: AlgCase; isSelected: boolean }) {
  const list = attemptsByCase.value.get(item.id);
  const time = recentTime(list);
  const best = bestOf(list ?? []);
  const result = best ? `${formatTime(time)}, best ${formatTime(attemptTime(best))}` : list ? 'Not yet from memory' : 'New';
  return (
    <li class="case" data-selected={isSelected}>
      <button type="button" class="case-select" aria-pressed={isSelected} onClick={() => toggle(item.id)}>
        <span class="case-check">{isSelected && <Icon name="check" />}</span>
        {isInDeck(item.id) && (
          <span class="case-reviewed" title="In your reviews">
            <Icon name="review" />
            <span class="hidden-text">In your reviews</span>
          </span>
        )}
        <CasePicture item={item} />
        <b>{item.name}</b>
        <span class="alg">{chosenAlg(item)}</span>
      </button>
      <button type="button" class="case-more" onClick={() => showCase(item.id)} aria-label={`${result}, details of ${item.label}`}>
        {result}
        <Icon name="more" />
      </button>
    </li>
  );
}

function Summary() {
  const ended = finished.value!;
  const session = { id: ended.id, mode: ended.mode, attempts: attempts.value.filter((attempt) => attempt.session === ended.id) };
  const back = () => void (finished.value = null);
  // The last attempt was just deleted.
  if (session.attempts.length === 0) return <Library />;
  return (
    <SessionReport
      session={session}
      title={ended.title}
      actions={
        <>
          <button type="button" class="primary" onClick={() => trainAgain(ended)}>
            {ended.layer ? 'More last layers' : 'Same cases again'}
          </button>
          <button type="button" onClick={back}>
            Back to all cases
          </button>
        </>
      }
    />
  );
}
