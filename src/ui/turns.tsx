import type { ComponentChildren } from 'preact';
import type { Hold } from '../cube/geometry';
import { formatTurn, type Turn } from '../cube/model';
import type { ScrambleTracker } from '../scramble/tracker';
import type { GuideStep } from '../train/guide';
import { asSeenBy, FACE_NAMES } from '../train/setup';

type TileState = 'done' | 'next' | 'undo' | 'undo next' | '';

function TurnTile({ turn, hold, state, half, isNow = state.includes('next') }: { turn: Turn; hold: Hold; state: TileState; half?: boolean; isNow?: boolean }) {
  return (
    <li class={`${state} ${half ? 'half' : ''}`} aria-current={isNow ? 'step' : undefined}>
      {formatTurn(asSeenBy(hold, turn))}
    </li>
  );
}

/**
 * The turns to follow. After a wrong turn, the turns that undo it appear right where the user is, and
 * the rest waits behind them.
 */
export function TurnStrip({ tracker, hold, label }: { tracker: ScrambleTracker; hold: Hold; label: string }) {
  const { turns, done, fix, next, halfway } = tracker;
  const isOff = fix.length > 0;
  return (
    <ol class={`turns ${isOff ? 'off' : ''}`} aria-label={label}>
      {turns.slice(0, done).map((turn, i) => (
        <TurnTile key={i} turn={turn} hold={hold} state="done" />
      ))}
      {isOff && (
        <li class="undo-group" key="undo">
          <span>Undo</span>
          <ol>
            {fix.map((turn, i) => (
              <TurnTile key={i} turn={turn} hold={hold} state={i === 0 ? 'undo next' : 'undo'} />
            ))}
          </ol>
        </li>
      )}
      {turns.slice(done).map((turn, n) => {
        const i = done + n;
        const state = tracker.isDone(i) ? 'done' : i === next && !isOff ? 'next' : '';
        return <TurnTile key={i} turn={turn} hold={hold} state={state} half={i === next && halfway} />;
      })}
    </ol>
  );
}

/** Nothing right was turned so far. After a wrong first turn, the cube may have been held in another way. */
export const isAtStart = (tracker: ScrambleTracker | null): boolean => !!tracker && tracker.next === 0 && !tracker.halfway;

/** Turns to look at, not to follow. Those up to `done` were just shown. */
export function TurnList({ turns, hold, label, done = 0 }: { turns: Turn[]; hold: Hold; label: string; done?: number }) {
  return (
    <ol class="turns plain" aria-label={label}>
      {turns.map((turn, i) => (
        <TurnTile key={i} turn={turn} hold={hold} state={i < done ? 'next' : ''} isNow={i === done - 1} />
      ))}
    </ol>
  );
}

/** "Turn the right side clockwise". */
export function describeTurn(turn: Turn, hold: Hold): string {
  const { face, amount } = asSeenBy(hold, turn);
  const way = amount === 2 ? 'halfway round' : amount === 1 ? 'clockwise' : 'counterclockwise';
  return `Turn the ${FACE_NAMES[face]} ${way}`;
}

/** What to do after a wrong turn, in words. */
export function UndoHint({ fix, hold, then }: { fix: Turn[]; hold: Hold; then: ComponentChildren }) {
  const [first] = fix;
  return (
    <>
      <strong>Wrong turn.</strong> {describeTurn(first, hold)} ({formatTurn(asSeenBy(hold, first))})
      {fix.length > 1 ? `, then ${fix.length - 1} more to undo.` : `, ${then}`}
    </>
  );
}

/** An algorithm that shows how far the cube has got in it. */
export function AlgSteps({ steps, fix, hold, label = 'Algorithm' }: { steps: GuideStep[]; fix: Turn[]; hold: Hold; label?: string }) {
  const isOff = fix.length > 0;
  const undo = isOff && (
    <li class="undo-group" key="undo">
      <span>Undo</span>
      <ol>
        {fix.map((turn, i) => (
          <TurnTile key={i} turn={turn} hold={hold} state={i === 0 ? 'undo next' : 'undo'} />
        ))}
      </ol>
    </li>
  );
  const firstOpen = steps.findIndex((step) => step.state !== 'done');
  return (
    <ol class={`alg-steps ${isOff ? 'off' : ''}`} aria-label={label}>
      {steps.map((step, i) => [
        i === firstOpen && undo,
        <li
          key={i}
          class={`${isOff && step.state === 'next' ? '' : step.state} ${i > 0 && steps[i - 1].group !== step.group ? 'gap' : ''} ${step.adjusts ? 'adjusts' : ''}`}
          title={step.adjusts ? 'Turns the top so that the algorithm fits' : undefined}
        >
          {step.text}
        </li>,
      ])}
    </ol>
  );
}
