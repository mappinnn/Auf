import type { ComponentChildren } from 'preact';
import { useEffect, useReducer } from 'preact/hooks';
import { isDemo, place, settings, solves } from '../data/store';
import { LATEST, penaltyFor } from '../timer/session';
import { average, bestSolve, formatSolve, formatTime, mean, type Penalty, type Solve } from '../timer/stats';
import { BreakdownSummary } from './breakdown';
import { calendarDay } from './clock';
import { canConnect, connect, connecting, cube, lost, notice, receiveTurns, startDemo } from './cube';
import { isNew } from './facts';
import { roundTime } from './goal';
import { GoalLine } from './goalLine';
import { startGuided } from './guided';
import { HeldCube, HoldNote } from './holdHint';
import { Icon, leaveButton, RunningText, useKeys } from './parts';
import { turnsPerSecond } from './solveDialog';
import { showEverySolve } from './solvesTab';
import { count, inSeconds, listOf } from './text';
import {
  demoSolver,
  discard,
  discardSolve,
  fastest,
  isStuck,
  judged,
  lastSolve,
  leaveTimer,
  milestone,
  newRecords,
  newScramble,
  receiver,
  rerouted,
  SCRAMBLE_HOLD,
  scrambleDemo,
  session,
  watchSession,
} from './timer';
import { describeTurn, isAtStart, TurnStrip } from './turns';
import { showSolve } from './windows';
import { words } from '../words';

export function TimerPage() {
  const { phase: sessionPhase } = watchSession();
  const overdue = useOverdue();
  useEffect(() => {
    const stop = receiveTurns(receiver);
    return () => {
      stop();
      leaveTimer();
    };
  }, []);
  useKeys((key) => {
    if (key === 'Escape' && session.phase === 'solving') discardSolve();
  });
  useInspectionCalls();

  const phase = cube.value ? sessionPhase : 'offline';
  const last = lastSolve.value;
  const showsLast = last && phase !== 'ready' && phase !== 'solving';
  return (
    <div class="workspace" onClick={leaveButton} data-phase={phase} data-demo={!!cube.value?.isDemo} data-overdue={overdue !== 'none' && session.hasPenalties}>
      <main>
        {cube.value && <h1 class="hidden-text">Timer</h1>}
        {cube.value ? <Scramble /> : <Welcome />}
        <HeldCube ask={phase === 'scrambling' && isAtStart(session.tracker) ? SCRAMBLE_HOLD : null} />
        <RunningText class="clock" role="timer" running={phase === 'solving' || phase === 'ready'} read={readClock} />
        <p class="hint" role="status">
          <Hint overdue={overdue} />
        </p>
        {showsLast && <BreakdownSummary solve={last} />}
        <Actions last={showsLast ? last : null} />
      </main>
      <aside>
        <Results />
        <GoalLine last={last} />
        <SolveList />
      </aside>
    </div>
  );
}

/** What a solve gets for this much inspection. Nothing else happens at those moments, so they need their own alarms. */
function useOverdue(): Penalty {
  const left = watchSession().inspectionLeft;
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const penalty = left === null ? 'none' : penaltyFor(left);
  const isRunning = left !== null && penalty !== 'dnf';
  useEffect(() => {
    if (!isRunning) return;
    const alarm = setTimeout(redraw, session.inspectionLeft! + (penalty === 'none' ? 0 : LATEST) + 1);
    return () => clearTimeout(alarm);
    // Always anew, because the time can start from the beginning.
  });
  return penalty;
}

const CALLS: [left: number, text: string][] = [
  [7000, '8 seconds'],
  [3000, '12 seconds'],
];

/** Calls out the time like a judge at a competition. */
function useInspectionCalls(): void {
  const { phase } = watchSession();
  const { inspection, inspectionCalls } = settings.value;
  const isOn = inspection && inspectionCalls && phase === 'ready';
  useEffect(() => {
    if (!isOn) return;
    const left = session.inspectionLeft ?? 0;
    const alarms = CALLS.filter(([at]) => left > at).map(([at, text]) =>
      setTimeout(() => speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(text), { lang: 'en-US' })), left - at),
    );
    return () => {
      alarms.forEach(clearTimeout);
      speechSynthesis.cancel();
    };
  }, [isOn, session.readySince]);
}

function readClock(): string {
  const { phase, elapsed, inspectionLeft: left } = watchSession();
  if (phase === 'solving') return formatTime(elapsed);
  if (left !== null && !session.hasPenalties) return String(Math.max(0, Math.ceil(left / 1000)));
  if (left !== null) return { none: String(Math.ceil(left / 1000)), '+2': '+2', dnf: 'DNF' }[penaltyFor(left)];
  if (phase !== 'ready' && lastSolve.value) return formatSolve(lastSolve.value);
  return formatTime(0);
}

function Scramble() {
  const { tracker } = watchSession();
  return (
    <section class="strip">
      {tracker && <TurnStrip tracker={tracker} hold={SCRAMBLE_HOLD} label="Scramble" />}
      <p class="strip-note" role="status">
        <ScrambleNote />
      </p>
    </section>
  );
}

function ScrambleNote() {
  const { tracker, phase } = watchSession();
  if (phase === 'idle') return <>Preparing a scramble</>;
  if (!tracker) return null;
  const next = tracker.turns[tracker.next];
  if (rerouted.value) return <>New turns to the same scramble.</>;
  // After a wrong turn, the tiles show the way back.
  const inWords = isNew.value && !tracker.fix.length && <>{describeTurn(next, SCRAMBLE_HOLD)}.</>;
  if (tracker.next > 0) return inWords;
  return <HoldNote {...SCRAMBLE_HOLD}>{inWords}</HoldNote>;
}

function Welcome() {
  return (
    <section class="welcome">
      <h1>Connect your cube to start</h1>
      <p>
        {canConnect ? words.welcome : words.noBluetooth}
      </p>
      <div class="actions">
        <button type="button" class="primary" disabled={connecting.value || !canConnect} onClick={() => void connect()}>
          {connecting.value ? 'Connecting' : 'Connect cube'}
        </button>
        <button type="button" disabled={connecting.value} onClick={startDemo}>
          Try without a cube
        </button>
      </div>
    </section>
  );
}

/** How long the scramble took, if anybody knows. */
function describeScramble(): string {
  const { scrambleTime: time } = session;
  const best = fastest.value;
  if (time === null) return 'Scrambled.';
  return `Scrambled in ${inSeconds(time)}${best !== null && time < best ? ', your best so far' : ''}.`;
}

function Hint({ overdue }: { overdue: Penalty }) {
  const { phase, turnCount } = watchSession();
  if (notice.value) return <>{notice.value}</>;
  if (!cube.value) return null;
  if (lost.value && phase !== 'ready' && phase !== 'solving') return <>{lost.value}</>;
  const last = lastSolve.value;
  switch (phase) {
    case 'solving':
      // Nobody wants to hear every single turn.
      return <span aria-hidden="true">{count(turnCount, 'turn')}</span>;
    case 'ready':
      if (isNew.value && settings.value.inspection) {
        return overdue === 'none' ? (
          <>15 seconds to look at your cube, as in competitions. Your first turn starts the clock.</>
        ) : (
          <>Take your time. In your first solves, looking longer costs nothing. Your first turn starts the clock.</>
        );
      }
      if (overdue === 'dnf') return <>More than 17 seconds: this solve is a DNF. You can still solve the cube.</>;
      if (overdue === '+2') return <>15 seconds are over: +2 seconds.</>;
      return (
        <>
          {describeScramble()} {isNew.value && 'The clock starts with your next turn.'}
        </>
      );
    default:
      if (last) {
        const records = newRecords.value;
        return (
          <>
            {records.length > 0 && <strong class="new-best">New best {listOf(records)}! </strong>}
            {milestone.value !== null && (
              <strong class="new-best">
                {milestone.value === settings.value.goal ? 'You beat your goal of' : 'Your first solve under'} {roundTime(milestone.value)}!{' '}
              </strong>
            )}
            {judged.value !== 'none' && judged.value === last.penalty && (
              <>
                {last.penalty === 'dnf' ? 'DNF: more than 17 seconds of inspection.' : '+2: more than 15 seconds of inspection.'}{' '}
              </>
            )}
            {/* The clock says nothing by itself. */}
            <span class="hidden-text">{formatSolve(last)}, </span>
            {count(last.turns, 'turn')}, {turnsPerSecond(last)} per second
          </>
        );
      }
      return cube.value.isDemo ? (
        <>{words.turnDemo}</>
      ) : null;
  }
}

function Actions({ last }: { last: Solve | null }) {
  const { phase } = watchSession();
  if (!cube.value) return null;
  return (
    <div class="actions">
      {last && (
        <button type="button" class="primary" onClick={() => showSolve(last.id)}>
          Analysis and replay
        </button>
      )}
      {phase === 'solving' ? (
        <button key="discard" type="button" onClick={discard.value}>
          Discard solve <kbd class="keyboard-only">Esc</kbd>
        </button>
      ) : (
        <button key="new" type="button" onClick={() => void newScramble()}>
          New scramble
        </button>
      )}
      {phase === 'scrambling' && isStuck.value && (
        <button type="button" onClick={() => startGuided({ isAsIs: true, isNew: true })}>
          Finish it step by step
        </button>
      )}
      {phase === 'scrambling' && cube.value.isDemo && (
        <button type="button" onClick={scrambleDemo}>
          Scramble for me
        </button>
      )}
      {phase === 'ready' && cube.value.isDemo && demoSolver.value && (
        <button type="button" onClick={demoSolver.value}>
          Solve it for me
        </button>
      )}
    </div>
  );
}

function Results() {
  const list = solves.value;
  const best = bestSolve(list);
  const today = list.filter((solve) => new Date(solve.date).toDateString() === calendarDay.value);
  const rows: [string, ComponentChildren][] = [
    [
      'Best',
      best ? (
        <button type="button" class="link" title="Details of your best solve" onClick={() => showSolve(best.id)}>
          {formatSolve(best)}
        </button>
      ) : (
        '-'
      ),
    ],
    ['Average of 5', formatTime(average(list, 5))],
    ['Average today', formatTime(mean(today))],
  ];
  return (
    <section>
      <dl class="results">
        {rows.map(([name, value]) => (
          <div key={name} data-best={name === 'Best' && !!best}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The rest is one tap away, and the page doesn't get longer with every solve. */
const SHOWN = 10;

function SolveList() {
  const list = solves.value;
  if (list.length === 0) {
    return (
      <section class="list">
        <h2>Solves</h2>
        <p class="muted">{isDemo.value ? "Demo times show up here. They aren't saved." : place.value === 'guest' ? "Your guest's times show up here." : 'Your times show up here.'}</p>
      </section>
    );
  }
  return (
    <section class="list">
      <h2 class="hidden-text">Solves</h2>
      <ol reversed>
        {list
          .slice(-SHOWN)
          .reverse()
          .map((solve, i) => (
            <li key={solve.id}>
              <button type="button" class="row" onClick={() => showSolve(solve.id)}>
                <span>{list.length - i}.</span>
                <b>{formatSolve(solve)}</b>
                <span>{count(solve.turns, 'turn')}</span>
              </button>
            </li>
          ))}
      </ol>
      <a class="show-all" href="#progress/solves/all" onClick={showEverySolve}>
        {list.length > SHOWN ? `All ${list.length} solves` : 'More about your solves'}
        <Icon name="open" />
      </a>
    </section>
  );
}
