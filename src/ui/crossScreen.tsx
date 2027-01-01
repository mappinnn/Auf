import { useEffect } from 'preact/hooks';
import { counted, extraTurns, isGood, LEVELS, NEEDED, passedLevels, triesOf, WINDOW } from '../cross/levels';
import { asMade } from '../cube/model';
import type { CrossTry } from '../data/records';
import { changeSettings, crosses, settings } from '../data/store';
import { formatTime } from '../timer/stats';
import { COLOR_NAMES } from '../view/colors';
import { averageName, rollingMean, windowFor } from '../timer/progress';
import { ChartCard, LineChart } from './charts';
import {
  crossReceiver,
  crossRun,
  endCross,
  endedCross,
  isBlind,
  isLastGood,
  isLevelDone,
  lastTry,
  leaveCross,
  level,
  levelTries,
  next,
  openEyes,
  repeat,
  REST,
  reveal,
  setLevel,
  shortestWay,
  showWay,
  skip,
  startCross,
  startOver,
  watchCross,
} from './cross';
import { cube, notice, playDemo, receiveTurns } from './cube';
import { NoCube, SignButton } from './drillScreen';
import { HeldCube, HoldNote } from './holdHint';
import { Figures, Hero } from './pageParts';
import { Choice, Icon, leaveButton, RunningText, useKeys } from './parts';
import { shownTurns } from './playback';
import { playAlways } from './sound';
import { count, formatDate, shortDate } from './text';
import { PartPicture } from './trainPictures';
import { describeTurn, isAtStart, TurnList, TurnStrip } from './turns';
import { words } from '../words';

/** One cross after another, hands on the cube: set up, look, solve. */
export function CrossScreen() {
  const { phase, revealed, isRunning, isInTheDark, tracker, hold } = watchCross();
  const isDone = !!crossRun.value?.isDone;
  useEffect(() => {
    const stop = receiveTurns(crossReceiver);
    return () => {
      stop();
      leaveCross();
    };
  }, []);
  useKeys((key, event) => {
    if (!cube.value) return;
    const letter = key.toLowerCase();
    if (key === ' ') event.preventDefault(); // the page would scroll
    if (isDone) {
      if (key === ' ' || letter === 'n') next();
      if (letter === 'r') repeat();
    } else if (key === ' ') {
      if (isInTheDark) openEyes();
      else if (!revealed) reveal();
      else startOver();
    } else if (letter === 'n') skip();
  });

  return (
    <div class="workspace drill cross-drill" onClick={leaveButton} data-phase={cube.value ? phase : 'offline'} data-running={isRunning} data-dark={isInTheDark}>
      <main>
        {cube.value ? <Task /> : <NoCube />}
        <HeldCube ask={phase === 'setup' && !isDone && isAtStart(tracker) ? hold : null} />
        <RunningText class="clock" role="timer" running={isRunning} read={readClock} />
        <p class="hint" role="status">
          {notice.value || <Hint />}
        </p>
        <div class="actions">{cube.value && isDone ? <AfterCross /> : <DuringCross />}</div>
      </main>
      <aside>
        <Progress />
        <TryList />
      </aside>
    </div>
  );
}

function readClock(): string {
  const { phase, elapsed } = watchCross();
  if (phase === 'solve') return formatTime(elapsed);
  return formatTime(crossRun.value?.isDone ? (lastTry.value?.time ?? 0) : 0);
}

function Task() {
  const { phase, tracker, hold, revealed, best, isInTheDark, cross, isBlind } = watchCross();
  const color = COLOR_NAMES[cross];
  if (crossRun.value?.isDone) return <Result />;
  if (phase === 'setup' && tracker) {
    const { fix, next: at, turns } = tracker;
    return (
      <section class="strip">
        <h1>Set up the cross</h1>
        <TurnStrip tracker={tracker} hold={hold} label="Turns to the cross" />
        <p class="strip-note" role="status">
          {at > 0 ? !fix.length && `${describeTurn(turns[at], hold)}.` : <HoldNote {...hold}>{!fix.length && `${describeTurn(turns[0], hold)}.`}</HoldNote>}
        </p>
      </section>
    );
  }
  if (phase !== 'plan' && phase !== 'solve') return <section class="strip" />;
  if (revealed) {
    return (
      <section class="strip">
        <h1>The shortest solution</h1>
        <TurnStrip tracker={tracker!} hold={hold} label="Shortest solution of the cross" />
        <p class="strip-note" role="status">
          Turn along with {COLOR_NAMES[hold.up]} on top, and watch where the {color} edges go.
        </p>
      </section>
    );
  }
  if (isInTheDark) {
    return (
      <section class="strip">
        <h1>Eyes closed</h1>
        <p class="strip-note">Two rising tones: the cross is solved. Two falling ones: it isn't, so have a look.</p>
      </section>
    );
  }
  if (isBlind) {
    return (
      <section class="strip">
        <h1>
          Plan the {color} cross <span class="muted-title">in {best.length} turns</span>
        </h1>
        <p class="strip-note">Go through every turn in your head, as often as you like. Then close your eyes and turn. You will hear when it's solved.</p>
      </section>
    );
  }
  return (
    <section class="strip">
      <h1>
        Solve the {color} cross <span class="muted-title">in {best.length} turns</span>
      </h1>
      <p class="strip-note">
        {phase === 'plan'
          ? `Find all four ${color} edges and plan the whole cross first. Take your time, the clock starts with your first turn.`
          : 'Stuck? Turn the left side all the way round to see the shortest solution.'}
      </p>
    </section>
  );
}

/** What just happened, next to the shortest way. */
function Result() {
  const { turns, best, hold, revealed, missing } = watchCross();
  const last = lastTry.value;
  if (!last) {
    return (
      <section class="strip result">
        <h1>Ready to go on</h1>
        <p class="strip-note">Turn the top halfway round for the next cross.</p>
      </section>
    );
  }
  const extra = last.turns - last.best;
  const isHelped = last.outcome === 'helped';
  const isMissed = last.outcome === 'missed';
  const own = asMade(turns);
  // After the page was loaded again, only the numbers are left.
  const showsTurns = own.length > 0 && !isHelped && !revealed;
  const shortest = shortestWay();
  return (
    <section class="strip result cross-result">
      <h1 class={isLastGood.value ? 'good' : ''}>
        {isLastGood.value && <Icon name="check" />}
        {isHelped
          ? 'Cross solved with help'
          : isMissed
            ? 'Not solved this time'
          : last.isBlind
            ? `Solved with closed eyes, in ${count(last.turns, 'turn')}`
          : extra <= 0
            ? `${count(last.turns, 'turn')}, the shortest solution`
            : `${count(last.turns, 'turn')}, ${last.best} ${last.best === 1 ? 'was' : 'were'} possible`}
      </h1>
      {best.length > 0 && (
        <dl class="ways">
          {showsTurns && (extra > 0 || isMissed) && (
            <div>
              <dt>You</dt>
              <dd>
                <TurnList turns={own} hold={hold} label="Your turns" />
              </dd>
            </div>
          )}
          <div>
            <dt>{shortest.isOwn ? 'Your solution' : 'Shortest'}</dt>
            <dd>
              <TurnList turns={shortest.turns} hold={hold} label="Shortest solution" done={shownTurns.value ?? 0} />
            </dd>
          </div>
        </dl>
      )}
      <p class="strip-note">
        {isMissed && own.length > 0 && `${missing.edges} of 4 edges ${missing.edges === 1 ? 'is' : 'are'} in, and ${count(missing.turns, 'turn')} ${missing.turns === 1 ? 'was' : 'were'} missing. `}
        {isLevelDone.value
          ? `Level done! The next cross needs ${LEVELS[level.value + 1].name}.`
          : 'Turn the top halfway round for the next one, or the bottom to try this one again.'}
      </p>
    </section>
  );
}

function Hint() {
  const { phase } = watchCross();
  if (!cube.value) return null;
  if (shownTurns.value !== null) return <>Only the picture is turning. Your cube stays as it is.</>;
  if (crossRun.value?.isDone) {
    const last = lastTry.value;
    if (!last) return null;
    const earlier = counted(crosses.value).filter((item) => item.id !== last.id && item.level === last.level && !!item.isBlind === !!last.isBlind && item.outcome === 'solved');
    const best = earlier.length ? Math.min(...earlier.map(({ time }) => time)) : null;
    if (last.isRepeat) return <>The same cross again. It doesn't count for your level.</>;
    if (last.outcome === 'solved' && best !== null && last.time < best) {
      return <strong class="good">Your fastest one of this level so far.</strong>;
    }
    return null;
  }
  if (phase === 'setup' && cube.value.isDemo && !crossRun.value?.tries.length) {
    return <>{words.turnDemo}</>;
  }
  return null;
}

function DuringCross() {
  const { phase, revealed, tracker, best, isInTheDark } = watchCross();
  const isOpen = phase === 'plan' || phase === 'solve';
  return (
    <>
      {isInTheDark ? (
        <SignButton sign="L4" onClick={openEyes}>
          Give up
        </SignButton>
      ) : (
        isOpen &&
        !revealed && (
          <SignButton sign="L4" onClick={reveal}>
            Show the solution
          </SignButton>
        )
      )}
      {phase === 'solve' && (
        <SignButton sign="D4" keyName="the space bar once the solution is shown" onClick={startOver}>
          Set up again
        </SignButton>
      )}
      {cube.value?.isDemo && tracker && (
        <button type="button" onClick={() => playDemo(tracker.remaining)}>
          {phase === 'setup' ? 'Set it up for me' : 'Turn it for me'}
        </button>
      )}
      {cube.value?.isDemo && phase === 'plan' && !revealed && (
        <button type="button" onClick={() => playDemo(best)}>
          Solve it for me
        </button>
      )}
      {cube.value && phase !== 'idle' && (
        <SignButton sign="R4" onClick={skip}>
          Skip
        </SignButton>
      )}
      <button type="button" onClick={endCross}>
        End
      </button>
    </>
  );
}

function AfterCross() {
  const { best } = watchCross();
  return (
    <>
      <SignButton sign="U2" isMain onClick={next}>
        {isLevelDone.value ? 'Next level' : 'Next'}
      </SignButton>
      <SignButton sign="D2" onClick={repeat}>
        Repeat
      </SignButton>
      {best.length > 0 && (
        <SignButton sign="L2" onClick={showWay}>
          Play the shortest solution
        </SignButton>
      )}
      <SignButton sign="B4" onClick={endCross}>
        End
      </SignButton>
    </>
  );
}

/** The latest tries as dots: good ones are full. */
function LevelDots({ tries }: { tries: CrossTry[] }) {
  return (
    <ol class="level-dots" aria-hidden="true">
      {Array.from({ length: WINDOW }, (_, i) => {
        const item = tries[i];
        return <li key={i} class={item ? (isGood(item) ? 'yes' : 'no') : ''} />;
      })}
    </ol>
  );
}

/** Only what is stored here. A guest takes their tries along. */
function stillThere(tries: CrossTry[]): CrossTry[] {
  const known = new Set(crosses.value.map(({ id }) => id));
  return tries.filter(({ id }) => known.has(id));
}

function Progress() {
  const now = crossRun.value;
  if (!now) return null;
  const current = level.value;
  const recent = levelTries.value;
  const tries = stillThere(now.tries);
  const own = counted(tries);
  const solved = own.filter(({ outcome }) => outcome === 'solved');
  const extra = extraTurns(tries);
  return (
    <section class="session">
      <h2>{isBlind.value ? 'Cross with closed eyes' : 'Cross'}</h2>
      <label class="level-choice">
        <span>Crosses that need</span>
        <select value={current} onChange={(event) => setLevel(Number(event.currentTarget.value))}>
          {LEVELS.map(({ name }, i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <LevelDots tries={recent} />
      <p class="muted">
        {recent.length > 0 && `${recent.filter(isGood).length} of ${recent.length} right so far. `}
        {current < LEVELS.length - 1 ? `Get ${NEEDED} of ${WINDOW} right to reach the next level.` : 'This is the last level.'}{' '}
        {isBlind.value ? 'It counts if you solve it without looking.' : `Right means at most ${count(LEVELS[current].spare, 'turn')} more than the shortest solution.`}
      </p>
      <table class="numbers">
        <tbody>
          <tr>
            <th scope="row">{isBlind.value ? 'Solved with closed eyes' : 'Solved without help'}</th>
            <td>{own.length ? `${solved.length} of ${own.length}` : '-'}</td>
          </tr>
          <tr>
            <th scope="row">Extra turns on average</th>
            <td>{extra === null ? '-' : Number(extra.toFixed(1))}</td>
          </tr>
          <tr>
            <th scope="row">Average time</th>
            <td>{formatTime(solved.length ? solved.reduce((sum, { time }) => sum + time, 0) / solved.length : null)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

function TryList() {
  const list = stillThere(crossRun.value?.tries ?? []);
  if (list.length === 0) return null;
  return (
    <section class="list">
      <h2>This session</h2>
      <Tries list={list} />
    </section>
  );
}

function Tries({ list }: { list: CrossTry[] }) {
  return (
    <ol reversed>
      {[...list].reverse().map((item) => (
        <li key={item.id}>
          <div class="row attempt cross-try">
            <span>
              <b>
                {count(item.turns, 'turn')}, best {item.best}
              </b>
              <small class={item.outcome === 'helped' || item.isRepeat ? 'muted' : isGood(item) ? 'good' : 'bad'}>
                {isGood(item) && !item.isRepeat && <Icon name="check" />}
                {item.outcome === 'missed' ? 'Not solved' : item.isRepeat ? 'Repeated' : item.outcome === 'helped' ? 'With help' : isGood(item) ? 'Good' : 'Too long'}
              </small>
            </span>
            <b>{formatTime(item.time)}</b>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The levels, and what came of the training. */
export function CrossPage() {
  const { crossEyes } = settings.value;
  const current = level.value;
  const passed = passedLevels(crosses.value, isBlind.value);
  return (
    <main class="page">
      <Hero
        text="A good solve starts with a short cross. Begin with easy ones and work your way up."
        picture={<PartPicture part="cross" />}
        start={
          <button type="button" class="primary big" onClick={() => startCross()}>
            Start with {LEVELS[current].name}
          </button>
        }
      >
        <ol class="ladder">
          {LEVELS.map(({ name }, i) => (
            <li key={name}>
              <button type="button" class={`rung ${i < passed ? 'done' : ''}`} aria-pressed={i === current} onClick={() => setLevel(i)}>
                <b>
                  {name.replace(' turns', '')}
                  <span class="on-wide"> turns</span>
                </b>
                <small>
                  {i < passed && <Icon name="check" />}
                  {i < passed ? 'Done' : i === current ? 'Now' : i > passed ? 'Later' : 'Next'}
                </small>
              </button>
            </li>
          ))}
        </ol>
        <Choice
          label="How to solve the crosses"
          value={crossEyes}
          options={[['open', 'Eyes open'], ['closed', 'Eyes closed']]}
          onChange={(value) => changeSettings({ crossEyes: value })}
        />
        {isBlind.value && (
          <p class="sounds">
            <button type="button" onClick={() => void playAlways('solved')}>
              <Icon name="play" /> Solved
            </button>
            <button type="button" onClick={() => void playAlways('missed')}>
              <Icon name="play" /> Not solved
            </button>
            <span class="muted">Check that you hear both sounds. The second one also comes if you stop for {REST / 1000} seconds.</span>
          </p>
        )}
      </Hero>
      <EndedCross />
      <CrossProgress />
    </main>
  );
}

function EndedCross() {
  const ended = endedCross.value;
  const list = stillThere(ended?.tries ?? []);
  if (!list.length) return null;
  const own = counted(list);
  const extra = extraTurns(list);
  const good = own.filter(isGood);
  return (
    <section class="panel cross-ended">
      <header>
        <h2>This session</h2>
        <button type="button" onClick={() => startCross()}>
          More crosses
        </button>
      </header>
      <Figures
        list={[
          { name: 'Crosses', value: own.length },
          { name: 'Good crosses', value: `${good.length} of ${own.length}` },
          { name: 'Extra turns', value: extra === null ? '-' : String(Number(extra.toFixed(1))), note: own.some(({ outcome }) => outcome === 'missed') ? 'per solved cross' : 'per cross' },
        ]}
      />
      <div class="list">
        <Tries list={list} />
      </div>
    </section>
  );
}

function CrossProgress() {
  const list = counted(triesOf(crosses.value, isBlind.value)).filter(({ outcome }) => outcome === 'solved');
  if (list.length < 2) return null;
  const extra = list.map(({ turns, best }) => turns - best);
  const size = windowFor(list.length);
  const line = rollingMean(extra, size);
  const show = (value: number | null) => (value === null ? '-' : String(Number(value.toFixed(1))));
  return (
    <ChartCard
      title="Extra turns over time"
      note={`Turns beyond the shortest solution in training${isBlind.value ? ' with closed eyes' : ''}`}
      table={() => ({
        head: ['Date', 'Level', 'Turns', 'Shortest', 'Time'],
        rows: list.map((item) => [formatDate(item.date), LEVELS[item.level].name, item.turns, item.best, formatTime(item.time)]).reverse(),
      })}
    >
      <LineChart
        label={`Extra turns of ${list.length} crosses`}
        height={180}
        line={line}
        dots={extra}
        end={show}
        axisLabel={(i) => shortDate(list[i].date)}
        read={(i, isPointed) => ({
          value: show(line[i]),
          name: `extra, ${averageName(list.length, size)}`,
          mark: 'line',
          detail: `${isPointed ? 'this' : 'last'} cross ${list[i].turns} turns, ${list[i].best} possible${isPointed ? `, ${formatDate(list[i].date)}` : ''}`,
          detailMark: 'dot',
        })}
      />
    </ChartCard>
  );
}
