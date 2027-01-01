import type { ComponentChildren } from 'preact';
import { caseById, SETS } from '../algs/library';
import { LEVELS } from '../cross/levels';
import { attemptsByCase } from '../data/cases';
import { guided, settings } from '../data/store';
import { DAILY } from '../tactics/rating';
import type { Exercise } from '../timer/coach';
import { formatTime } from '../timer/stats';
import { trainingNow } from './asides';
import { CasePicture } from './casePicture';
import { exerciseName, openCases, startExercise } from './coach';
import { level } from './cross';
import { analysed, inSaves, plan } from './goal';
import { cleanTimes, layersOfKind } from './layers';
import { PageHead } from './pageParts';
import { Icon } from './parts';
import { follow, NAMES, type Page } from './route';
import { leftToday, triesToday } from './tactics';
import { LayerPicture, PairPicture, PartPicture, PuzzlePicture } from './trainPictures';
import { count, listOf } from './text';

/** Everything there is to train, with what comes next on top. */
export function TrainPage() {
  return (
    <main class="page train">
      <PageHead />
      <Suggestion />
      <ul class="trainings">
        <Card to="train/algorithms" text="Single cases or a whole set" state={`${attemptsByCase.value.size} of ${ALL} trained`}>
          {EXAMPLES.map((id) => (
            <CasePicture key={id} item={caseById(id)!} size={104} />
          ))}
        </Card>
        <Card to="train/last-layer" text="OLL and PLL in one go" state={describeLayers()}>
          <LayerPicture size={132} />
        </Card>
        <Card to="train/cross" text="Plan it, then solve it" state={`Level ${level.value + 1} of ${LEVELS.length}`}>
          <PartPicture part="cross" size={132} />
        </Card>
        <Card to="train/guided" text="Learn to solve with pairs" state={guided.value.length ? `${count(guided.value.length, 'solve')} so far` : 'Not tried yet'}>
          <PairPicture size={132} />
        </Card>
        <Card to="train/puzzles" text="Train your eyes, a few every day" state={leftToday.value ? `${triesToday.value.length} of ${DAILY} today` : 'Done for today'}>
          <PuzzlePicture size={132} />
        </Card>
      </ul>
    </main>
  );
}

const ALL = SETS.reduce((sum, { cases }) => sum + cases.length, 0);
const EXAMPLES = SETS.slice(0, 3).map(({ cases }) => cases.at(3)!.id);

function describeLayers(): ComponentChildren {
  const { best, lately } = cleanTimes(layersOfKind(settings.value.layer));
  return best === null ? (
    'Not tried yet'
  ) : (
    <>
      Best {formatTime(best)}
      <span class="on-wide">, lately {formatTime(lately)}</span>
    </>
  );
}

function Card({ to, text, state, children }: { to: Page; text: string; state: ComponentChildren; children: ComponentChildren }) {
  return (
    <li>
      <a class="panel training" href={`#${to}`}>
        <span class="training-picture">{children}</span>
        <span class="training-state">{state}</span>
        <b>{NAMES[to]}</b>
        <span class="training-text">{text}</span>
        <Icon name="open" />
      </a>
    </li>
  );
}

/** What waits, or else the training that brings the most at the moment. */
function Suggestion() {
  const waiting = trainingNow();
  if (waiting !== null) {
    return (
      <section class="panel lead">
        <div>
          <h2>{waiting}</h2>
          <p>Your training is waiting for you.</p>
        </div>
        <div class="actions">
          <button type="button" class="primary" onClick={() => follow('train/now')}>
            Go on
          </button>
        </div>
      </section>
    );
  }
  const [item] = plan.value;
  if (!item) return null;
  const { advice, saves, from } = item;
  const exercise = advice.training ?? advice.exercise;
  return (
    <section class="panel lead">
      <div class="lead-pictures" aria-hidden="true">
        <Pictures exercise={exercise} />
      </div>
      <div>
        <h2>{advice.title}</h2>
        <p>
          {describeCases(exercise)}About {inSaves(saves)}s faster per solve.
        </p>
      </div>
      <div class="actions">
        <a class="button on-wide" href="#progress/goal">
          Whole plan
        </a>
        <button type="button" class="primary" onClick={() => startExercise(exercise, analysed.value[from].solve)}>
          {exerciseName(exercise)}
        </button>
      </div>
    </section>
  );
}

const PICTURES = 3;

/** "OLL Line, PLL Z, PLL H and 2 more. ". The pictures don't tell the names. */
function describeCases(exercise: Exercise): string {
  if (exercise.kind !== 'cases' || exercise.ids.length === 1) return '';
  const names = exercise.ids.map((id) => caseById(id)!.label);
  return `${listOf(names.length > PICTURES ? [...names.slice(0, PICTURES), `${names.length - PICTURES} more`] : names)}. `;
}

function Pictures({ exercise }: { exercise: Exercise }) {
  if (exercise.kind === 'cross') return <PartPicture part="cross" size={76} />;
  if (exercise.kind === 'layers') return <LayerPicture size={76} />;
  if (exercise.kind === 'guided') return <PairPicture size={76} />;
  const ids = exercise.kind === 'cases' ? exercise.ids : exercise.kind === 'set' ? openCases(exercise.set) : [];
  return ids.slice(0, PICTURES).map((id) => <CasePicture key={id} item={caseById(id)!} size={64} />);
}
