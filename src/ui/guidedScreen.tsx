import { useEffect } from 'preact/hooks';
import { caseById } from '../algs/library';
import { OPPOSITE, type Hold } from '../cube/geometry';
import type { Asked } from '../cube/holdCheck';
import { SOLVED, type Turn } from '../cube/model';
import { colorsAt, CORNERS, EDGES } from '../cube/pieces';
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
import { HeldCube, HoldNote } from './holdHint';
import { isHeld } from './holding';
import { Figures, Hero, HowItWorks } from './pageParts';
import { Choice, Icon, leaveButton, tell, useKeys } from './parts';
import { count, formatDate, percent } from './text';
import { SCRAMBLE_HOLD } from './timer';
import { PairPicture, PartPicture } from './trainPictures';
import { AlgSteps, describeTurn, isAtStart, TurnStrip, UndoHint } from './turns';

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
        <HeldCube ask={askedHold()} />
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

/** How to hold the cube before the scramble, before the first step and before each algorithm. */
function askedHold(): Asked | null {
  const { phase, scramble, plan, level, steps, hasTurned, hold, cross } = watchCourse();
  if (guidedRun.value?.result) return null;
  if (phase === 'scramble') return isAtStart(scramble) ? SCRAMBLE_HOLD : null;
  if (phase !== 'solve' || plan?.kind === 'back') return null;
  if (level === 2 && plan) return 'guide' in plan ? (plan.guide.done ? null : plan.guide.hold) : hasTurned ? null : hold;
  return steps.length || hasTurned ? null : { up: OPPOSITE[cross], front: null };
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
            <HoldNote {...SCRAMBLE_HOLD}>{describeTurn(turns[0], SCRAMBLE_HOLD)}.</HoldNote>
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
          {steps.length === 0 && !course.hasTurned && !isHeld.value ? `Turn the cube over so that ${COLOR_NAMES[cross]} is at the bottom. ` : ''}Take your time. There is no clock.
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
        <p class="strip-note">
          {course.hasTurned ? (
            'Any other way is fine as well. The turns follow your cube.'
          ) : (
            <HoldNote {...course.hold} how={`${inFront(course.hold)}.`}>
              Turn along.
            </HoldNote>
          )}
        </p>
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
          {fix.length ? (
            <UndoHint fix={fix} hold={guide.currentHold} then="then go on." />
          ) : guide.done ? (
            `${inFront(guide.currentHold)}.`
          ) : (
            <HoldNote {...guide.hold} how={`${inFront(guide.hold)}.`}>
              Turn along.
            </HoldNote>
          )}
        </p>
      </div>
    </section>
  );
}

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
        <SignButton sign="D4" keyName="R" onClick={goBack}>
          Start this step again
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
    <main class="page">
      <Hero
        text="The way from layer by layer to pairs, on your own cube and without a clock."
        picture={<PairPicture />}
        start={
          <button type="button" class="primary big" onClick={() => startGuided()}>
            {guided.value.length ? 'Start the next one' : 'Start a guided solve'}
          </button>
        }
      >
        <HelpChoice />
        <section class="help-choice">
          <h2>Last layer</h2>
          <Choice label="How to finish the last layer" value={layer} options={[['two', '2-look'], ['full', 'Full']]} onChange={(value) => changeSettings({ layer: value })} />
          <p class="muted">
            {layer === 'two' ? 'Four short looks with the 16 algorithms of 2-look OLL and PLL.' : 'Two looks with all 78 algorithms of full OLL and PLL.'}
          </p>
        </section>
      </Hero>
      {guided.value.length > 0 && <Standing />}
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
      {guided.value.length > 0 && <History />}
      <TheWay />
      <HowItWorks>
        <p>The app follows your cube, knows which pair is the easiest one next, and lights up its pieces. These solves don't count in your times.</p>
      </HowItWorks>
    </main>
  );
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** How much works without help lately. */
function Standing() {
  const list = guided.value.slice(-SHOWN);
  const [alone, all] = [sum(list.map(aloneIn)), sum(list.map((solve) => realSteps(solve).length))];
  return (
    <section class="panel">
      <Figures
        list={[
          { name: 'Guided solves', value: guided.value.length },
          { name: 'Steps on your own', value: percent(alone, all), note: list.length > 1 ? `in your last ${list.length}` : undefined },
          { name: 'In the last one', value: `${aloneIn(list.at(-1)!)} of ${realSteps(list.at(-1)!).length}` },
        ]}
      />
    </section>
  );
}

/** The four parts of a solve with pairs, as far as the cube is done after each. */
function TheWay() {
  const { cross, layer } = settings.value;
  const top = COLOR_NAMES[trainingHold(cross).up];
  const looks = layer === 'two' ? 'two short looks' : 'one look';
  const parts = [
    { part: 'cross', name: 'Cross', about: 'As you know it, but planned before the first turn.' },
    { part: 'pairs', name: 'Four pairs', about: 'A corner and the edge above it go in together. This replaces the corners and the middle layer.' },
    { part: 'oll', name: 'OLL', about: `The whole top turns ${top}, in ${looks}.` },
    { part: 'pll', name: 'PLL', about: `The pieces on top change places, in ${looks}.` },
  ] as const;
  return (
    <section class="panel">
      <h2>What changes from layer by layer</h2>
      <ol class="the-way">
        {parts.map(({ part, name, about }) => (
          <li key={part}>
            <PartPicture part={part} size={92} />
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
