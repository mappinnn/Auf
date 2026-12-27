import { settings } from '../data/store';
import { standingOf, STICKERS } from '../timer/goal';
import type { Solve } from '../timer/stats';
import { finishedSolves, finishedTimes, plan, roundTime, secondsLeft, standing } from './goal';
import { GoalCube } from './goalCube';
import { count } from './text';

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
        <b>{now?.isReached ? `${roundTime(goal)} reached` : now ? `${secondsLeft(now.best, goal)} s to ${roundTime(goal)}` : `Goal ${roundTime(goal)}`}</b>
        <small>
          {gained > 0 ? (
            <strong class="good">{count(gained, 'new sticker')} with this solve</strong>
          ) : now && isLatest && !now.isReached ? (
            `${now.stickers} of ${STICKERS} stickers`
          ) : plan.value[0] ? (
            `Next: ${plan.value[0].advice.title}`
          ) : (
            'See what gets you there'
          )}
        </small>
      </span>
    </a>
  );
}
