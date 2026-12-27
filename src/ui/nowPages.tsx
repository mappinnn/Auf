import { useLayoutEffect } from 'preact/hooks';
import { attempts } from '../data/store';
import { crossRun } from './cross';
import { CrossScreen } from './crossScreen';
import { finished, openReviews, run, startReview, trainAgain, type Run } from './drill';
import { DrillScreen, Grading } from './drillScreen';
import { gameRun } from './game';
import { GameScreen } from './gameScreen';
import { guidedRun } from './guided';
import { GuidedScreen } from './guidedScreen';
import { hopRun } from './hop';
import { HopScreen } from './hopScreen';
import { lessonRun } from './lesson';
import { LessonScreen } from './lessonScreen';
import { leaveNow, type Section } from './route';
import { rushRun } from './rush';
import { RushScreen } from './rushScreen';
import { SessionReport } from './sessionReport';
import { tacticRun } from './tactics';
import { TacticsScreen } from './tacticsScreen';
import { count } from './text';

/** Whatever is under way has the page for itself. Without anything, the page where it began comes back. */

function Leave({ section }: { section: Section }) {
  useLayoutEffect(() => leaveNow(section), []);
  return null;
}

export function TrainingNow() {
  if (run.value) return <DrillScreen />;
  if (lessonRun.value) return <LessonScreen />;
  if (crossRun.value) return <CrossScreen />;
  if (guidedRun.value) return <GuidedScreen />;
  if (tacticRun.value) return <TacticsScreen />;
  return finished.value?.mode === 'train' ? <TrainingReport ended={finished.value} /> : <Leave section="train" />;
}

export function GameNow() {
  if (gameRun.value) return <GameScreen />;
  if (rushRun.value) return <RushScreen />;
  return hopRun.value ? <HopScreen /> : <Leave section="games" />;
}

export function ReviewNow() {
  if (run.value) return <DrillScreen />;
  return finished.value?.mode === 'review' ? <ReviewReport ended={finished.value} /> : <Leave section="review" />;
}

/** What is left of a session. The user can delete attempts in its report. */
const sessionOf = ({ id, mode }: Run) => ({ id, mode, attempts: attempts.value.filter((attempt) => attempt.session === id) });

function TrainingReport({ ended }: { ended: Run }) {
  const session = sessionOf(ended);
  if (session.attempts.length === 0) return <Leave section="train" />;
  return (
    <SessionReport
      session={session}
      title={ended.title}
      actions={
        <>
          <button type="button" class="primary" onClick={() => trainAgain(ended)}>
            {ended.layer ? 'More last layers' : 'Same cases again'}
          </button>
          <button type="button" onClick={() => leaveNow('train')}>
            Done
          </button>
        </>
      }
    />
  );
}

function ReviewReport({ ended }: { ended: Run }) {
  const session = sessionOf(ended);
  if (session.attempts.length === 0) return <Leave section="review" />;
  return (
    <SessionReport
      session={session}
      title={ended.title}
      actions={
        <>
          {openReviews.value > 0 && (
            <button type="button" class="primary" onClick={startReview}>
              Go on, {count(openReviews.value, 'case')} left
            </button>
          )}
          <button type="button" class={openReviews.value > 0 ? undefined : 'primary'} onClick={() => leaveNow('review')}>
            Done
          </button>
          <Grading isOpen />
        </>
      }
    />
  );
}
