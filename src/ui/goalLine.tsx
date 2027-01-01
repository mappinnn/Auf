import { settings } from '../data/store';
import { standingOf, STICKERS } from '../timer/goal';
import type { Solve } from '../timer/stats';
import { finishedSolves, finishedTimes, plan, roundTime, secondsLeft, standing } from './goal';
import { GoalCube } from './goalCube';
import { count } from './text';

/** "2.3s", "45s", or "4:25" from a minute on. */
function toGo(best: number, goal: number): string {
  const left = secondsLeft(best, goal);
  return left < 60 ? `${left}s` : roundTime(left * 1000);
}

/** How far it is, next to the timer. Tells when the last solve has brought new stickers. */
export function GoalLine({ last }: { last: Solve | null }) {
  const { goal } = settings.value;
  const now = standing.value;
  const isLatest = last !== null && finishedSolves.value.at(-1)?.id === last.id;
  const before = isLatest ? standingOf(finishedTimes.value.slice(0, -1), goal) : null;
  // With the first ten solves, the way can become longer. That alone brings no stickers.
  const gained = now && before && now.best < before.best ? now.stickers - before.stickers : 0;
  return (
    <a class="goal-line" href="#progress/goal">
      <GoalCube count={now?.stickers ?? 0} size={52} />
      <span>
        <b>{now?.isReached ? `${roundTime(goal)} reached` : now ? `Goal ${roundTime(goal)}: ${toGo(now.best, goal)} to go` : `Goal ${roundTime(goal)}`}</b>
        <small>
          {gained > 0 ? (
            <strong class="good">{count(gained, 'new sticker')} with this solve</strong>
          ) : now && isLatest && !now.isReached ? (
            `${now.stickers} of ${STICKERS} stickers`
          ) : plan.value[0] ? (
            `Next: ${plan.value[0].advice.title}`
          ) : (
            now?.isReached ? 'Choose your next goal' : 'See what gets you there'
          )}
        </small>
      </span>
    </a>
  );
}
