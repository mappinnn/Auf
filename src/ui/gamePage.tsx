import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { GameRound } from '../data/records';
import { changeSettings, games, settings } from '../data/store';
import { casesOf, slowCases } from '../game/cases';
import { LIVES } from '../game/hop';
import { bestScore, hardTurns, hopRounds, longestRun, RECENT, rushRounds, slowTurns, timedRounds, tunnelRounds } from '../game/pace';
import { SOLVED_CUBE, STEPS, WORTH } from '../game/points';
import { ALL_SIDES, FACE, HALF_TURNS, LENGTH } from '../game/round';
import { BONUS as ROW_BONUS, LENGTH as RUSH_LENGTH, ROW } from '../game/rush';
import { CasesChoice, hasKinds, KindChoice } from './caseChoices';
import { ChartCard, LineChart } from './charts';
import { Clip, type GameId } from './clip';
import { startGame } from './game';
import { SlowTurns } from './gameScreen';
import { startHop } from './hop';
import { HardTurns } from './hopScreen';
import { Specials } from './hopSpecials';
import { Figures, HowItWorks, PageHead, UpLink, type Figure } from './pageParts';
import { Icon, Switch, useNarrow } from './parts';
import { NAMES } from './route';
import { rushCases, startRush } from './rush';
import { SlowCases } from './rushScreen';
import { count, formatDate, inSeconds, inThousands, lasting, listOf, shortDate } from './text';
import { shownRound } from './windows';
import { words } from '../words';

interface Game {
  id: GameId;
  /** What it is good for. */
  aim: string;
  /** One sentence for its card, and an even shorter one for a phone. */
  line: string;
  short: string;
  about: string;
  start(): void;
  rounds(): GameRound[];
  /** "66 turns". */
  describe(score: number): string;
  /** There are older rounds that can't be compared with new ones. */
  hasOld?(): boolean;
}

const GAMES: Game[] = [
  {
    id: 'turn-tide',
    aim: 'For steady hands',
    line: 'Turn to the beat and hop from island to island.',
    short: 'Turn to the beat',
    about: 'Your cube hops from island to island, and every coloured tile is a turn. The closer you are to the beat, the more points you get.',
    start: startHop,
    rounds: () => hopRounds(games.value),
    describe: (score) => `${inThousands(score)} points`,
    hasOld: () => timedRounds(games.value).length > 0,
  },
  {
    id: 'scramble-tunnel',
    aim: 'For faster scrambles',
    line: `As many turns as you can in ${LENGTH / 1000} seconds.`,
    short: 'As many turns as you can',
    about: `As many correct turns as you can in ${LENGTH / 1000} seconds, while your cube flies through a tunnel that changes with your score.`,
    start: startGame,
    rounds: () => tunnelRounds(games.value),
    describe: (score) => count(score, 'turn'),
  },
  {
    id: 'case-rush',
    aim: 'For faster cases',
    line: 'F2L, OLL or PLL cases against the clock.',
    short: 'Cases against the clock',
    about: `Find and solve as many F2L, OLL or PLL cases as you can in ${RUSH_LENGTH / 1000} seconds. The next one comes up as soon as one is solved.`,
    start: startRush,
    rounds: () => rushRounds(games.value, settings.value.rush, rushCases.value.isKnown),
    describe: (score) => count(score, 'case'),
  },
];

/** All games side by side. Their recordings take turns, and the one below the mouse goes first. */
export function GamesPage() {
  const isNarrow = useNarrow();
  const [turn, setTurn] = useState(0);
  const [pointed, setPointed] = useState<number | null>(null);
  return (
    <main class="page">
      <PageHead />
      <ul class="games">
        {GAMES.map(({ id, aim, line, short, start, rounds, describe, hasOld }, i) => {
          const best = bestScore(rounds());
          const name = NAMES[`games/${id}`];
          return (
            <li key={id} class="game-card" data-game={id} onPointerEnter={(event) => event.pointerType === 'mouse' && setPointed(i)} onPointerLeave={() => setPointed(null)}>
              <Clip game={id} shape={isNarrow ? 'wide' : 'tall'} isPlaying={i === (pointed ?? turn)} isLooping={pointed !== null} onEnd={() => setTurn((i + 1) % GAMES.length)} />
              <a class="game-open" href={`#games/${id}`} aria-label={`${name}, more about it`} />
              <span class="game-label">{aim}</span>
              {best !== null && <span class="game-label end on-narrow">Best {describe(best)}</span>}
              <div class="game-text">
                <div>
                  <h2>{name}</h2>
                  <p>{isNarrow ? short : line}</p>
                </div>
                <div class="game-foot">
                  <span class="on-wide">
                    {best === null ? (
                      hasOld?.() ? 'No points yet' : 'Not played yet'
                    ) : (
                      <>
                        Best <b>{describe(best)}</b>
                      </>
                    )}
                  </span>
                  <PlayButton name={name} start={start} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

function PlayButton({ name, start, class: className = '' }: { name: string; start(): void; class?: string }) {
  return (
    <button type="button" class={`play ${className}`} aria-label={`Play ${name}`} onClick={start}>
      <Icon name="play" /> Play
    </button>
  );
}

const PARTS: Record<GameId, (props: { rounds: GameRound[] }) => ComponentChildren> = {
  'turn-tide': TurnTide,
  'scramble-tunnel': ScrambleTunnel,
  'case-rush': CaseRush,
};

/** Everything about one game. */
export function GamePage({ id }: { id: GameId }) {
  const { about, start, rounds } = GAMES.find((game) => game.id === id)!;
  const Parts = PARTS[id];
  const name = NAMES[`games/${id}`];
  return (
    <main class="page">
      <UpLink class="up-link" />
      <section class="game-hero" data-game={id}>
        <Clip game={id} shape="wide" />
        <div class="game-text">
          <h1>{name}</h1>
          <p>{about}</p>
          <PlayButton name={name} start={start} class="big" />
        </div>
      </section>
      <Parts rounds={rounds()} />
    </main>
  );
}

const FOR_A_CURVE = 2;

interface LayoutProps {
  /** What this game calls one of them. */
  one?: 'round' | 'run';
  figures: Figure[];
  options?: ComponentChildren;
  /** The options are next to the figures. */
  isSplit?: boolean;
  rounds: GameRound[];
  notice?: ComponentChildren;
  chart: ComponentChildren;
  hard: ComponentChildren;
  rules: ComponentChildren;
}

/** The best round, what the user can choose, all rounds and what to work on, and the rules at the end. */
function Layout({ one = 'round', figures, options, isSplit, rounds, notice, chart, hard, rules }: LayoutProps) {
  return (
    <>
      {isSplit ? (
        <div class="columns">
          <section class="panel middle">
            <Figures list={figures} />
          </section>
          <section class="panel middle options">{options}</section>
        </div>
      ) : (
        <>
          {rounds.length > 0 && (
            <section class="panel">
              <Figures list={figures} />
            </section>
          )}
          {options && <section class="panel options">{options}</section>}
        </>
      )}
      {notice && <section class="panel">{notice}</section>}
      {rounds.length > 0 && (
        <div class="columns">
          {rounds.length < FOR_A_CURVE ? <Empty title={`Your ${one}s`}>The chart starts with your second {one}.</Empty> : chart}
          {hard}
        </div>
      )}
      <HowItWorks>{rules}</HowItWorks>
    </>
  );
}

function Empty({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section class="panel">
      <h2>{title}</h2>
      <p class="muted">{children}</p>
    </section>
  );
}

/** What holds the player up. */
function Hard({ found, title, none, note, children }: { found: number; title: string; none: string; note: string; children: ComponentChildren }) {
  if (!found) return <Empty title={title}>{none}</Empty>;
  return (
    <section class="panel slowest">
      {children}
      <p class="muted">{note}</p>
    </section>
  );
}

const moreOf = (found: number) => `Your next round has more of ${found === 1 ? 'it' : 'them'}.`;
const showRound = ({ id }: GameRound) => void (shownRound.value = id);

function TurnTide({ rounds }: { rounds: GameRound[] }) {
  const best = bestScore(rounds);
  const longest = longestRun(games.value);
  const hard = hardTurns(rounds);
  const { hopMusic } = settings.value;
  const older = timedRounds(games.value).length;
  return (
    <Layout
      one="run"
      isSplit
      options={
        <Switch isOn={hopMusic} onChange={() => changeSettings({ hopMusic: !hopMusic })}>
          Play music
        </Switch>
      }
      notice={
        older > 0 &&
        rounds.length < RECENT && (
          <>
            <h2>Runs have points now</h2>
            <p class="muted">
              Your {count(older, 'older run')} {older === 1 ? 'is' : 'are'} still saved, but without points.
            </p>
          </>
        )
      }
      rounds={rounds}
      figures={[
        { name: 'Best run', value: best === null ? '-' : inThousands(best), note: best === null ? undefined : 'points' },
        { name: 'Runs', value: rounds.length },
        { name: 'Longest run', value: longest ? lasting(longest) : '-', note: longest ? 'minutes' : undefined },
      ]}
      chart={<Runs rounds={rounds} />}
      hard={
        <Hard found={hard.length} title="The turns you miss most" none="No turn stands out so far." note="How often you missed each turn lately.">
          <HardTurns list={hard} />
        </Hard>
      }
      rules={
        <>
          <p>The tiles take you through a whole solve. Then the cube is scrambled again, and the next tide is harder.</p>
          <Specials />
          <p>
            A perfect turn is worth {WORTH.perfect} points, a good one {WORTH.good}. Blind tiles and clean triggers count double, and a solved cube gives you{' '}
            {inThousands(SOLVED_CUBE)}. Your combo goes up after {listOf(STEPS.map(String))} right turns in a row, to ×{STEPS.length + 1} at most. A mistake resets it.
          </p>
          <p>It gets faster for the first three and a half minutes. You have {LIVES} lives. Every mistake costs one.</p>
        </>
      }
    />
  );
}

function ScrambleTunnel({ rounds }: { rounds: GameRound[] }) {
  const best = bestScore(rounds);
  const slow = slowTurns(rounds);
  return (
    <Layout
      rounds={rounds}
      figures={[
        { name: 'Best round', value: best ?? '-', note: best === null ? undefined : 'turns' },
        { name: 'Rounds', value: rounds.length },
      ]}
      chart={<Scores rounds={rounds} one="turn" many="turns" />}
      hard={
        <Hard found={slow.length} title="Your slowest turns" none="No turn stands out so far." note={moreOf(slow.length)}>
          <SlowTurns list={slow} />
        </Hard>
      }
      rules={
        <>
          <p>
            The next four turns are always in sight. Every {FACE} correct turns in a row fill a face and give you one more second. After a wrong turn, turn it back. Your
            streak starts again.
          </p>
          <p>
            It starts with R, U and F. The other sides come after {ALL_SIDES} turns, half turns after {HALF_TURNS}.
          </p>
          <p>{words.flashing}</p>
        </>
      }
    />
  );
}

function CaseRush({ rounds }: { rounds: GameRound[] }) {
  const { rush, rushKnown } = settings.value;
  const { all, known, canChoose } = rushCases.value;
  const latest = rounds.slice(-RECENT);
  const solved = latest.reduce((sum, { score }) => sum + score, 0);
  const time = latest.reduce((sum, round) => sum + Object.values(round.rush!.cases).reduce((total, [, ms]) => total + ms, 0), 0);
  const best = bestScore(rounds);
  const slow = slowCases(rushRounds(games.value, rush), rushCases.value.chosen);
  return (
    <Layout
      rounds={rounds}
      figures={[
        {
          name: 'Best round',
          value: best ?? '-',
          note: best === null ? undefined : 'cases',
          onOpen: best === null ? undefined : () => showRound(rounds.find(({ score }) => score === best)!),
        },
        { name: 'Rounds', value: rounds.length },
        { name: 'Time per case', value: solved ? inSeconds(time / solved) : '-', note: solved ? 'lately' : undefined },
      ]}
      options={
        <>
          <div class="option">
            <span>Cases</span>
            <CasesChoice />
          </div>
          {hasKinds.value && (
            <div class="option">
              <span>Algorithms</span>
              <KindChoice />
            </div>
          )}
          {canChoose ? (
            <Switch isOn={rushKnown} onChange={() => changeSettings({ rushKnown: !rushKnown })}>
              Only cases you know
              <small>
                You have solved {known.length} of {all.length} from memory
              </small>
            </Switch>
          ) : (
            <p class="muted">{casesOf(rush).length} cases, and each choice has its own best round.</p>
          )}
        </>
      }
      chart={<Scores rounds={rounds} one="case" many="cases" />}
      hard={
        <Hard found={slow.length} title="Your slowest cases" none="No case stands out so far." note={moreOf(slow.length)}>
          <SlowCases list={slow} />
        </Hard>
      }
      rules={
        <>
          <p>Pretend that your cube looks like the one on the screen, and hold it like that for every case.</p>
          {rush === 'f2l' && <p>The first two layers are solved except for one pair. Put it in any way you like, and the next case comes up.</p>}
          <p>
            Every {ROW} cases in a row without help give you {ROW_BONUS / 1000} more seconds. Cases that take you long come up more often.
          </p>
          <p>{words.flashing}</p>
        </>
      }
    />
  );
}

const meanLately = (scores: number[]) =>
  scores.map((_, i) => {
    const latest = scores.slice(Math.max(0, i + 1 - RECENT), i + 1);
    return latest.reduce((sum, score) => sum + score, 0) / latest.length;
  });

function Scores({ rounds, one, many }: { rounds: GameRound[]; one: string; many: string }) {
  const scores = rounds.map(({ score }) => score);
  const line = meanLately(scores);
  const isRush = !!rounds[0].rush;
  /** With a handful of cases, a half one makes a difference. */
  const round = (value: number) => (isRush ? value.toFixed(1) : String(Math.round(value)));
  return (
    <ChartCard
      title="Your rounds"
      note={`Every point is a round, the curve is the average of your last ${RECENT}.${isRush ? ` ${words.roundDetails}` : ''}`}
      table={() => ({
        head: ['Date', isRush ? 'Cases' : 'Turns', 'Longest streak', 'Mistakes'],
        rows: rounds.map(({ date, score, streak, mistakes }) => [formatDate(date), score, streak, mistakes]).reverse(),
      })}
    >
      <LineChart
        label={`${isRush ? 'Cases' : 'Turns'} in ${rounds.length} rounds`}
        height={200}
        onPick={isRush ? (i) => showRound(rounds[i]) : undefined}
        line={line}
        dots={scores}
        end={round}
        axisLabel={(i) => shortDate(rounds[i].date)}
        read={(i, isPointed) => ({
          value: round(line[i]),
          name: `${many} lately`,
          mark: 'line',
          detail: `${scores[i]} ${scores[i] === 1 ? one : many}, ${count(rounds[i].mistakes, 'mistake')}${isPointed ? `, ${formatDate(rounds[i].date)}` : ''}`,
          detailMark: 'dot',
        })}
      />
    </ChartCard>
  );
}

/** What the runs of Turn Tide have brought. */
function Runs({ rounds }: { rounds: GameRound[] }) {
  const scores = rounds.map(({ score }) => score);
  const line = meanLately(scores);
  return (
    <ChartCard
      title="Your runs"
      note={`Every point is a run, the curve is the average of your last ${RECENT}.`}
      table={() => ({
        head: ['Date', 'Points', 'Minutes', 'Combo', 'Cubes'],
        rows: rounds.map(({ date, score, time, hop }) => [formatDate(date), inThousands(score), lasting(time), `×${hop!.combo}`, hop!.solves]).reverse(),
      })}
    >
      <LineChart
        label={`Points in ${rounds.length} runs`}
        height={200}
        line={line}
        dots={scores}
        end={inThousands}
        axisLabel={(i) => shortDate(rounds[i].date)}
        read={(i, isPointed) => ({
          value: inThousands(line[i]),
          name: 'points lately',
          mark: 'line',
          detail: `${inThousands(scores[i])} in ${lasting(rounds[i].time)}${isPointed ? `, ${formatDate(rounds[i].date)}` : ''}`,
          detailMark: 'dot',
        })}
      />
    </ChartCard>
  );
}
