import type { ComponentChildren } from 'preact';
import { computed } from '@preact/signals';
import { LEVELS, passedLevels } from '../cross/levels';
import { LEAST_GOAL, MOST_GOAL } from '../data/records';
import { changeSettings, crosses, isDemo, place, settings, solves } from '../data/store';
import { STAGE_NAMES, STAGES, stageTimes } from '../timer/breakdown';
import { turningTime, type Exercise, type SolveFacts } from '../timer/coach';
import { milestones, planFor, RECENT, solvesToGo, standingOf, STICKERS, TARGET_SHARES, type PlanItem, type Standing } from '../timer/goal';
import { totalOf } from '../timer/pauses';
import { shortTime } from '../timer/curve';
import { meanName, rollingMean, windowFor } from '../timer/progress';
import { finalTime, formatTime, roundMean, type Solve } from '../timer/stats';
import { ChartCard, LineChart } from './charts';
import { exerciseName, startExercise } from './coach';
import { factsOf, knowledge } from './facts';
import { GoalCube } from './goalCube';
import { Icon } from './parts';
import { goTo } from './route';
import { axisTime, capital, count, formatDate, percent, shortDate } from './text';

/** "1:31" or "45 s". Nobody thinks about their goal in hundredths. */
export const roundTime = (ms: number): string => axisTime(Math.round(ms / 1000) * 1000, 1000);
/** Seconds that are still missing. */
export const secondsLeft = (now: number, goal: number): number => Math.max(1, Math.round(now / 1000) - goal / 1000);

const finished = computed(() => solves.value.filter((solve) => Number.isFinite(finalTime(solve))));
export const finishedTimes = computed(() => finished.value.map(finalTime));
export const standing = computed(() => standingOf(finishedTimes.value, settings.value.goal));

/** So many solves with a recording tell where the time goes. */
const ANALYSED = 12;
/** Only the latest solves are searched for them. */
const SEARCHED = 60;
const analysed = computed(() =>
  solves.value
    .slice(-SEARCHED)
    .flatMap((solve): { solve: Solve; facts: SolveFacts }[] => {
      const facts = factsOf(solve);
      return facts ? [{ solve, facts }] : [];
    })
    .slice(-ANALYSED),
);
const plan = computed(() => planFor(analysed.value.map(({ facts }) => facts), knowledge.value));

export function GoalPage() {
  const now = standing.value;
  return (
    <main class="page goal">
      <Hero now={now} />
      {isDemo.value && <p class="muted">You're using the demo cube, so this is only about its solves.</p>}
      {place.value === 'guest' && <p class="muted">This is only about the solves of your guest.</p>}
      {now && <Next now={now} />}
      <TimeLost />
      <Skills />
      {now && <Way />}
      <p class="muted source">
        The split and the order of the steps are rules of thumb, from{' '}
        <a href="https://speedcubeshop.com/a/blog/sub-1-minute-on-3x3" target="_blank" rel="noreferrer">
          SpeedCubeShop
        </a>{' '}
        and{' '}
        <a href="https://www.kewbz.co.uk/pages/50-60s-how-to-get-faster" target="_blank" rel="noreferrer">
          Kewbz
        </a>
        . The seconds are estimates from your own solves.
      </p>
    </main>
  );
}

const GOALS = [180, 150, 120, 105, 90, 75, 60, 50, 45, 40, 35, 30, 25, 20, 15, 10].map((seconds) => seconds * 1000).filter((goal) => goal >= LEAST_GOAL && goal <= MOST_GOAL);

function GoalChoice() {
  const { goal } = settings.value;
  const options = GOALS.includes(goal) ? GOALS : [...GOALS, goal].sort((a, b) => b - a);
  return (
    <label class="goal-choice">
      Goal
      <select value={goal} onChange={(event) => changeSettings({ goal: Number(event.currentTarget.value) })}>
        {options.map((option) => (
          <option key={option} value={option}>
            {roundTime(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

function Hero({ now }: { now: Standing | null }) {
  const { goal } = settings.value;
  const latest = Math.min(RECENT, finished.value.length);
  return (
    <section class="panel goal-hero" data-reached={!!now?.isReached}>
      <GoalCube count={now?.stickers ?? 0} size={250} showsNext={!!now && !now.isReached} />
      <div class="goal-text">
        <GoalChoice />
        {!now ? (
          <>
            <h1>{roundTime(goal)} is the goal</h1>
            <p>Solve your cube once, and this page shows how far you are and what brings you closer.</p>
            <button type="button" class="primary" onClick={() => goTo('timer')}>
              Go to the timer
            </button>
          </>
        ) : (
          <>
            <h1>
              {now.isReached ? (
                <>You made it to {roundTime(goal)}</>
              ) : (
                <>
                  <span class="goal-left">{secondsLeft(now.now, goal)}</span> {secondsLeft(now.now, goal) === 1 ? 'second' : 'seconds'} to go
                </>
              )}
            </h1>
            <p class="goal-now">
              {latest === 1 ? (
                <>
                  Your first solve took <b>{formatTime(now.best)}</b>.
                </>
              ) : (
                <>
                  You solve in <b>{roundTime(now.now)}</b> on average over your last {latest}, and your best is <b>{formatTime(now.best)}</b>.
                </>
              )}
            </p>
            <Encouragement now={now} />
          </>
        )}
      </div>
      {now && <Road now={now} />}
    </section>
  );
}

/** Something true that helps to go on. The most encouraging first. */
function Encouragement({ now }: { now: Standing }) {
  const { goal } = settings.value;
  const last = analysed.value.at(-1);
  const hands = last && last.facts.time > goal ? turningTime(last.facts) : null;
  const lines: string[] = [];
  if (now.isReached) {
    const nextGoal = GOALS.find((option) => option < now.now - 1000);
    return (
      <p class="goal-cheer">
        All {STICKERS} stickers have their colours, not only on one lucky solve but on average.{' '}
        {nextGoal && (
          <button type="button" class="link" onClick={() => changeSettings({ goal: nextGoal })}>
            Go for {roundTime(nextGoal)} next
          </button>
        )}
      </p>
    );
  }
  if (now.best <= goal) lines.push(`You have already done it once, in ${formatTime(now.best)}. Now make it a habit.`);
  else if (hands !== null && hands <= goal) {
    lines.push(`Your hands are fast enough already: without the long stops, your last solve would have taken ${roundTime(hands)}.`);
  }
  if (now.first !== null && now.first - now.now >= 1000) {
    lines.push(`You are ${count(Math.round((now.first - now.now) / 1000), 'second')} faster than in your first solves.`);
  }
  return (
    <>
      {lines.slice(0, 2).map((line) => (
        <p class="goal-cheer" key={line}>
          {line}
        </p>
      ))}
      <p class="muted">
        {now.stickers} of {STICKERS} stickers have their colour. The next one comes with an average of {formatTime(now.next)}.
      </p>
    </>
  );
}

/** The way from far away to the goal, with everything passed so far. */
function Road({ now }: { now: Standing }) {
  const { goal } = settings.value;
  const list = milestones(goal, now.from);
  const at = (time: number) => Math.max(0, Math.min(100, ((now.from - time) / (now.from - goal)) * 100));
  const every = Math.ceil(list.length / 7);
  const you = at(now.now);
  const best = at(now.best);
  const side = (place: number) => (place > 85 ? 'left' : place < 12 ? 'right' : '');
  // Close to each other, the label of the best time moves out of the way of the line. At the end there is no way out.
  const isClose = best - you < 14;
  const isSame = best - you < 2;
  return (
    <div class="road" role="img" aria-label={`From ${roundTime(now.from)} to ${roundTime(goal)}: you are at ${roundTime(now.now)}, your best is ${roundTime(now.best)}`}>
      {!isSame && !(isClose && best > 85) && (
        <span class="road-mark best" data-side={isClose ? 'right' : side(best)} style={{ left: `${best}%` }}>
          <span>Best {roundTime(now.best)}</span>
        </span>
      )}
      <span class="road-mark you" data-side={side(you)} style={{ left: `${you}%` }}>
        <span>You {roundTime(now.now)}</span>
      </span>
      <div class="road-track">
        <i class="road-best" style={{ width: `${best}%` }} />
        <i class="road-done" style={{ width: `${you}%` }} />
      </div>
      <ol class="road-steps">
        {list.map((time, i) => (
          <li key={time} class={`${now.best < time ? 'done' : ''} ${time === goal ? 'goal' : ''}`} style={{ left: `${at(time)}%` }}>
            {(list.length - 1 - i) % every === 0 && roundTime(time)}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** So many solves with a recording give a fair picture. */
const ENOUGH = 5;

/** What to do now: the one thing that brings the most, and what comes after it. */
function Next({ now }: { now: Standing }) {
  const [first, ...others] = plan.value;
  const missing = ENOUGH - analysed.value.length;
  if (!first) {
    return (
      <section class="panel goal-next">
        <h2>Do this next</h2>
        <h3 class="goal-step">{analysed.value.length ? 'Keep solving' : 'Do a solve with your cube'}</h3>
        <p>
          {analysed.value.length
            ? 'Nothing stands out in your last solves. More solves make everything a little faster.'
            : 'The app needs one solve with all its turns to see where your time goes.'}
        </p>
        <div class="actions start">
          <button type="button" class="primary" onClick={() => goTo('timer')}>
            Go to the timer
          </button>
        </div>
      </section>
    );
  }
  return (
    <section class="panel goal-next">
      <h2>Do this next</h2>
      <PlanStep item={first} isMain />
      {others.length > 0 && (
        <ol class="goal-later" aria-label="After that">
          {others.slice(0, 2).map((item) => (
            <li key={item.advice.topic}>
              <PlanStep item={item} />
            </li>
          ))}
        </ol>
      )}
      {missing > 0 && (
        <p class="muted">
          This comes from {count(analysed.value.length, 'solve')} so far. {count(missing, 'more solve')} will make it more reliable.
        </p>
      )}
      {!now.isReached && missing <= 0 && <p class="muted">Seen over your last {count(analysed.value.length, 'solve')}.</p>}
    </section>
  );
}

function PlanStep({ item: { advice, saves, from }, isMain = false }: { item: PlanItem; isMain?: boolean }) {
  const { solve } = analysed.value[from];
  return (
    <div class={`plan-step ${isMain ? 'main' : ''}`}>
      <p class="plan-saves">
        <b>{Math.round(saves / 1000)} s</b>
        <span>possible</span>
      </p>
      <div>
        <h3 class="goal-step">{advice.title}</h3>
        <p>{advice.text}</p>
      </div>
      <button type="button" class={isMain ? 'primary' : ''} onClick={() => startExercise(advice.exercise, solve)}>
        {exerciseName(advice.exercise)}
      </button>
    </div>
  );
}

/** Where the seconds are: a solve of now above one at the goal, step by step. */
function TimeLost() {
  const list = analysed.value;
  if (list.length === 0) return null;
  const { goal } = settings.value;
  const times = list.map(({ facts }) => stageTimes(facts.breakdown));
  const now = STAGES.map((stage) => times.reduce((sum, item) => sum + item[stage], 0) / times.length);
  const target = STAGES.map((stage) => goal * TARGET_SHARES[stage]);
  const total = now.reduce((a, b) => a + b, 0);
  const widest = Math.max(total, goal);
  const edges = (values: number[]) => values.reduce<number[]>((sums, value) => [...sums, sums.at(-1)! + value], [0]).map((value) => (value / widest) * 1000);
  const [above, below] = [edges(now), edges(target)];
  const share = (value: number) => `${(value / widest) * 100}%`;
  return (
    <section class="panel time-lost">
      <header>
        <h2>Where the seconds are</h2>
        <span class="muted">{list.length === 1 ? 'Your last recorded solve' : `Mean of your last ${list.length} recorded solves`}</span>
      </header>
      <div class="lost-picture" aria-hidden="true">
        <div class="lost-row">
          <span>Now {roundTime(total)}</span>
        </div>
        <div class="lost-bar">
          {STAGES.map((stage, i) => (
            <span key={stage} data-step={stage} style={{ width: share(now[i]) }}>
              {now[i] / widest > 0.09 && roundTime(now[i])}
            </span>
          ))}
        </div>
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
          {STAGES.map((stage, i) => (
            <polygon key={stage} data-step={stage} points={`${above[i]},0 ${above[i + 1]},0 ${below[i + 1]},100 ${below[i]},100`} />
          ))}
        </svg>
        <div class="lost-bar">
          {STAGES.map((stage, i) => (
            <span key={stage} data-step={stage} style={{ width: share(target[i]) }}>
              {target[i] / widest > 0.07 && roundTime(target[i])}
            </span>
          ))}
          {total > goal && total - goal > widest * 0.12 && <em>{secondsLeft(total, goal)} s less</em>}
        </div>
        <div class="lost-row">
          <span>Goal {roundTime(goal)}</span>
        </div>
      </div>
      <dl class="lost-list">
        {STAGES.map((stage, i) => {
          const gap = Math.round((now[i] - target[i]) / 1000);
          return (
            <div key={stage} data-step={stage}>
              <dt>
                <i class="swatch" /> {STAGE_NAMES[stage]}
              </dt>
              <dd>
                <b>{gap > 0 ? `${gap} s to find` : 'Fast enough'}</b>
                <small>
                  {roundTime(now[i])} now, {roundTime(target[i])} for the goal
                </small>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

/** Most crosses in solves need no more than this level trains. */
const CROSS_LEVELS = LEVELS.length - 1;
const LATEST = 5;
/** Whoever turns this much of the time looks ahead well. */
const TURNING = 0.7;

function Skills() {
  const { known, all } = knowledge.value;
  const { goal } = settings.value;
  const passed = Math.min(CROSS_LEVELS, passedLevels(crosses.value));
  const recent = analysed.value.slice(-LATEST);
  const looks = recent.filter(({ facts }) => facts.breakdown.hasLooks).length;
  const time = recent.reduce((sum, { facts }) => sum + facts.time, 0);
  // In whole percent, as it is shown.
  const turning = time ? Math.round(100 - (recent.reduce((sum, { facts }) => sum + totalOf(facts.pauses), 0) / time) * 100) / 100 : 0;
  return (
    <section class="panel">
      <header>
        <h2>What you need for {roundTime(goal)}</h2>
        <span class="muted">Full rings are done</span>
      </header>
      <ul class="skills">
        <Skill name="A short cross" value={passed / CROSS_LEVELS} center={`${passed}/${CROSS_LEVELS}`} exercise={{ kind: 'cross' }}>
          {passed ? `${count(passed, 'level')} of the cross trainer done` : 'Start with 2 to 3 turns'}
        </Skill>
        <Skill name="2-look OLL" value={known.oll2 / all.oll2} center={`${known.oll2}/${all.oll2}`} exercise={{ kind: 'set', set: 'oll2' }}>
          {known.oll2 === all.oll2 ? 'You know every case' : 'Cases you know from memory'}
        </Skill>
        <Skill name="2-look PLL" value={known.pll2 / all.pll2} center={`${known.pll2}/${all.pll2}`} exercise={{ kind: 'set', set: 'pll2' }}>
          {known.pll2 === all.pll2 ? 'You know every case' : 'Cases you know from memory'}
        </Skill>
        <Skill name="Both in your solves" value={recent.length ? looks / LATEST : 0} center={`${looks}/${LATEST}`} exercise={{ kind: 'layers' }}>
          {looks === LATEST ? 'You use them every time' : `Solves of the last ${LATEST} with OLL and PLL`}
        </Skill>
        <Skill name="Keep turning" value={turning / TURNING} center={recent.length ? percent(turning, 1) : '-'} exercise={null}>
          {!recent.length ? 'Shows up after a solve' : turning >= TURNING ? `You turn ${percent(turning, 1)} of the time` : `of the time you turn. Aim for ${percent(TURNING, 1)}`}
        </Skill>
      </ul>
    </section>
  );
}

const RADIUS = 34;
const ROUND = 2 * Math.PI * RADIUS;

function Skill({ name, value, center, exercise, children }: { name: string; value: number; center: string; exercise: Exercise | null; children: ComponentChildren }) {
  const share = Math.max(0, Math.min(1, value));
  const isDone = share === 1;
  return (
    <li data-done={isDone}>
      <div class="ring">
        <svg viewBox="0 0 80 80" aria-hidden="true">
          <circle cx="40" cy="40" r={RADIUS} />
          {share > 0 && <circle class="ring-done" cx="40" cy="40" r={RADIUS} stroke-dasharray={`${share * ROUND} ${ROUND}`} />}
        </svg>
        <b>{isDone ? <Icon name="check" /> : center}</b>
      </div>
      <h3>{name}</h3>
      <small>{children}</small>
      {exercise && !isDone && (
        <button type="button" class="link" aria-label={`Train: ${name}`} onClick={() => startExercise(exercise)}>
          Train
        </button>
      )}
    </li>
  );
}

/** All solves against the goal, and how many more it may take. */
function Way() {
  const { goal } = settings.value;
  const list = finished.value;
  const times = finishedTimes.value;
  if (list.length < 3) {
    return (
      <section class="panel nothing">
        <p>
          {count(3 - list.length, 'more solve')} and your way to {roundTime(goal)} shows up here as a line.
        </p>
        <button type="button" onClick={() => goTo('timer')}>
          Go to the timer
        </button>
      </section>
    );
  }
  const size = windowFor(times.length);
  const name = meanName(times.length, size);
  const line = rollingMean(times, size).map((time) => time && roundMean(time));
  const more = solvesToGo(times, goal);
  const best = times.indexOf(times.reduce((a, b) => Math.min(a, b)));
  return (
    <ChartCard
      title="Your way there"
      note={more !== null && !standing.value!.isReached && `If you keep getting faster like this, it takes about ${more} more solves.`}
      table={() => ({
        head: ['Date', 'Time', capital(name)],
        rows: list.map((solve, i) => [formatDate(solve.date), formatTime(times[i]), formatTime(line[i])]).reverse(),
      })}
    >
      <LineChart
        label={`${list.length} solves on the way to ${roundTime(goal)}`}
        line={line}
        dots={times}
        goal={{ value: goal, text: `Goal ${roundTime(goal)}` }}
        best={{ index: best, text: `Best ${formatTime(times[best])}` }}
        end={shortTime}
        axisLabel={(i) => shortDate(list[i].date)}
        read={(i, isPointed) => ({
          value: formatTime(line[i]),
          name,
          mark: 'line',
          detail: `${isPointed ? 'this' : 'last'} solve ${formatTime(times[i])}${isPointed ? `, ${formatDate(list[i].date)}` : ''}`,
          detailMark: 'dot',
        })}
      />
    </ChartCard>
  );
}

/** How far it is, next to the timer. Tells when the last solve has brought new stickers. */
export function GoalLine({ last }: { last: Solve | null }) {
  const { goal } = settings.value;
  const now = standing.value;
  const isLatest = last !== null && finished.value.at(-1)?.id === last.id;
  const before = isLatest ? standingOf(finishedTimes.value.slice(0, -1), goal) : null;
  const gained = now && before ? now.stickers - before.stickers : 0;
  return (
    <a class="goal-line" href="#goal">
      <GoalCube count={now?.stickers ?? 0} size={52} />
      <span>
        <b>{now?.isReached ? `${roundTime(goal)} reached` : now ? `${secondsLeft(now.now, goal)} s to ${roundTime(goal)}` : `Goal ${roundTime(goal)}`}</b>
        <small>
          {gained > 0 ? (
            <strong class="good">{count(gained, 'new sticker')} with this solve</strong>
          ) : now && isLatest ? (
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
