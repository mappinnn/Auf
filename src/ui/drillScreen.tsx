import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { caseById, type SetId } from '../algs/library';
import { attemptsByCase } from '../data/cases';
import type { Attempt } from '../data/records';
import { settings } from '../data/store';
import type { Face, Hold } from '../cube/geometry';
import { applyTurn, SOLVED, type Turn } from '../cube/model';
import type { Stage } from '../cube/stages';
import { meanValue } from '../timer/progress';
import { formatTime } from '../timer/stats';
import { attemptTime, bestOf, isFromMemory, isTest, meanOf, recentTime } from '../train/insights';
import { kindOf, layersOf, type Layer } from '../train/layer';
import { describeDue, type Grade } from '../train/review';
import { FACE_NAMES } from '../train/setup';
import { COLOR_NAMES } from '../view/colors';
import { CasePicture } from './casePicture';
import { clock } from './clock';
import { connect, connecting, cube, notice, receiveTurns, startDemo, canConnect, playDemo } from './cube';
import {
  changeDrill,
  endRun,
  GRADE_SIGNS,
  hasNext,
  isWaiting,
  lastAnswer,
  layers,
  leaveDrill,
  next,
  queue,
  receiver,
  regrade,
  repeat,
  reveal,
  run,
  setUpAgain,
  skip,
  solvedNow,
  watchDrill,
} from './drill';
import { CaseInsights, OUTCOMES } from './insights';
import { HeldCube, HoldNote } from './holdHint';
import { Choice, Icon, leaveButton, RunningText, useKeys } from './parts';
import { count, describeChange } from './text';
import { AlgSteps, describeTurn, isAtStart, TurnStrip, UndoHint } from './turns';

/** What a case asks for. */
export const GOALS: Record<Stage, string> = {
  f2l: 'Put the pair into the slot at the front right',
  'oll-edges': 'Make a cross on top',
  oll: 'Get the whole top in one colour',
  'pll-corners': 'Put the corners in order',
  pll: 'Finish the cube',
};

const GRADES: [Grade, string][] = [
  ['again', 'Again'],
  ['hard', 'Hard'],
  ['good', 'Good'],
  ['easy', 'Easy'],
];

/** One case after another, hands on the cube: set up or pretend, then solve. */
export function DrillScreen() {
  const drill = watchDrill();
  const { phase, revealed, isRunning } = drill;
  useEffect(() => {
    const stop = receiveTurns(receiver);
    return () => {
      stop();
      leaveDrill();
    };
  }, []);
  useKeys((key, event) => {
    if (!cube.value) return;
    const letter = key.toLowerCase();
    if (key === ' ') event.preventDefault(); // the page would scroll
    if (isWaiting()) {
      if (key === ' ' || letter === 'n') next();
      if (letter === 'r') repeat();
    } else if (key === ' ') {
      if (!drill.revealed) reveal();
      else if (drill.started) setUpAgain();
    } else if (letter === 'n' && phase !== 'idle') skip();
  });

  return (
    <div class="workspace drill" onClick={leaveButton} data-phase={cube.value ? phase : 'offline'} data-revealed={revealed} data-running={isRunning}>
      <main>
        {cube.value ? <Task /> : <NoCube />}
        <HeldCube ask={askedHold()} isQuiet={!!run.value?.attempts.length} />
        <RunningText class="clock" role="timer" running={isRunning} read={readClock} />
        <p class="hint" role="status">
          {notice.value || <Hint />}
        </p>
        {run.value?.mode === 'review' && <Grading isOpen={phase !== 'case'} />}
        <div class="actions">{cube.value && isWaiting() ? <AfterCase /> : <DuringCase />}</div>
      </main>
      <aside>
        <Progress />
        <Insights />
        <AttemptList />
      </aside>
    </div>
  );
}

/** How to hold the cube, until the first turn. Later cases of a last layer go on with the cube as it is. */
function askedHold(): Hold | null {
  const { phase, setup, hold, revealed, started, isOnScreen, follows } = watchDrill();
  if (isWaiting()) return null;
  if (phase === 'setup') return isAtStart(setup!.current) ? hold : null;
  if (phase !== 'case' || started || follows) return null;
  if (isOnScreen) return settings.value.basicGrip || !run.value?.attempts.length ? hold : null;
  return revealed ? hold : null;
}

/** What the turns on the buttons mean. Four of a kind go all the way round, so the cube stays as it is. */
const SIGNS = {
  L4: 'Turn the left side all the way round',
  D4: 'Turn the bottom all the way round',
  R4: 'Turn the right side all the way round',
  U2: 'Turn the top halfway round',
  D2: 'Turn the bottom halfway round',
  L2: 'Turn the left side halfway round',
  F2: 'Turn the front halfway round',
  B4: 'Turn the back all the way round',
};

/** Keys that do the same on nearly every page. */
const KEYS: Partial<Record<keyof typeof SIGNS, string>> = {
  L4: 'the space bar',
  D4: 'the space bar once the algorithm is shown',
  R4: 'N',
  U2: 'the space bar',
  D2: 'R',
};

interface SignButtonProps {
  sign: keyof typeof SIGNS | null;
  /** The key for it, if this page has another one. Null if it has none. */
  keyName?: string | null;
  isMain?: boolean;
  onClick(): void;
  children: ComponentChildren;
}

/** A button that shows how to do the same with the cube. */
export function SignButton({ sign, keyName = sign && KEYS[sign], isMain, onClick, children }: SignButtonProps) {
  const title = sign ? SIGNS[sign] + (keyName ? `, or press ${keyName}` : '') : undefined;
  return (
    <button type="button" class={isMain ? 'primary' : ''} title={title} onClick={onClick}>
      {children} {sign && <kbd>{sign}</kbd>}
    </button>
  );
}

const endLabel = () => (run.value?.mode === 'review' ? 'End review' : 'End training');

function DuringCase() {
  const { phase, revealed, started, isOnScreen, knowsSides } = watchDrill();
  const isCase = phase === 'case';
  return (
    <>
      {isCase && !revealed && (
        <SignButton sign="L4" onClick={reveal}>
          Show algorithm
        </SignButton>
      )}
      {isCase && started && (
        <SignButton sign="D4" onClick={setUpAgain}>
          {isOnScreen ? 'Start again' : 'Set up again'}
        </SignButton>
      )}
      {cube.value?.isDemo && <DemoHelp />}
      {cube.value && phase !== 'idle' && (
        <SignButton sign={knowsSides ? 'R4' : null} onClick={skip}>
          Skip
        </SignButton>
      )}
      <button type="button" onClick={endRun}>
        {endLabel()}
      </button>
    </>
  );
}

/** The case is solved, and nothing happens until the user says what comes next. */
function AfterCase() {
  const { knowsSides } = watchDrill();
  const { mode, layer, cases } = run.value!;
  // With a single case, the next one is the same anyway.
  const isSingle = mode === 'train' && !layer && cases.length === 1;
  return (
    <>
      <SignButton sign="U2" isMain onClick={next}>
        {isSingle ? 'Once more' : hasNext() ? 'Next' : 'Finish'}
      </SignButton>
      {mode === 'train' && !isSingle && (
        <SignButton sign="D2" onClick={repeat}>
          Repeat
        </SignButton>
      )}
      <SignButton sign={knowsSides ? 'B4' : null} onClick={endRun}>
        {endLabel()}
      </SignButton>
    </>
  );
}

/** What was solved last, unless it was deleted in the meantime. */
function lastAttempt(): Attempt | undefined {
  const last = solvedNow.value.at(-1);
  return last && last.id === run.value!.attempts.at(-1)?.id ? last : undefined;
}
/** The last layer that was solved as a whole, if it is the last thing that happened. */
const lastLayer = (): Layer | undefined => (run.value?.layer && lastAttempt()?.finish !== undefined ? layersOf(solvedNow.value).at(-1) : undefined);

function readClock(): string {
  const { phase, elapsed } = watchDrill();
  if (phase === 'case' || phase === 'finish') return formatTime(elapsed);
  const [last, layer] = [lastAttempt(), lastLayer()];
  return formatTime(layer?.time ?? (last ? attemptTime(last) : 0));
}

export function NoCube() {
  return (
    <section class="welcome">
      <h1>Connect your cube to go on</h1>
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

/** How to get the angle right, by the turns of the top that have to come first. */
const TOP_FIRST = ['without turning the top first', 'and begin with U', 'and begin with U2', "and begin with U'"];

function Task() {
  const { phase, task, setup, guide, revealed, hold, isLost, isOnScreen, started, shouldBeSolved, rightTop, asking } = watchDrill();
  if (isWaiting()) return <Result />;
  if (phase === 'finish') {
    return (
      <section class="strip">
        <LayerSteps />
        <h1>Line up the top</h1>
        <p class="strip-note">One last turn and the cube is solved.</p>
      </section>
    );
  }
  if (phase === 'idle' || !task) {
    return (
      <section class="strip">
        <p class="strip-note" role="status">
          Looking for a way to the next case
        </p>
      </section>
    );
  }

  if (phase === 'setup') {
    const { current } = setup!;
    return (
      <section class="strip">
        <h1>Set up the {run.value?.layer ? 'last layer' : 'case'}</h1>
        <TurnStrip tracker={current} hold={setup!.hold} label="Turns to the case" />
        <p class={`strip-note ${current.fix.length ? 'warn' : ''}`} role="status">
          <SetupNote />
        </p>
      </section>
    );
  }

  if (!revealed) {
    return (
      <section class="strip">
        <LayerSteps />
        <h1>{GOALS[task.item.stage]}</h1>
        <p class="strip-note">
          {isOnScreen && !started
            ? 'Pretend your cube looks like this one and solve it.'
            : rightTop !== null
              ? `Right algorithm, wrong angle. If ${COLOR_NAMES[hold.front]} was in front, start again ${TOP_FIRST[rightTop]}.`
              : shouldBeSolved
                ? 'Not solved yet. Go on, or turn the bottom all the way round to start again.'
                : 'Stuck? Turn the left side all the way round to see the algorithm.'}
        </p>
      </section>
    );
  }

  return (
    <section class="strip guided">
      <CasePicture item={task.item} size={96} />
      <div>
        <LayerSteps />
        <h1>{task.item.label}</h1>
        <AlgSteps steps={guide!.steps} fix={isLost || asking ? [] : guide!.fix} hold={guide!.currentHold} />
        <p class={`strip-note ${guide!.fix.length && !asking ? 'warn' : ''}`} role="status">
          {asking ? (
            `Keep turning the ${FACE_NAMES[asking.face]} to ${asking.wish === 'again' ? 'start again' : 'skip this case'}, or turn it back.`
          ) : isLost ? (
            <>
              That is far from this algorithm. Finish it your way, or turn the bottom all the way round to start
              the case again.
            </>
          ) : guide!.fix.length ? (
            <UndoHint fix={guide!.fix} hold={guide!.currentHold} then="then go on with the algorithm." />
          ) : guide!.done > 0 ? null : isOnScreen ? (
            <>Pretend your cube looks like this one and turn along.</>
          ) : (
            <HoldNote {...hold}>Turn along.</HoldNote>
          )}
        </p>
      </div>
    </section>
  );
}

/** What just happened, until the user asks for what comes next. */
function Result() {
  const [last, layer] = [lastAttempt(), lastLayer()];
  const isClean = layer ? layer.isClean : last && isFromMemory(last);
  const { mode, cases } = run.value!;
  return (
    <section class="strip result">
      <h1 class={isClean ? 'good' : ''}>
        {isClean && <Icon name="check" />}
        {layer ? 'Cube solved' : last ? caseById(last.caseId)!.label : 'Ready to go on'}
      </h1>
      <p class="strip-note">
        {!hasNext()
          ? 'That was the last one for now. Turn the top halfway round to finish.'
          : mode === 'review' || cases.length === 1
            ? `Turn the top halfway round for ${cases.length === 1 ? 'another try' : 'the next case'}.`
            : 'Turn the top halfway round for the next one, or the bottom to repeat this one.'}
      </p>
    </section>
  );
}

const LOOKS: Partial<Record<SetId, [Stage, string][]>> = {
  oll2: [['oll-edges', 'Edges'], ['oll', 'Corners']],
  pll2: [['pll-corners', 'Corners'], ['pll', 'Edges']],
  oll: [['oll', 'OLL']],
  pll: [['pll', 'PLL']],
};

/** Where the user is in a whole last layer. */
function LayerSteps() {
  const { layer } = run.value!;
  const { task, phase } = watchDrill();
  if (!layer) return null;
  const done = solvedNow.value.filter((attempt) => attempt.layer === layer.id);
  const groups: [string, SetId][] = layer.kind === 'two' ? [['OLL', 'oll2'], ['PLL', 'pll2']] : [['', 'oll'], ['', 'pll']];
  return (
    <ol class="layer-steps" aria-label="Steps of the last layer">
      {groups.flatMap(([name, set]) =>
        LOOKS[set]!.map(([stage, look]) => {
          const isNow = phase === 'case' && task?.item.set === set && task.item.stage === stage;
          const attempt = done.find(({ caseId }) => caseById(caseId)!.set === set && caseById(caseId)!.stage === stage);
          // Everything before the current step without a time was solved already.
          const text = attempt ? formatTime(attemptTime(attempt)) : isNow ? 'now' : isPassed(set, stage) ? 'skip' : '';
          return (
            <li key={set + stage} class={isNow ? 'now' : attempt || text ? 'done' : ''} aria-current={isNow ? 'step' : undefined}>
              <span>
                {name} {look}
              </span>
              <b>{text}</b>
            </li>
          );
        }),
      )}
    </ol>
  );

  function isPassed(set: SetId, stage: Stage): boolean {
    if (phase === 'finish') return true;
    const order = groups.flatMap(([, id]) => LOOKS[id]!.map(([other]) => id + other));
    return order.indexOf(set + stage) < order.indexOf(task!.item.set + task!.item.stage);
  }
}

function SetupNote() {
  const { setup, hold } = watchDrill();
  const { current, hold: seen } = setup!;
  if (current.fix.length) return <UndoHint fix={current.fix} hold={seen} then="then go on with the setup." />;
  if (current.halfway) return <>One more quarter turn of the same side.</>;
  if (current.next > 0) {
    if (seen.front !== setup!.plans[0].hold.front) return <>Following you with {COLOR_NAMES[seen.front]} in front.</>;
    return <>{describeTurn(current.turns[current.next], seen)}.</>;
  }
  return (
    <>
      <HoldNote {...hold}>{describeTurn(current.turns[0], seen)}.</HoldNote>
      {current.turns.length > 14 && ' This way is longer than usual.'}
    </>
  );
}

/** How the last result compares with the ones before it. */
function comparison(time: number, earlier: { usual: number | null; best: number | null; isFirstSession: boolean }): { text: string; isBest: boolean } {
  if (earlier.best !== null && time < earlier.best) {
    // Somebody who is just learning a case beats every try before. That isn't a record yet, and the report doesn't call it one.
    if (earlier.isFirstSession) return { text: 'your fastest one so far', isBest: false };
    return { text: `New best, ${((earlier.best - time) / 1000).toFixed(2)} s faster than before!`, isBest: true };
  }
  const change = earlier.usual === null ? null : describeChange(time - earlier.usual);
  return { text: change ? `${change} than usual` : earlier.usual === null ? '' : 'as fast as usual', isBest: false };
}


function Hint() {
  const { phase } = watchDrill();
  const last = lastAttempt();
  if (!cube.value || phase === 'case' || phase === 'finish') return null;
  if (!last) {
    return cube.value.isDemo ? (
      <>Turn the cube with the keyboard: I K right, J F up, H G front, D E left, S L down, W O back.</>
    ) : null;
  }
  const layer = lastLayer();
  if (layer) {
    const kind = kindOf(layer.attempts);
    const earlier = layers.value.filter(({ id, isClean, attempts: list }) => isClean && id !== layer.id && kindOf(list) === kind);
    const times = earlier.map(({ time }) => time);
    const { text, isBest } = comparison(layer.time, {
      best: times.length ? Math.min(...times) : null,
      // One or two say nothing about what is usual.
      usual: times.length >= 3 ? meanValue(times.slice(-12)) : null,
      isFirstSession: earlier.every(({ attempts: [first] }) => first.session === run.value!.id),
    });
    return (
      <>
        <strong>Last layer</strong> in {count(layer.attempts.length, 'step')}
        {!layer.isClean ? ', but not all from memory' : text && <>, {isBest ? <strong class="good new-best">{text}</strong> : text}</>}
      </>
    );
  }
  const earlier = (attemptsByCase.value.get(last.caseId) ?? []).filter(({ id }) => id !== last.id);
  const best = bestOf(earlier);
  const { text, isBest } = comparison(attemptTime(last), {
    usual: recentTime(earlier),
    best: best && attemptTime(best),
    isFirstSession: !bestOf(earlier.filter(({ session }) => session !== run.value!.id)),
  });
  return (
    <>
      <strong>{caseById(last.caseId)!.label}</strong>, {count(last.turns, 'turn')}
      {last.outcome === 'helped' && ', but not from memory'}
      {last.outcome === 'detour' && ', with a detour'}
      {last.outcome === 'solved' && text && <>, {isBest ? <strong class="good new-best">{text}</strong> : text}</>}
    </>
  );
}

/** The grade of the last review, set by itself and open to correction. */
export function Grading({ isOpen }: { isOpen: boolean }) {
  const { knowsSides } = watchDrill();
  const answer = lastAnswer.value;
  useKeys((key) => {
    const grade = GRADES[Number(key) - 1];
    if (grade && isOpen) regrade(grade[0]);
  });
  // Keeps its place, so that nothing jumps when a case starts or ends.
  /** The turns only count between two cases. */
  const signOf = (grade: Grade) => {
    const face = (Object.keys(GRADE_SIGNS) as Face[]).find((key) => GRADE_SIGNS[key] === grade)!;
    return isWaiting() && (knowsSides || face === 'D') ? `${face}2` : null;
  };
  if (!answer || !isOpen) return <div class="grading" />;
  return (
    <div class="grading">
      <span>
        {caseById(answer.attempt.caseId)!.label}: back {describeDue(answer.card, clock.value)}
      </span>
      <div class="choice" role="group" aria-label="How well did you know it?">
        {GRADES.map(([grade, label], i) => (
          <button type="button" key={grade} aria-pressed={answer.attempt.grade === grade} onClick={() => regrade(grade)}>
            {label} <kbd>{signOf(grade) ?? i + 1}</kbd>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Lets the demo cube do what the screen asks for. */
function DemoHelp() {
  const { phase, setup, guide, facelets } = watchDrill();
  const inHand = (turns: Turn[]) => watchDrill().inHand(turns);
  if (phase === 'setup') {
    return (
      <button type="button" onClick={() => playDemo(setup!.current.remaining)}>
        Set it up for me
      </button>
    );
  }
  if (phase === 'case' && guide) {
    return (
      <button type="button" onClick={() => playDemo(inHand(guide.remaining))}>
        Solve it for me
      </button>
    );
  }
  if (phase === 'finish') {
    const top = (['U', 'R', 'F', 'D', 'L', 'B'] as const)
      .flatMap((face) => ([1, 2, 3] as const).map((amount) => ({ face, amount })))
      .find((turn) => applyTurn(facelets, turn) === SOLVED);
    return (
      <button type="button" onClick={() => top && playDemo(inHand([top]))}>
        Line it up for me
      </button>
    );
  }
  return null;
}

function Progress() {
  watchDrill(); // skipping a case changes the rounds
  const now = run.value;
  if (!now) return null;
  const { mode, rounds, title, layer } = now;
  const attempts = solvedNow.value;
  const tests = attempts.filter(isTest);
  const solved = tests.filter(isFromMemory);
  // With the algorithm on screen, no case is solved from memory, but the times still tell something.
  const usual = meanOf(tests.length ? solved : attempts);
  const done = layer ? layersOf(attempts) : [];
  // Like in the report: one with help says little about how fast somebody is.
  const clean = done.filter(({ isClean }) => isClean).map(({ time }) => time);
  const { learning, due, fresh } = queue.value;
  const { setup, showAlg } = settings.value;
  return (
    <section class="session">
      <h2>{title}</h2>
      {rounds && (
        <>
          <p class="muted">
            Round {rounds.round}: {rounds.done} of {rounds.size}
          </p>
          <div class="meter" role="progressbar" aria-valuemin={0} aria-valuemax={rounds.size} aria-valuenow={rounds.done}>
            <span style={{ width: `${(rounds.done / Math.max(1, rounds.size)) * 100}%` }} />
          </div>
        </>
      )}
      {mode === 'review' && (
        <dl class="counts">
          <div>
            <dt>New</dt>
            <dd>{fresh.length}</dd>
          </div>
          <div>
            <dt>Learning</dt>
            <dd>{learning.length}</dd>
          </div>
          <div>
            <dt>Due</dt>
            <dd>{due.length}</dd>
          </div>
        </dl>
      )}
      <table class="numbers">
        <tbody>
          {layer && (
            <tr>
              <th scope="row">Last layers solved</th>
              <td>{done.length}</td>
            </tr>
          )}
          <tr>
            <th scope="row">From memory</th>
            <td>{tests.length ? `${solved.length} of ${tests.length}` : '-'}</td>
          </tr>
          <tr>
            <th scope="row">{layer ? 'Average last layer' : 'Average time'}</th>
            <td>{formatTime(layer ? (clean.length ? meanValue(clean) : null) : usual)}</td>
          </tr>
        </tbody>
      </table>
      <div class="session-options">
        <Choice
          label="Where cases appear"
          value={setup}
          options={[['cube', 'On my cube'], ['screen', 'On screen only']]}
          onChange={(value) => changeDrill({ setup: value })}
        />
        {mode === 'train' && (
          <label class="check">
            <input type="checkbox" checked={showAlg} onChange={() => changeDrill({ showAlg: !showAlg })} />
            Show algorithms
          </label>
        )}
      </div>
    </section>
  );
}

/** Numbers for the case at hand, or for the last one while the next is being set up. */
function Insights() {
  const { phase, task, revealed } = watchDrill();
  const last = lastAttempt();
  if (phase === 'case' && task) {
    // The name would give the case away, unless there is only one.
    const isSecret = !revealed && run.value!.cases.length !== 1;
    return <CaseInsights key={task.item.id} item={task.item} title="This case" isSecret={isSecret} />;
  }
  if (!last) return null;
  return <CaseInsights key={last.caseId} item={caseById(last.caseId)!} title="Just solved" isSecret={false} />;
}

function AttemptList() {
  const list = solvedNow.value;
  if (list.length === 0) return null;
  return (
    <section class="list">
      <h2>This session</h2>
      <ol reversed>
        {[...list].reverse().map((attempt) => (
          <li key={attempt.id}>
            <AttemptRow attempt={attempt} />
          </li>
        ))}
      </ol>
    </section>
  );
}

export function AttemptRow({ attempt }: { attempt: Attempt }) {
  const item = caseById(attempt.caseId)!;
  return (
    <div class="row attempt">
      <CasePicture item={item} size={40} />
      <span>
        <b>{item.label}</b>
        <small class={isFromMemory(attempt) ? 'good' : isTest(attempt) ? 'bad' : 'muted'}>
          {isFromMemory(attempt) && <Icon name="check" />}
          {OUTCOMES[attempt.outcome]}
        </small>
      </span>
      <b>{formatTime(attemptTime(attempt))}</b>
    </div>
  );
}
