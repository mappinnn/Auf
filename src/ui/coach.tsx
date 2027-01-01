import { setById } from '../algs/library';
import type { Exercise } from '../timer/coach';
import type { Solve } from '../timer/stats';
import { startCross } from './cross';
import { trainCases, trainLayers } from './drill';
import { coachFor, isKnown } from './facts';
import { startGuided } from './guided';
import { Icon } from './parts';
import { count } from './text';
import { showSolve } from './windows';

/** Cases of a set that the user can't solve from memory yet. All of them once they know every one. */
export function openCases(id: 'f2l' | 'oll2' | 'pll2' | 'oll' | 'pll'): string[] {
  const ids = setById(id).cases.map((item) => item.id);
  const open = ids.filter((caseId) => !isKnown(caseId));
  return open.length ? open : ids;
}

export function exerciseName(exercise: Exercise): string {
  switch (exercise.kind) {
    case 'cross':
      return 'Train the cross';
    case 'cases':
      return exercise.ids.length === 1 ? 'Train this case' : `Train these ${exercise.ids.length}`;
    case 'set':
      return `Train ${count(openCases(exercise.set).length, `${exercise.set.slice(0, 3).toUpperCase()} case`)}`;
    case 'layers':
      return 'Train last layers';
    case 'guided':
      return 'Start a guided solve';
    case 'replay':
      return 'Show me';
  }
}

export function startExercise(exercise: Exercise, solve?: Solve): void {
  switch (exercise.kind) {
    case 'cross':
      return startCross('open');
    case 'cases':
      return trainCases(exercise.ids);
    case 'set': {
      const { name, cases } = setById(exercise.set);
      const open = openCases(exercise.set);
      return trainCases(open, open.length === cases.length ? `All of ${name}` : `${name}, not known yet`);
    }
    case 'layers':
      return trainLayers('two');
    case 'guided':
      return startGuided({ isNew: exercise.isNew });
    case 'replay':
      return solve && showSolve(solve.id, exercise.index);
  }
}

/** What went well in a solve and the one thing to change, with an exercise for it. */
export function CoachNote({ solve, onStart }: { solve: Solve; onStart?: (exercise: Exercise) => void }) {
  const coach = coachFor(solve);
  if (!coach) return null;
  const { advice, praise, remark } = coach;
  return (
    <section class="coach" aria-label="How to get faster">
      <div>
        {praise && (
          <p class="good praise">
            <Icon name="check" /> {praise}
          </p>
        )}
        {advice ? (
          <>
            <h3>{advice.title}</h3>
            <p>{advice.text}</p>
          </>
        ) : (
          !praise && <p>{remark}</p>
        )}
      </div>
      {advice && (
        <button
          type="button"
          onClick={() => {
            onStart?.(advice.exercise);
            startExercise(advice.exercise, solve);
          }}
        >
          {exerciseName(advice.exercise)}
        </button>
      )}
    </section>
  );
}
