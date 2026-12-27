import { setById } from '../algs/library';
import { LEVELS, passedLevels } from '../cross/levels';
import { changeSettings, crosses, settings, solves } from '../data/store';
import { STAGE_NAMES, STAGES, stageTimes } from '../timer/breakdown';
import { turningTime } from '../timer/coach';
import { milestones, RECENT, STICKERS, TARGET_SHARES, type PlanItem, type Standing } from '../timer/goal';
import { noticeable, totalOf } from '../timer/pauses';
import { formatTime } from '../timer/stats';
import { openAlgorithms } from './algorithmsPage';
import { exerciseName, openCases, startExercise } from './coach';
import { knowledge, knownIn } from './facts';
import { analysed, countsTenths, finishedSolves, measured, plan, roundTime, secondsLeft, standing } from './goal';
import { GoalChoice, GOALS } from './goalChoice';
import { GoalCube } from './goalCube';
import { HowItWorks } from './pageParts';
import { Icon } from './parts';
import { goTo } from './route';
import { count, percent } from './text';

/** How far the goal is, what to do next, and where the seconds are. */
export function GoalTab() {
  const now = standing.value;
  return (
    <>
      <GoalHero now={now} />
      {now && <Next now={now} />}
      <div class="columns">
        <TimeLost />
        <Skills />
      </div>
      <HowItWorks>
        <p>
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
      </HowItWorks>
    </>
  );
}

function GoalHero({ now }: { now: Standing | null }) {
  const { goal } = settings.value;
  const latest = Math.min(RECENT, finishedSolves.value.length);
  return (
    <section class="panel goal-hero" data-reached={!!now?.isReached}>
      <GoalCube count={now?.stickers ?? 0} size={250} showsNext={!!now && !now.isReached} />
      <div class="goal-text">
        <GoalChoice prefix="Goal" />
        {!now ? (
          <>
            <h2>{roundTime(goal)} is the goal</h2>
            <p>Solve your cube once, and this page shows how far you are and what brings you closer.</p>
            <button type="button" class="primary" onClick={() => goTo('timer')}>
              Go to the timer
            </button>
          </>
        ) : (
          <>
            <h2>
              {now.isReached ? (
                <>You made it to {roundTime(goal)}</>
              ) : (
                <>
                  <span class="goal-left">{secondsLeft(now.best, goal)}</span> {secondsLeft(now.best, goal) === 1 ? 'second' : 'seconds'} to go
                </>
              )}
            </h2>
            <p class="goal-now">
              Your {solves.value.length === 1 ? 'first' : 'best'} solve took <b>{formatTime(now.best)}</b>.
              {latest > 1 && (
                <>
                  {' '}
                  The mean of your last {latest} is <b>{measured(now.usual)}</b>.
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
    const nextGoal = GOALS.find((option) => option < now.best - noticeable(now.best));
    return (
      <p class="goal-cheer">
        All {STICKERS} stickers have their colour.{' '}
        {nextGoal && (
          <button type="button" class="link" onClick={() => changeSettings({ goal: nextGoal })}>
            Go for {roundTime(nextGoal)} next
          </button>
        )}
      </p>
    );
  }
  if (hands !== null && hands <= goal) {
    lines.push(`Your hands are fast enough already: without the long stops, your last solve would have taken ${measured(hands)}.`);
  }
  if (now.first !== null && now.first - now.usual >= 1000) {
    lines.push(`You are usually ${count(Math.round((now.first - now.usual) / 1000), 'second')} faster than in your first solves.`);
  }
  return (
    <>
      {lines.slice(0, 2).map((line) => (
        <p class="goal-cheer" key={line}>
          {line}
        </p>
      ))}
      <p class="muted">
        {now.stickers} of {STICKERS} stickers have their colour. The next one comes with a solve in {formatTime(now.next)}.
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
  const best = at(now.best);
  const usual = at(now.usual);
  const side = (place: number) => (place > 85 ? 'left' : place < 12 ? 'right' : '');
  // Close to each other, the label of the mean moves out of the way of the line. At the start there is no way out.
  const isClose = best - usual < 14;
  const isSame = best - usual < 2;
  return (
    <div class="road" role="img" aria-label={`From ${roundTime(now.from)} to ${roundTime(goal)}: your best is ${measured(now.best)}, the mean of your latest solves ${measured(now.usual)}`}>
      {!isSame && !(isClose && usual < 12) && (
        <span class="road-mark usual" data-side={isClose ? 'left' : side(usual)} style={{ left: `${usual}%` }}>
          <span>Mean {measured(now.usual)}</span>
        </span>
      )}
      <span class="road-mark best" data-side={side(best)} style={{ left: `${best}%` }}>
        <span>Best {measured(now.best)}</span>
      </span>
      <div class="road-track">
        <i style={{ width: `${best}%` }} />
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
        <b>{saves < 1000 || countsTenths() ? (saves / 1000).toFixed(1) : Math.round(saves / 1000)} s</b>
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
    <section class="panel">
      <header>
        <h2>Where the seconds are</h2>
        <span class="muted">{list.length === 1 ? 'Your last recorded solve' : `Mean of your last ${list.length} recorded solves`}</span>
      </header>
      <div class="lost-picture" aria-hidden="true">
        <div class="lost-row">
          <span>Now {measured(total)}</span>
        </div>
        <div class={`lost-bar ${countsTenths() ? 'tenths' : ''}`}>
          {STAGES.map((stage, i) => (
            <span key={stage} data-step={stage} style={{ width: share(now[i]) }}>
              {now[i] / widest > 0.09 && <b>{measured(now[i])}</b>}
            </span>
          ))}
        </div>
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
          {STAGES.map((stage, i) => (
            <polygon key={stage} data-step={stage} points={`${above[i]},0 ${above[i + 1]},0 ${below[i + 1]},100 ${below[i]},100`} />
          ))}
        </svg>
        <div class={`lost-bar ${countsTenths() ? 'tenths' : ''}`}>
          {STAGES.map((stage, i) => (
            <span key={stage} data-step={stage} style={{ width: share(target[i]) }}>
              {target[i] / widest > 0.07 && <b>{measured(target[i])}</b>}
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
          const gap = countsTenths() ? Math.round((now[i] - target[i]) / 100) / 10 : Math.round((now[i] - target[i]) / 1000);
          return (
            <div key={stage} data-step={stage}>
              <dt>
                <i class="swatch" /> {STAGE_NAMES[stage]}
              </dt>
              <dd>
                <b>{gap > 0 ? `${gap.toFixed(countsTenths() ? 1 : 0)} s to find` : 'Fast enough'}</b>
                <small>
                  {measured(now[i])} now, {measured(target[i])} for the goal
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
/** For such a goal, both steps of the last layer need one look each. */
const ONE_LOOK_GOAL = 15_000;

/** What the goal takes, how much of it is done, and where to train the rest. */
function Skills() {
  const { goal } = settings.value;
  const passed = Math.min(CROSS_LEVELS, passedLevels(crosses.value));
  const recent = analysed.value.slice(-LATEST);
  const looks = recent.filter(({ facts }) => facts.breakdown.hasLooks).length;
  const time = recent.reduce((sum, { facts }) => sum + facts.time, 0);
  // In whole percent, as it is shown.
  const turning = time ? Math.round(100 - (recent.reduce((sum, { facts }) => sum + totalOf(facts.pauses), 0) / time) * 100) / 100 : 0;
  return (
    <section class="panel">
      <h2>What you need for {roundTime(goal)}</h2>
      <ul class="skills">
        <Skill name="A short cross" about={passed ? `${count(passed, 'level')} of the cross trainer done` : 'Start with 2 to 3 turns'} value={passed / CROSS_LEVELS} now={`${passed} of ${CROSS_LEVELS}`} onOpen={() => goTo('train/cross')} />
        <CaseSkill step="oll" />
        <CaseSkill step="pll" />
        <Skill name="Both in your solves" about={`Solves of the last ${LATEST} with OLL and PLL`} value={looks / LATEST} now={`${looks} of ${LATEST}`} onOpen={() => goTo('train/last-layer')} />
        <Skill
          name="Keep turning"
          about={recent.length ? `So much of the time you turn. Aim for ${percent(TURNING, 1)}` : 'Shows up after a solve'}
          value={turning / TURNING}
          now={recent.length ? percent(turning, 1) : '-'}
          onOpen={() => goTo('train/guided')}
        />
      </ul>
    </section>
  );
}

/** The set that somebody needs for the goal, or the bigger one if they know most of that already. */
function CaseSkill({ step }: { step: 'oll' | 'pll' }) {
  const total = setById(step).cases.length;
  const isFull = settings.value.goal <= ONE_LOOK_GOAL || knownIn(step) >= total / 2;
  const { known, all } = knowledge.value;
  const [done, of] = isFull ? [knownIn(step), total] : [known[`${step}2`], all[`${step}2`]];
  const set = isFull ? step : (`${step}2` as const);
  return (
    <Skill
      name={`${isFull ? 'Full' : '2-look'} ${step.toUpperCase()}`}
      about="Cases you know from memory"
      value={done / of}
      now={`${done} of ${of}`}
      onOpen={() => openAlgorithms(set, done < of ? openCases(set) : [])}
    />
  );
}

function Skill({ name, about, value, now, onOpen }: { name: string; about: string; value: number; now: string; onOpen: () => void }) {
  const share = Math.max(0, Math.min(1, value));
  return (
    <li data-done={share === 1}>
      <button type="button" class="skill" onClick={onOpen}>
        <span>
          <b>{name}</b>
          <small>{about}</small>
        </span>
        <span class="skill-bar" aria-hidden="true">
          <i style={{ width: `${share * 100}%` }} />
        </span>
        <span class="skill-now">
          {share === 1 && <Icon name="check" />}
          {now}
        </span>
        <Icon name="open" />
      </button>
    </li>
  );
}
