import { useEffect } from 'preact/hooks';
import { caseById } from '../algs/library';
import { FACELETS, OPPOSITE, type Hold } from '../cube/geometry';
import { SOLVED, type Facelets, type Turn } from '../cube/model';
import { CORNERS, CROSS_VIEWS, EDGES, type Piece } from '../cube/pieces';
import type { GuidedSolve, GuidedStep } from '../data/records';
import { changeSettings, guided, removeGuided, settings } from '../data/store';
import type { Plan } from '../guide/course';
import { holdFor } from '../guide/pairs';
import { stepsFor, type GuideStepId } from '../guide/steps';
import { goalOf, hintFor, STEP_NAMES } from '../guide/words';
import { COLOR_NAMES } from '../view/colors';
import { CasePicture, CubePicture } from './casePicture';
import { trainingHold } from '../train/hold';
import { cube, facelets, notice, playDemo, receiveTurns } from './cube';
import { trainCases } from './drill';
import { NoCube, SignButton } from './drillScreen';
import {
  aloneIn,
  endGuided,
  goBack,
  guidedReceiver,
  guidedRun,
  helpedCases,
  leaveGuided,
  nextGuided,
  realSteps,
  setHelp,
  showMore,
  solveAsIs,
  startGuided,
  watchCourse,
} from './guided';
import { Choice, Icon, leaveButton, LiveCube, tell, useKeys } from './parts';
import { count, formatDate } from './text';
import { SCRAMBLE_HOLD } from './timer';
import { AlgSteps, describeTurn, TurnStrip, UndoHint } from './turns';

/** One whole solve, step by step and without a clock. */
export function GuidedScreen() {
  const { phase, level } = watchCourse();
  const isDone = !!guidedRun.value?.result;
  useEffect(() => {
    const stop = receiveTurns(guidedReceiver);
    return () => {
      stop();
      leaveGuided();
    };
  }, []);
  useKeys((key, event) => {
    if (!cube.value) return;
    const letter = key.toLowerCase();
    if (key === ' ') event.preventDefault(); // the page would scroll
    if (isDone) {
      if (key === ' ' || letter === 'n') nextGuided();
    } else if (key === ' ') showMore();
    else if (letter === 'r') goBack();
  });
  return (
    <div class="workspace drill guide" onClick={leaveButton} data-phase={cube.value ? phase : 'offline'} data-level={level}>
      <main>
        {cube.value ? <Task /> : <NoCube />}
        <LiveCube />
        <p class="hint" role="status">
          {notice.value || <Below />}
        </p>
        <div class="actions">{cube.value && isDone ? <AfterSolve /> : <DuringSolve />}</div>
      </main>
      <aside>
        <StepList />
        <HelpChoice />
      </aside>
    </div>
  );
}

const inFront = (hold: Hold) => `Hold the cube with ${COLOR_NAMES[OPPOSITE[hold.up]]} at the bottom and ${COLOR_NAMES[hold.front]} in front`;

function Task() {
  const course = watchCourse();
  const { phase, scramble, plan, level, step, steps, cross, wanted } = course;
  const run = guidedRun.value!;
  if (run.result) return <Result solve={run.result} />;
  if (phase === 'scramble' && scramble) {
    const { fix, halfway, next: at, turns } = scramble;
    return (
      <section class="strip">
        <h1>Scramble the cube</h1>
        <TurnStrip tracker={scramble} hold={SCRAMBLE_HOLD} label="Scramble" />
        <p class={`strip-note ${fix.length ? 'warn' : ''}`} role="status">
          {fix.length ? (
            <UndoHint fix={fix} hold={SCRAMBLE_HOLD} then="then go on with the scramble." />
          ) : halfway ? (
            'One more quarter turn of the same side.'
          ) : at > 0 ? (
            `${describeTurn(turns[at], SCRAMBLE_HOLD)}.`
          ) : (
            'Hold the cube with white on top and green in front.'
          )}
        </p>
      </section>
    );
  }
  if (phase === 'idle') {
    return (
      <section class="strip">
        <p class="strip-note" role="status">
          Looking for a scramble
        </p>
      </section>
    );
  }
  if (plan?.kind === 'back') {
    const { title, look } = hintFor(plan, course.facelets, cross);
    return (
      <section class="strip">
        <h1>{title}</h1>
        <TurnStrip tracker={plan.tracker} hold={course.hold} label="Turns back" />
        <p class="strip-note">{look}</p>
      </section>
    );
  }
  if (wanted) {
    return (
      <section class="strip">
        <p class="strip-note" role="status">
          Looking for the way back
        </p>
      </section>
    );
  }
  if (phase === 'finish') {
    return (
      <section class="strip">
        <h1>Line up the top</h1>
        <p class="strip-note">One last turn and the cube is solved.</p>
      </section>
    );
  }
  if (!plan || level === 0) {
    const pair = steps.filter((done) => done.step === 'pair').length + 1;
    return (
      <section class="strip">
        <h1>{step && goalOf(step, pair, cross)}</h1>
        <p class="strip-note">
          {steps.length === 0 ? `Turn the cube over so that ${COLOR_NAMES[cross]} is at the bottom. ` : ''}Take your time. There is no clock.
        </p>
      </section>
    );
  }
  return level === 1 ? <Look plan={plan} /> : <Turns plan={plan} />;
}

/** Where to look and the idea, but no turns. */
function Look({ plan }: { plan: Plan }) {
  const { facelets: position, cross } = watchCourse();
  const { title, look, idea } = hintFor(plan, position, cross);
  return (
    <section class="strip guided">
      <Picture plan={plan} />
      <div>
        <h1>{title}</h1>
        <p class="strip-note look">{look}</p>
        <p class="strip-note">{idea}</p>
      </div>
    </section>
  );
}

function Turns({ plan }: { plan: Plan }) {
  const course = watchCourse();
  const { title } = hintFor(plan, course.facelets, course.cross);
  if (!('guide' in plan)) {
    return (
      <section class="strip">
        <h1>{title}</h1>
        <TurnStrip tracker={plan.tracker} hold={course.hold} label="Shortest way to the cross" />
        <p class="strip-note">{course.hasTurned ? 'Any other way is fine as well. The turns follow your cube.' : `${inFront(course.hold)}.`}</p>
      </section>
    );
  }
  const { guide } = plan;
  const { fix, steps } = guide;
  const { at, isJoined } = (plan.kind === 'pair' && plan.pair.parts) || { at: 0, isJoined: false };
  const open = steps.findIndex((step) => step.state !== 'done');
  const parts = [
    ...(at ? [{ name: isJoined ? 'Bring them together' : 'Bring them into place', from: 0, to: at }] : []),
    { name: at ? 'Put them in' : '', from: at, to: steps.length },
  ];
  return (
    <section class="strip guided">
      <Picture plan={plan} />
      <div>
        <h1>{title}</h1>
        <div class="alg-parts">
          {parts.map(({ name, from, to }) => (
            <div key={from} data-now={open >= from && open < to}>
              <AlgSteps steps={steps.slice(from, to)} fix={open >= from && open < to ? fix : []} hold={guide.currentHold} label={name || 'Algorithm'} />
              {name && <small>{name}</small>}
            </div>
          ))}
        </div>
        <p class={`strip-note ${fix.length ? 'warn' : ''}`} role="status">
          {fix.length ? <UndoHint fix={fix} hold={guide.currentHold} then="then go on." /> : `${inFront(guide.currentHold)}.`}
        </p>
      </div>
    </section>
  );
}

const colorsAt = (position: Facelets, { stickers }: Piece) => stickers.map((i) => position[i]).sort().join('');

/** The pair from the corner where its slot is, or the case from above. */
function Picture({ plan }: { plan: Plan }) {
  const { lit, start } = watchCourse().picture;
  if (plan.kind === 'case') return <CasePicture item={plan.item} size={112} />;
  if (plan.kind !== 'pair' || !lit) return null;
  const wanted = new Set(lit.map(({ faces }) => [...faces].sort().join('')));
  const stickers = new Set([...EDGES, ...CORNERS].filter((piece) => wanted.has(colorsAt(start, piece))).flatMap((piece) => piece.stickers));
  return <CubePicture facelets={start} hold={holdFor(plan.pair.slot, plan.pair.hold.up)} isLit={(i) => stickers.has(i) || i % 9 === 4} size={124} />;
}

/** What else there is to know, in one line below the cube. */
function Below() {
  const { phase, level, plan, step } = watchCourse();
  const { result } = guidedRun.value!;
  if (!cube.value) return <>Your solve goes on with the same cube.</>;
  if (result) return <>Turn the top halfway round for the next one.</>;
  if (phase !== 'solve' || !step || plan?.kind === 'back') return null;
  if (level === 0) return <>Stuck? Turn any side all the way round, and the app shows you where to look.</>;
  if (level === 1) return <>Do it your way. For the turns, turn any side all the way round once more.</>;
  return null;
}

function DuringSolve() {
  const course = watchCourse();
  const { phase, level, plan, scramble, hasTurned } = course;
  const isSolving = phase === 'solve' && plan?.kind !== 'back';
  const playable = (): Turn[] => {
    if (scramble) return scramble.remaining;
    if (!plan) return [];
    return 'guide' in plan ? plan.guide.remaining : plan.tracker.remaining;
  };
  return (
    <>
      {isSolving && level < 2 && (
        <SignButton sign="L4" onClick={showMore}>
          {level === 0 ? 'Where do I look?' : 'Show the turns'}
        </SignButton>
      )}
      {isSolving && hasTurned && (
        <SignButton sign="D4" onClick={goBack}>
          Start this step over
        </SignButton>
      )}
      {phase === 'scramble' && facelets.value !== SOLVED && (
        <button type="button" onClick={solveAsIs}>
          Start with the cube as it is
        </button>
      )}
      {cube.value?.isDemo && (scramble || (plan && (level === 2 || plan.kind === 'back'))) && (
        <button type="button" onClick={() => playDemo(playable())}>
          Turn it for me
        </button>
      )}
      <button type="button" onClick={endGuided}>
        End
      </button>
    </>
  );
}

const casesWithTurns = ({ steps }: GuidedSolve) => [...new Set(steps.flatMap(({ caseId, help }) => (caseId && help === 2 ? [caseId] : [])))];

function AfterSolve() {
  const cases = casesWithTurns(guidedRun.value!.result!);
  return (
    <>
      <SignButton sign="U2" isMain onClick={nextGuided}>
        Next solve
      </SignButton>
      {cases.length > 0 && (
        <button type="button" onClick={() => trainCases(cases, 'From your guided solve')}>
          Train the {cases.length === 1 ? 'case' : `${cases.length} cases`} you needed turns for
        </button>
      )}
      <SignButton sign="B4" onClick={endGuided}>
        End
      </SignButton>
    </>
  );
}

function Result({ solve }: { solve: GuidedSolve }) {
  const own = realSteps(solve);
  const alone = aloneIn(solve);
  const before = guided.value.filter(({ id }) => id !== solve.id).at(-1);
  const { guide } = settings.value;
  const mostHelp = Math.max(0, ...own.map(({ help }) => help));
  // Whoever got along with less than the app shows by itself is ready for the next stage.
  const easier = own.length > 0 && ((guide === 'turns' && 'look') || (guide === 'look' && mostHelp < 2 && 'ask'));
  return (
    <section class="strip result">
      <h1>
        <Icon name="check" /> {alone === own.length ? 'Solved, all on your own' : alone > 0 ? `Solved, with ${alone} of ${count(own.length, 'step')} on your own` : 'Solved, one step after the other'}
      </h1>
      <ol class="help-row" aria-label="How much help each step had">
        {solve.steps.map((step, i) => (
          <li key={i}>
            <HelpMark step={step} />
            <small>{stepLabel(solve.steps.map(({ step: id }) => id), i)}</small>
          </li>
        ))}
      </ol>
      <p class="strip-note">
        {easier ? (
          <>
            {guide === 'turns' ? 'Next time, try it with a hint first instead of the turns.' : 'The hints were enough for you. Try it without them.'}{' '}
            <button type="button" class="link" onClick={() => setHelp(easier)}>
              {easier === 'look' ? 'Only show where to look' : 'Only help when I ask'}
            </button>
          </>
        ) : before ? (
          `Last time it was ${aloneIn(before)} of ${realSteps(before).length}.`
        ) : (
          'This is where you can see from now on how much you do on your own.'
        )}
      </p>
    </section>
  );
}

const HELP_WORDS = ['On your own', 'With a hint', 'With the turns'];
const describeStep = ({ help, turns }: GuidedStep) => (turns === 0 ? 'Done already' : HELP_WORDS[help]);

/** A sticker that is full when a step was done alone. */
function HelpMark({ step }: { step: GuidedStep }) {
  return <i class="help-mark" data-help={step.turns === 0 ? 'none' : step.help} role="img" aria-label={describeStep(step)} title={describeStep(step)} />;
}

/** "Pair 2", but "OLL" without a number. */
function stepLabel(ids: GuideStepId[], at: number): string {
  const id = ids[at];
  return id === 'pair' ? `Pair ${ids.slice(0, at + 1).filter((other) => other === 'pair').length}` : STEP_NAMES[id];
}

function StepList() {
  const { steps, stepIds, phase } = watchCourse();
  const { result } = guidedRun.value!;
  const done = result?.steps ?? steps;
  const ids = result ? result.steps.map(({ step }) => step) : phase === 'idle' ? stepsFor(settings.value.layer) : stepIds;
  const isSolving = phase === 'solve';
  return (
    <section class="guide-steps">
      <h2>Your solve</h2>
      <ol>
        {ids.map((_, i) => (
          <li key={i} class={i < done.length ? 'done' : i === done.length && isSolving ? 'now' : ''} aria-current={i === done.length && isSolving ? 'step' : undefined}>
            {i < done.length ? <HelpMark step={done[i]} /> : <i class="help-mark" data-help="open" />}
            <span>{stepLabel(ids, i)}</span>
            {i < done.length && (
              <small>
                {describeStep(done[i])}
                {done[i].turns > 0 && `, ${count(done[i].turns, 'turn')}`}
              </small>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

const HELP_OPTIONS: ['ask' | 'look' | 'turns', string][] = [
  ['ask', 'Nothing'],
  ['look', 'Where to look'],
  ['turns', 'Every turn'],
];
const HELP_ABOUT = {
  ask: 'You solve on your own. When you are stuck, ask for a hint, and once more for the turns.',
  look: 'Every step begins with the pieces to look at and the idea. The turns come when you ask.',
  turns: 'Every step begins with its turns. Good for the first solves with pairs.',
};

function HelpChoice() {
  const { guide } = settings.value;
  return (
    <section class="help-choice">
      <h2>Show me at each step</h2>
      <Choice label="Help at each step" value={guide} options={HELP_OPTIONS} onChange={setHelp} />
      <p class="muted">{HELP_ABOUT[guide]}</p>
    </section>
  );
}

const SHOWN = 12;

/** The page before and after guided solves. */
export function GuidedPage() {
  const { layer } = settings.value;
  const cases = helpedCases.value.slice(0, 8);
  return (
    <>
      <section class="panel">
        <header>
          <h2>Solve with pairs, step by step</h2>
          <button type="button" class="primary" onClick={() => startGuided()}>
            {guided.value.length ? 'Start the next one' : 'Start a guided solve'}
          </button>
        </header>
        <div class="guide-options">
          <HelpChoice />
          <section class="help-choice">
            <h2>Last layer</h2>
            <Choice label="How to finish the last layer" value={layer} options={[['two', '2-look'], ['full', 'Full']]} onChange={(value) => changeSettings({ layer: value })} />
            <p class="muted">
              {layer === 'two' ? 'Four short looks with the 16 algorithms of 2-look OLL and PLL.' : 'Two looks with all 78 algorithms of full OLL and PLL.'}
            </p>
          </section>
        </div>
        <p class="muted">The app follows your cube, knows which pair is the easiest one next, and lights up its pieces. These solves don't count in your times.</p>
      </section>
      <TheWay />
      {guided.value.length > 0 && <History />}
      {cases.length > 0 && (
        <section class="panel">
          <header>
            <h2>What you needed the turns for</h2>
            <button type="button" onClick={() => trainCases(cases, 'From your guided solves')}>
              Train {cases.length === 1 ? 'this case' : `these ${cases.length}`}
            </button>
          </header>
          <ul class="helped-cases">
            {cases.map((id) => (
              <li key={id}>
                <CasePicture item={caseById(id)!} size={72} />
                <span>{caseById(id)!.label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** The four parts of a solve with pairs, as far as the cube is done after each. */
function TheWay() {
  const { cross } = settings.value;
  const hold = trainingHold(cross);
  const { layer } = settings.value;
  const top = COLOR_NAMES[hold.up];
  const isBelow = ({ piece }: (typeof FACELETS)[number], layers: number) => {
    const [x, y, z] = piece;
    const height = { U: y, D: -y, R: x, L: -x, F: z, B: -z }[cross];
    return height > 0 || (layers === 2 && height === 0);
  };
  const crossEdges = new Set(CROSS_VIEWS[cross].crossEdges.flatMap(({ stickers }) => stickers));
  const isCentre = (i: number) => i % 9 === 4;
  const parts: { name: string; about: string; hold: Hold; isLit: (i: number) => boolean }[] = [
    { name: 'Cross', about: 'As you know it, but planned before the first turn.', hold: { up: cross, front: hold.front }, isLit: (i) => crossEdges.has(i) || isCentre(i) },
    { name: 'Four pairs', about: 'A corner and the edge above it go in together. This replaces the corners and the middle layer.', hold, isLit: (i) => isBelow(FACELETS[i], 2) || isCentre(i) },
    { name: 'OLL', about: `The whole top turns ${top}, in ${layer === 'two' ? 'two short looks' : 'one look'}.`, hold, isLit: (i) => isBelow(FACELETS[i], 2) || isCentre(i) || FACELETS[i].face === hold.up },
    { name: 'PLL', about: `The pieces on top change places, in ${layer === 'two' ? 'two short looks' : 'one look'}.`, hold, isLit: () => true },
  ];
  return (
    <section class="panel">
      <h2>What changes from layer by layer</h2>
      <ol class="the-way">
        {parts.map(({ name, about, ...picture }) => (
          <li key={name}>
            <CubePicture facelets={SOLVED} size={92} {...picture} />
            <div>
              <b>{name}</b>
              <p class="muted">{about}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Columns for both ways to finish, so that all solves line up. */
const COLUMNS = stepsFor('two');

function History() {
  const list = guided.value.slice(-SHOWN).reverse();
  return (
    <section class="panel">
      <header>
        <h2>Your guided solves</h2>
        <ul class="legend help-legend">
          {HELP_WORDS.map((words, help) => (
            <li key={words}>
              <i class="help-mark" data-help={help} /> {words}
            </li>
          ))}
        </ul>
      </header>
      <div class="table-scroll">
        <table class="numbers help-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              {COLUMNS.map((_, i) => (
                <th scope="col" key={i}>
                  {stepLabel(COLUMNS, i)}
                </th>
              ))}
              <th scope="col">On your own</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((solve) => (
              <tr key={solve.id}>
                <th scope="row">{formatDate(solve.date)}</th>
                {inColumns(solve).map((step, i) => (
                  <td key={i}>{step && <HelpMark step={step} />}</td>
                ))}
                <td>
                  <b>{aloneIn(solve)}</b> of {realSteps(solve).length}
                </td>
                <td>
                  <button type="button" class="quiet" aria-label="Delete this guided solve" onClick={() => tell('Guided solve deleted.', removeGuided(solve.id))}>
                    <Icon name="close" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function inColumns({ steps }: GuidedSolve): (GuidedStep | null)[] {
  const left = [...steps];
  return COLUMNS.map((id) => (left[0]?.step === id ? left.shift()! : null));
}
