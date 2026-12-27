import { useEffect } from 'preact/hooks';
import { OPPOSITE, rightOf, type Hold } from '../cube/geometry';
import { applyTurns, formatTurn, simplify } from '../cube/model';
import { colorsAt, CORNERS, EDGES } from '../cube/pieces';
import type { TacticTry } from '../data/records';
import { settings, tactics } from '../data/store';
import { pairName } from '../guide/words';
import { slotOf, type Puzzle } from '../tactics/puzzle';
import { DAILY, FIRST_RATING } from '../tactics/rating';
import { THEME_IDS, THEMES, type Theme } from '../tactics/themes';
import { asSeenBy } from '../train/setup';
import { COLOR_NAMES } from '../view/colors';
import { CubePicture } from './casePicture';
import { ChartCard, LineChart } from './charts';
import { cube, notice, playDemo, receiveTurns } from './cube';
import { NoCube, SignButton } from './drillScreen';
import { HeldCube, HoldNote } from './holdHint';
import { Figures, Hero, HowItWorks } from './pageParts';
import { Chips, Icon, leaveButton, useKeys } from './parts';
import { shownTurns } from './playback';
import {
  again,
  changeTheme,
  endTactics,
  leaveTactics,
  leftToday,
  nextTactic,
  playSolution,
  rating,
  ratings,
  showSolution,
  startOver,
  startTactics,
  streak,
  tacticReceiver,
  tacticRun,
  triesToday,
  watchTactic,
} from './tactics';
import { count, formatDate, shortDate } from './text';
import { PuzzlePicture } from './trainPictures';
import { isAtStart, TurnList, TurnStrip, UndoHint } from './turns';

/** What to do, as short as "White to play and win". */
export function describePuzzle({ theme, turns, cross, slot }: Pick<Puzzle, 'theme' | 'turns' | 'cross' | 'slot'>): string {
  const name = slot ? pairName(slotOf({ cross, slot })!) : '';
  switch (theme) {
    case 'cross':
      return `Finish the ${COLOR_NAMES[cross]} cross in ${turns}`;
    case 'pair':
      return `Join the ${name} pair on top in ${turns}`;
    case 'insert':
      return `Put the ${name} pair into its slot in ${turns}`;
    case 'solve':
      return `Solve the cube in ${turns}`;
  }
}

const RULES: Record<Theme, string> = {
  cross: 'Only the four lit edges count.',
  pair: 'In the end, the cross and all finished pairs have to be in place again.',
  insert: 'In the end, the cross and all finished pairs have to be in place again.',
  solve: 'Every piece counts.',
};

/** One puzzle after the other. The cube on the screen turns along with the one in the hands. */
export function TacticsScreen() {
  const { phase } = watchTactic();
  const isDone = !!tacticRun.value?.isDone;
  useEffect(() => {
    const stop = receiveTurns(tacticReceiver);
    return () => {
      stop();
      leaveTactics();
    };
  }, []);
  useKeys((key, event) => {
    if (!cube.value) return;
    const letter = key.toLowerCase();
    if (key === ' ') event.preventDefault(); // the page would scroll
    if (isDone) {
      if (key === ' ' || letter === 'n') nextTactic();
      if (letter === 'r') again();
    } else if (key === ' ') showSolution();
    else if (letter === 'r') startOver();
    else if (letter === 'n') nextTactic();
  });
  return (
    <div class="workspace drill tactic" onClick={leaveButton} data-phase={cube.value ? phase : 'offline'}>
      <main>
        {cube.value ? <Task /> : <NoCube />}
        <HeldCube ask={askedHold()} isQuiet={!!tacticRun.value?.tries.length}>
          {cube.value && <Behind />}
        </HeldCube>
        <p class="hint" role="status">
          {notice.value || <Below />}
        </p>
        <div class="actions">{cube.value && isDone ? <AfterPuzzle /> : <DuringPuzzle />}</div>
      </main>
      <aside>
        <Standing />
        <section class="help-choice">
          <h2>Puzzles about</h2>
          <ThemeChoice />
        </section>
        <Session />
      </aside>
    </div>
  );
}

/** How to hold the cube, until the first turn. */
function askedHold(): Hold | null {
  const { phase, turns, way, hold } = watchTactic();
  return phase === 'try' && !tacticRun.value?.isDone && (way ? isAtStart(way) : !turns.length) ? hold : null;
}

/** The three sides that the big picture doesn't show. */
function Behind() {
  const { phase, position, hold, lit, best, puzzle } = watchTactic();
  if (phase === 'idle' || !puzzle) return null;
  const shown = shownTurns.value;
  const now = shown === null ? position : applyTurns(puzzle.start, best.slice(0, shown));
  const wanted = lit && new Set(lit.map(({ faces }) => [...faces].sort().join('')));
  const stickers = wanted && new Set([...EDGES, ...CORNERS].filter((piece) => wanted.has(colorsAt(now, piece))).flatMap((piece) => piece.stickers));
  return (
    <figure class="behind">
      <CubePicture facelets={now} hold={fromBehind(hold)} isLit={(i) => !stickers || stickers.has(i) || i % 9 === 4} size={104} />
      <figcaption>From below and behind</figcaption>
    </figure>
  );
}
/** From the opposite corner, one sees the bottom, the left and the back. */
function fromBehind(hold: Hold): Hold {
  return { up: OPPOSITE[hold.up], front: OPPOSITE[rightOf(hold)] };
}

/** One tile per turn that the puzzle allows. They fill up with the turns made. */
function Budget() {
  const { turns, hold, puzzle } = watchTactic();
  const left = Math.max(0, puzzle!.turns - turns.length);
  return (
    <ol class="turns budget" aria-label={`${turns.length} of ${count(puzzle!.turns, 'turn')} used`}>
      {turns.map((turn, i) => (
        <li key={i} class={i < puzzle!.turns ? 'made' : 'made over'}>
          {formatTurn(asSeenBy(hold, turn))}
        </li>
      ))}
      {Array.from({ length: left }, (_, i) => (
        <li key={`left-${i}`} class="open" />
      ))}
    </ol>
  );
}

function Task() {
  const { puzzle, isDone } = tacticRun.value!;
  const { phase, way, miss, turns, hold, isOver } = watchTactic();
  if (isDone && puzzle) return <Result />;
  if (!puzzle || phase === 'idle') {
    return (
      <section class="strip">
        <p class="strip-note" role="status">
          Looking for a puzzle
        </p>
      </section>
    );
  }
  return (
    <section class="strip">
      <h1>{describePuzzle(puzzle)}</h1>
      {way ? <TurnStrip tracker={way} hold={hold} label="Solution" /> : <Budget />}
      <p class={`strip-note ${way?.fix.length || (miss && !turns.length) ? 'warn' : ''}`} role="status">
        {way ? (
          way.fix.length ? (
            <UndoHint fix={way.fix} hold={hold} then="then go on." />
          ) : (
            'This is the way. Turn along, or ask for the next puzzle.'
          )
        ) : miss && !turns.length ? (
          miss.isLong ? (
            `That works, but it took ${miss.turns.length} turns. It goes in ${puzzle.turns}.`
          ) : (
            `${miss.turns.map((turn) => formatTurn(asSeenBy(hold, turn))).join(' ')} isn't it. The puzzle is back at its start, so try again.`
          )
        ) : isOver ? (
          "That was the last turn, and the goal isn't there. Take it back now, or this try is over."
        ) : turns.length ? (
          'You can take turns back at any time.'
        ) : (
          <HoldNote {...hold} how={`Hold your cube with ${COLOR_NAMES[hold.up]} on top and ${COLOR_NAMES[hold.front]} in front, whatever else it shows.`}>
            It doesn't matter what else your cube shows.
          </HoldNote>
        )}
      </p>
    </section>
  );
}

function Result() {
  const { result, before, after, puzzle, isReplay } = tacticRun.value!;
  const { turns, hold, best, way } = watchTactic();
  const own = simplify(turns);
  const isSame = own.map(formatTurn).join() === best.map(formatTurn).join();
  const ways = puzzle!.solutions.length;
  const change = after - before;
  return (
    <section class="strip result">
      <h1>
        <Icon name="check" /> {result?.solved ? 'Solved at the first try' : way ? 'That was the way' : 'Solved'}
      </h1>
      <dl class="ways">
        {!way && (
          <div>
            <dt>Your way</dt>
            <dd>
              <TurnList turns={own} hold={hold} label="Your turns" />
            </dd>
          </div>
        )}
        {(way || (!isSame && ways > 1)) && (
          <div>
            <dt>{way ? 'Solution' : 'Another'}</dt>
            <dd>
              <TurnList turns={best} hold={hold} label="A solution" done={shownTurns.value ?? 0} />
            </dd>
          </div>
        )}
      </dl>
      <p class="strip-note">
        {ways === 1 ? 'It is the only way.' : `There are ${ways} ways with ${count(puzzle!.turns, 'turn')}.`}{' '}
        {isReplay ? 'This one was only for practice.' : result && (
          <>
            Your rating: <b>{after}</b> <span class={change >= 0 ? 'good' : 'bad'}>({change >= 0 ? '+' : ''}{change})</span>
          </>
        )}
      </p>
    </section>
  );
}

function Below() {
  const { phase, way } = watchTactic();
  const run = tacticRun.value!;
  if (!cube.value) return <>The puzzles are on the screen, and your cube is the controller.</>;
  if (run.isDone) return triesToday.value.length === DAILY && !run.isReplay ? <>That was number {DAILY} for today. See you tomorrow, or go on.</> : <>Turn the top halfway round for the next one.</>;
  if (phase !== 'try' || !run.puzzle || way) return null;
  return <>{RULES[run.puzzle.theme]} A half turn counts as one.</>;
}

function DuringPuzzle() {
  const { phase, turns, way, hold } = watchTactic();
  const isOpen = !!cube.value && phase === 'try';
  return (
    <>
      {isOpen && !way && (
        <SignButton sign="L4" onClick={showSolution}>
          Show the solution
        </SignButton>
      )}
      {isOpen && turns.length > 0 && (
        <SignButton sign="D4" keyName="R" onClick={startOver}>
          Start again
        </SignButton>
      )}
      {isOpen && cube.value?.isDemo && way && hold && (
        <button type="button" onClick={() => playDemo(way.remaining)}>
          Turn it for me
        </button>
      )}
      {isOpen && (
        <SignButton sign="R4" isMain={!!way} onClick={nextTactic}>
          {way ? 'Next puzzle' : 'Skip'}
        </SignButton>
      )}
      <button type="button" onClick={endTactics}>
        End
      </button>
    </>
  );
}

function AfterPuzzle() {
  return (
    <>
      <SignButton sign="U2" isMain onClick={nextTactic}>
        Next puzzle
      </SignButton>
      <SignButton sign="D2" onClick={again}>
        Repeat
      </SignButton>
      <SignButton sign="L2" onClick={playSolution}>
        Play it
      </SignButton>
      <SignButton sign="B4" onClick={endTactics}>
        End
      </SignButton>
    </>
  );
}

/** Rating, the puzzles of today and the days in a row. */
function Standing() {
  return (
    <section class="tactic-standing">
      <div class="figures">
        <div>
          <span>Rating</span>
          <b>{rating.value}</b>
        </div>
        <div>
          <span>Days in a row</span>
          <b>{streak.value}</b>
        </div>
      </div>
      <Today />
    </section>
  );
}

function Today() {
  const list = triesToday.value;
  const words = leftToday.value ? `${count(leftToday.value, 'puzzle')} left today` : list.length > DAILY ? `${list.length} puzzles today` : 'Done for today';
  return (
    <div class="today">
      <ol aria-label={words}>
        {Array.from({ length: DAILY }, (_, i) => (
          <li key={i} class={list[i] ? (list[i].solved ? 'yes' : 'no') : ''} />
        ))}
      </ol>
      <span>{words}</span>
    </div>
  );
}

const THEME_OPTIONS: [Theme | 'mix', string][] = [['mix', 'All kinds'], ...THEME_IDS.map((id): [Theme, string] => [id, THEMES[id].name])];

const describeTheme = (theme: Theme | 'mix') => (theme === 'mix' ? 'Cross, pairs and whole cubes take turns.' : `${THEMES[theme].about}.`);

function ThemeChoice() {
  const { tactics: chosen } = settings.value;
  return (
    <>
      <select aria-label="Which puzzles come up" value={chosen} onChange={(event) => changeTheme(event.currentTarget.value as Theme | 'mix')}>
        {THEME_OPTIONS.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <p class="muted">{describeTheme(chosen)}</p>
    </>
  );
}

function Session() {
  const known = new Map(tactics.value.map((item) => [item.id, item]));
  const list = tacticRun.value!.tries.flatMap((id) => known.get(id) ?? []);
  if (list.length === 0) return null;
  return (
    <section class="list">
      <h2>This session</h2>
      <Tries list={list} />
    </section>
  );
}

function Tries({ list, canReplay = false }: { list: TacticTry[]; canReplay?: boolean }) {
  return (
    <ol reversed>
      {[...list].reverse().map((item) => (
        <li key={item.id}>
          <div class="row attempt tactic-try">
            <span>
              <b>
                {THEMES[item.theme].name} in {item.turns}
              </b>
              <small class={item.solved ? 'good' : 'bad'}>
                {item.solved && <Icon name="check" />}
                {item.solved ? 'Solved' : 'Missed'}
              </small>
            </span>
            <small class="muted">{canReplay ? formatDate(item.date) : `Puzzle ${item.level}`}</small>
            {canReplay && (
              <button type="button" onClick={() => startTactics(item)}>
                Try again
              </button>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

const RECENT = 8;

/** The page before and after the puzzles. */
export function TacticsPage() {
  const list = tactics.value;
  const { tactics: chosen } = settings.value;
  const missed = list.filter(({ solved }) => !solved).slice(-RECENT);
  return (
    <main class="page">
      <Hero
        text="Short puzzles that train your eyes instead of your hands. There is no clock, and only the first try counts."
        picture={<PuzzlePicture />}
        start={
          <button type="button" class="primary big" onClick={() => startTactics()}>
            {leftToday.value === 0 ? 'More puzzles' : list.length ? 'Next puzzle' : 'Start with an easy one'}
          </button>
        }
        end={<Today />}
      >
        <Chips label="Which puzzles come up" value={chosen} options={THEME_OPTIONS} onChange={changeTheme} />
        <p class="muted">{describeTheme(chosen)}</p>
      </Hero>
      {list.length > 0 && (
        <section class="panel">
          <Figures
            list={[
              { name: 'Rating', value: rating.value, note: `best ${ratings.value.reduce((a, b) => Math.max(a, b))}` },
              { name: 'Days in a row', value: streak.value },
              { name: 'Puzzles', value: list.length, note: `${list.filter(({ solved }) => solved).length} solved at the first try` },
            ]}
          />
        </section>
      )}
      <RatingChart />
      {list.length > 0 && <Kinds />}
      {missed.length > 0 && (
        <section class="panel">
          <h2>Missed, and worth another look</h2>
          <div class="list">
            <Tries list={missed} canReplay />
          </div>
        </section>
      )}
      <HowItWorks>
        <p>
          Like chess puzzles, but with your cube as the controller: you see a position and turn what you think is right. Every puzzle shows the fewest turns that are possible. A
          day counts for your row once you have done {DAILY}.
        </p>
        <p>The rating starts at {FIRST_RATING}, and how hard a puzzle is, is an estimate from its turns and the number of ways to solve it.</p>
      </HowItWorks>
    </main>
  );
}

/** How often each kind was solved at the first try. */
function Kinds() {
  return (
    <section class="panel">
      <h2>Solved at the first try</h2>
      <ul class="kinds">
        {THEME_IDS.map((id) => {
          const list = tactics.value.filter(({ theme }) => theme === id);
          const solved = list.filter((item) => item.solved).length;
          return (
            <li key={id}>
              <span>{THEMES[id].name}</span>
              <i class="meter">
                <span style={{ width: `${list.length ? (solved / list.length) * 100 : 0}%` }} />
              </i>
              <small>{list.length ? `${solved} of ${list.length}` : 'Not yet'}</small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function RatingChart() {
  const list = tactics.value;
  if (list.length < 2) return null;
  const line = ratings.value;
  return (
    <ChartCard
      title="Your rating"
      note={`Your best so far is ${line.reduce((a, b) => Math.max(a, b))}. Every point is a puzzle at its level`}
      table={() => ({
        head: ['Date', 'Puzzle', 'Level', 'Result', 'Rating'],
        rows: list.map((item, i) => [formatDate(item.date), `${THEMES[item.theme].name} in ${item.turns}`, item.level, item.solved ? 'Solved' : 'Missed', line[i]]).reverse(),
      })}
    >
      <LineChart
        label={`Rating after ${list.length} puzzles`}
        height={200}
        line={line}
        dots={list.map(({ solved, level }) => (solved ? level : null))}
        hollow={list.map(({ solved, level }) => (solved ? null : level))}
        end={(value) => String(Math.round(value))}
        axisLabel={(i) => shortDate(list[i].date)}
        read={(i, isPointed) => ({
          value: String(line[i]),
          name: 'rating',
          mark: 'line',
          detail: `${THEMES[list[i].theme].name} in ${list[i].turns}, level ${list[i].level}, ${list[i].solved ? 'solved' : 'missed'}${isPointed ? `, ${formatDate(list[i].date)}` : ''}`,
          detailMark: list[i].solved ? 'dot' : 'open',
        })}
      />
    </ChartCard>
  );
}
