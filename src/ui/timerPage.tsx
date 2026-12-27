import { useEffect, useReducer } from 'preact/hooks';
import { isDemo, place, settings, solves } from '../data/store';
import { average, bestAverage, bestSingle, finalTime, formatSolve, formatTime, mean } from '../timer/stats';
import { BreakdownSummary } from './breakdown';
import { canConnect, connect, connecting, cube, notice, receiveTurns, startDemo } from './cube';
import { calendarDay } from './clock';
import { CoachNote } from './coach';
import { roundTime } from './goal';
import { GoalLine } from './goalLine';
import { HeldCube, HoldNote } from './holdHint';
import { Icon, leaveButton, RunningText, useKeys, useNarrow } from './parts';
import { SlowCases } from './slowCases';
import { turnsPerSecond } from './solveDialog';
import { showEverySolve } from './solvesTab';
import { count, inSeconds, listOf } from './text';
import {
  backOnTrack,
  canSolveNow,
  fastest,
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
  useOwnScramble,
  watchSession,
} from './timer';
import { describeTurn, isAtStart, TurnStrip, UndoHint } from './turns';
import { showSolve } from './windows';

export function TimerPage() {
  const { phase: sessionPhase } = watchSession();
  const isOverdue = useOverdue();
  useEffect(() => {
    const stop = receiveTurns(receiver);
    return () => {
      stop();
      leaveTimer();
    };
  }, []);
  useKeys((key) => {
    if (key === 'Escape' && session.phase === 'solving') void newScramble();
  });
  useInspectionCalls();

  const phase = cube.value ? sessionPhase : 'offline';
  const last = lastSolve.value;
  const showsLast = last && phase !== 'ready' && phase !== 'solving';
  return (
    <div class="workspace" onClick={leaveButton} data-phase={phase} data-overdue={isOverdue}>
      <main>
        {cube.value && <h1 class="hidden-text">Timer</h1>}
        {cube.value ? <Scramble /> : <Welcome />}
        <HeldCube ask={phase === 'scrambling' && isAtStart(session.tracker) ? SCRAMBLE_HOLD : null} />
        <RunningText class="clock" role="timer" running={phase === 'solving' || phase === 'ready'} read={readClock} />
        <p class="hint" role="status">
          <Hint isOverdue={isOverdue} />
        </p>
        {showsLast && <BreakdownSummary solve={last} />}
        <Actions />
      </main>
      <aside>
        <Results />
        {showsLast && <CoachNote solve={last} />}
        {showsLast && <SlowCases solve={last} />}
        <GoalLine last={last} />
        <SolveList />
      </aside>
    </div>
  );
}

/** Whether the inspection took too long. Nothing else happens at that moment, so it needs its own alarm. */
function useOverdue(): boolean {
  const left = watchSession().inspectionLeft;
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const isRunning = left !== null && left > 0;
  useEffect(() => {
    if (!isRunning) return;
    const alarm = setTimeout(redraw, session.inspectionLeft! + 1);
    return () => clearTimeout(alarm);
  }, [isRunning]);
  return left !== null && left <= 0;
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
  }, [isOn]);
}

function readClock(): string {
  const { phase, elapsed, inspectionLeft: left } = watchSession();
  if (phase === 'solving') return formatTime(elapsed);
  if (left !== null) return left > 0 ? String(Math.ceil(left / 1000)) : left > -2000 ? '+2' : 'DNF';
  if (phase !== 'ready' && lastSolve.value) return formatSolve(lastSolve.value);
  return '0.00';
}

function Scramble() {
  const { tracker } = watchSession();
  return (
    <section class="strip">
      {tracker && <TurnStrip tracker={tracker} hold={SCRAMBLE_HOLD} label="Scramble" />}
      <p class={`strip-note ${tracker?.fix.length ? 'warn' : ''}`} role="status">
        <ScrambleNote />
      </p>
    </section>
  );
}

function ScrambleNote() {
  const { tracker, phase } = watchSession();
  if (phase === 'idle') return <>Preparing a scramble</>;
  if (!tracker) return null;
  if (tracker.fix.length) {
    return <UndoHint fix={tracker.fix} hold={SCRAMBLE_HOLD} then="then go on with the scramble." />;
  }
  const next = tracker.turns[tracker.next];
  if (rerouted.value) return <>That was far off, so here is a new way to the same scramble.</>;
  if (backOnTrack.value && next) return <>Back on track. Go on from here.</>;
  if (tracker.halfway) return <>One more quarter turn of the same side.</>;
  if (tracker.next === 0) return <HoldNote {...SCRAMBLE_HOLD}>{describeTurn(next, SCRAMBLE_HOLD)}.</HoldNote>;
  return <>{describeTurn(next, SCRAMBLE_HOLD)}.</>;
}

function Welcome() {
  return (
    <section class="welcome">
      <h1>Connect your cube to start</h1>
      <p>
        {canConnect
          ? 'Turn a side to wake it, then pick it from the list.'
          : "This browser can't connect to Bluetooth devices. Open this page in Chrome or Edge."}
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
  const now = `Scrambled in ${inSeconds(time)}`;
  if (best === null) return `${now}.`;
  return time < best ? `${now}, your best so far.` : `${now}, your best is ${inSeconds(best)}.`;
}

function Hint({ isOverdue }: { isOverdue: boolean }) {
  const { phase, turnCount } = watchSession();
  if (notice.value) return <>{notice.value}</>;
  if (!cube.value) return null;
  const last = lastSolve.value;
  switch (phase) {
    case 'solving':
      // Nobody wants to hear every single turn.
      return <span aria-hidden="true">{count(turnCount, 'turn')}</span>;
    case 'ready':
      return isOverdue ? <>Inspection is over. Start now.</> : <>{describeScramble()} The clock starts with your next turn.</>;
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
            {count(last.turns, 'turn')}, {turnsPerSecond(last)} per second.{' '}
            <button type="button" class="link" onClick={() => showSolve(last.id)}>
              Analysis and replay
            </button>
          </>
        );
      }
      return cube.value.isDemo ? (
        <>Turn the cube with the keyboard: I K right, J F up, H G front, D E left, S L down, W O back.</>
      ) : null;
  }
}

function Actions() {
  const { phase } = watchSession();
  if (!cube.value) return null;
  return (
    <div class="actions">
      {phase === 'solving' ? (
        <button key="discard" type="button" onClick={() => void newScramble()}>
          Discard solve <kbd>Esc</kbd>
        </button>
      ) : (
        <button key="new" type="button" onClick={() => void newScramble()}>
          New scramble
        </button>
      )}
      {phase === 'scrambling' && (
        <button type="button" disabled={!canSolveNow.value} title={canSolveNow.value ? undefined : 'Mix the cube first'} onClick={useOwnScramble}>
          <span>
            Use my own<span class="on-wide"> scramble</span>
          </span>
        </button>
      )}
      {phase === 'scrambling' && cube.value.isDemo && (
        <button type="button" onClick={scrambleDemo}>
          Scramble for me
        </button>
      )}
    </div>
  );
}

function Results() {
  const list = solves.value;
  const todays = list.filter((solve) => new Date(solve.date).toDateString() === calendarDay.value);
  const rows: [string, number | null, number | null][] = [
    ['Time', list.length ? finalTime(list.at(-1)!) : null, bestSingle(list)],
    ['Average of 5', average(list, 5), bestAverage(list, 5)],
    ['Average of 12', average(list, 12), bestAverage(list, 12)],
  ];
  return (
    <section>
      <table class="numbers">
        <thead>
          <tr>
            <td />
            <th scope="col">Now</th>
            <th scope="col">Best</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, now, best]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{formatTime(now)}</td>
              <td>{formatTime(best)}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">Mean today</th>
            <td>{formatTime(mean(todays))}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </section>
  );
}

/** The rest is one tap away, and the page doesn't get longer with every solve. */
const SHOWN = { wide: 8, narrow: 4 };

function SolveList() {
  const list = solves.value;
  const most = useNarrow() ? SHOWN.narrow : SHOWN.wide;
  return (
    <section class="list">
      <h2 class={list.length ? 'hidden-text' : undefined}>Solves</h2>
      {list.length === 0 && (
        <p class="muted">{isDemo.value ? "Demo times show up here. They aren't saved." : place.value === 'guest' ? "Your guest's times show up here." : 'Your times show up here.'}</p>
      )}
      <ol reversed>
        {list
          .slice(-most)
          .reverse()
          .map((solve, i) => (
            <li key={solve.id}>
              <button type="button" class="row" onClick={() => showSolve(solve.id)}>
                <span>{list.length - i}.</span>
                <b>{formatSolve(solve)}</b>
                <span>
                  {count(solve.turns, 'turn')}, {turnsPerSecond(solve)}/s
                </span>
              </button>
            </li>
          ))}
      </ol>
      {list.length > 0 && (
        <a class="show-all" href="#progress/solves/all" onClick={showEverySolve}>
          {list.length > most ? `All ${list.length} solves` : 'More about your solves'}
          <Icon name="open" />
        </a>
      )}
    </section>
  );
}
