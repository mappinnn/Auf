import type { ComponentChildren } from 'preact';
import { casesOf, slowCases } from '../game/cases';
import type { GameRound, RushSet } from '../data/records';
import { changeSettings, games, settings } from '../data/store';
import { LIVES } from '../game/hop';
import { bestScore, hardTurns, hopRounds, RECENT, rushRounds, slowTurns, tunnelRounds } from '../game/pace';
import { ALL_SIDES, FACE, HALF_TURNS, LENGTH } from '../game/round';
import { BONUS as ROW_BONUS, LENGTH as RUSH_LENGTH, ROW } from '../game/rush';
import { ChartCard, LineChart } from './charts';
import { startGame } from './game';
import { SlowTurns } from './gameScreen';
import { startHop } from './hop';
import { HardTurns } from './hopScreen';
import { Choice } from './parts';
import { rushCases, startRush } from './rush';
import { SlowCases } from './rushScreen';
import { count, formatDate, inSeconds, lasting, shortDate } from './text';
import { fastest } from './timer';
import { shownRound } from './windows';

/** All games, before and after the rounds. */
export function GamePage() {
  const { rush, gameSound } = settings.value;
  const [turned, solved, hopped] = [tunnelRounds(games.value), rushRounds(games.value, rush), hopRounds(games.value)];
  const [turns, cases, hard] = [slowTurns(turned), slowCases(solved, rushCases.value.chosen), hardTurns(hopped)];
  return (
    <>
      {/* Each game keeps its column, so a box stays where it is when another game has nothing to show yet. */}
      <div class="columns level games">
        <TunnelCard rounds={turned} />
        <RushCard rounds={solved} />
        <HopCard rounds={hopped} />
        {[turned, solved, hopped].some(({ length }) => length >= FOR_A_CURVE) && (
          <>
            <Scores rounds={turned} title="Scramble Tunnel" one="turn" many="turns" />
            <Scores rounds={solved} title="Case Rush" one="case" many="cases" />
            <Lengths rounds={hopped} />
          </>
        )}
        {[turns, cases, hard].some(({ length }) => length > 0) && (
          <>
            <Slowest found={turns.length} title="Your slowest turns" none="No turn stands out so far." note={MORE}>
              <SlowTurns list={turns} />
            </Slowest>
            <Slowest found={cases.length} title="The cases that cost you the most" none="No case stands out so far." note={MORE}>
              <SlowCases list={cases} />
            </Slowest>
            <Slowest found={hard.length} title="The turns you miss most" none="No turn stands out so far." note={() => 'Out of all tiles with that turn lately.'}>
              <HardTurns list={hard} />
            </Slowest>
          </>
        )}
      </div>
      <label class="check">
        <input type="checkbox" checked={gameSound} onChange={() => changeSettings({ gameSound: !gameSound })} />
        Play tones in Scramble Tunnel and Case Rush
      </label>
    </>
  );
}

const MORE = (found: number) => `Your next round has more of ${found === 1 ? 'it' : 'them'}.`;

const FOR_A_CURVE = 2;

/** Says that there is nothing to show yet. Only next to the other games, so not in a single column. */
function Empty({ kind, title, children }: { kind: 'chart-card' | 'slowest'; title: string; children: ComponentChildren }) {
  return (
    <section class={`panel ${kind} still-empty`}>
      <header>
        <h2>{title}</h2>
      </header>
      <p class="muted">{children}</p>
    </section>
  );
}

function Slowest({ found, title, none, note, children }: { found: number; title: string; none: string; note(found: number): string; children: ComponentChildren }) {
  if (!found) {
    return (
      <Empty kind="slowest" title={title}>
        {none}
      </Empty>
    );
  }
  return (
    <section class="panel slowest">
      {children}
      <p class="muted">{note(found)}</p>
    </section>
  );
}

type Figure = [name: string, value: string | number, note?: string, onOpen?: () => void];

function GameCard({ title, figures, play, children }: { title: string; figures: Figure[]; play(): void; children: ComponentChildren }) {
  return (
    <section class="panel game-start">
      <header>
        <h2>{title}</h2>
        <button type="button" class="primary" onClick={play}>
          Play
        </button>
      </header>
      <div class="figures">
        {figures.map(([name, value, note, onOpen]) => (
          <div key={name}>
            <span>{name}</span>
            <b>
              {onOpen ? (
                <button type="button" class="link" onClick={onOpen} title={`Details of your ${name.toLowerCase()}`}>
                  {value}
                </button>
              ) : (
                value
              )}
            </b>
            <small>{note}</small>
          </div>
        ))}
      </div>
      {children}
    </section>
  );
}

function bestFigure(rounds: GameRound[], unit: string, onOpen?: (round: GameRound) => void): Figure {
  const best = bestScore(rounds);
  if (best === null) return ['Best round', '-', 'Not played yet'];
  const round = rounds.find(({ score }) => score === best)!;
  return ['Best round', best, unit, onOpen && (() => onOpen(round))];
}

const showRound = ({ id }: GameRound) => void (shownRound.value = id);

function TunnelCard({ rounds }: { rounds: GameRound[] }) {
  return (
    <GameCard
      title="Scramble Tunnel"
      play={startGame}
      figures={[bestFigure(rounds, 'turns'), ['Rounds', rounds.length], ['Fastest scramble', fastest.value === null ? '-' : inSeconds(fastest.value), 'in the timer']]}
    >
      <p class="muted">
        For faster scrambles: do as many turns as you can in {LENGTH / 1000} seconds. The next four are always in sight. Every {FACE} correct turns in a row fill a face
        and give you one more second. A wrong turn ends the row and has to go back first.
      </p>
      <p class="muted">
        It starts with R, U and F. The other sides come after {ALL_SIDES} turns, half turns after {HALF_TURNS}.
      </p>
    </GameCard>
  );
}

const PARTS = ['both', 'oll', 'pll'] as const;
type Part = (typeof PARTS)[number];

function RushCard({ rounds }: { rounds: GameRound[] }) {
  const { rush, rushKnown } = settings.value;
  const [kind, part = 'both'] = rush.split('-') as ['two' | 'full', Part | undefined];
  const { all, known, canChoose } = rushCases.value;
  const choose = (nextKind: typeof kind, nextPart: Part) => changeSettings({ rush: (nextPart === 'both' ? nextKind : `${nextKind}-${nextPart}`) as RushSet });
  const latest = rounds.slice(-RECENT);
  const solved = latest.reduce((sum, { score }) => sum + score, 0);
  const time = latest.reduce((sum, round) => sum + Object.values(round.rush!.cases).reduce((total, [, ms]) => total + ms, 0), 0);
  return (
    <GameCard
      title="Case Rush"
      play={startRush}
      figures={[bestFigure(rounds, 'cases', showRound), ['Rounds', rounds.length], ['Time per case', solved ? inSeconds(time / solved) : '-', solved ? 'lately' : undefined]]}
    >
      <p class="muted">
        For the last layer: find and solve as many cases as you can in {RUSH_LENGTH / 1000} seconds. The next one comes up as soon as one is solved. Every {ROW} in a row
        without help give you {ROW_BONUS / 1000} more seconds. Cases that take you long come up more often.
      </p>
      <div class="rush-choice">
        <Choice label="Algorithms" value={kind} options={[['two', '2-look'], ['full', 'Full']]} onChange={(value) => choose(value, part)} />
        <Choice label="Steps" value={part} options={[['both', 'OLL and PLL'], ['oll', 'OLL'], ['pll', 'PLL']]} onChange={(value) => choose(kind, value)} />
      </div>
      {canChoose ? (
        <label class="check">
          <input type="checkbox" checked={rushKnown} onChange={() => changeSettings({ rushKnown: !rushKnown })} />
          Only cases you have solved from memory before ({known.length} of {all.length})
        </label>
      ) : (
        <p class="muted">{casesOf(rush).length} cases, and each choice has its own best round.</p>
      )}
    </GameCard>
  );
}

function HopCard({ rounds }: { rounds: GameRound[] }) {
  const { hopMusic } = settings.value;
  const best = bestScore(rounds);
  const solves = Math.max(0, ...rounds.map(({ hop }) => hop!.solves));
  return (
    <GameCard
      title="Turn Tide"
      play={startHop}
      figures={[['Longest run', best === null ? '-' : lasting(best * 1000), best === null ? 'Not played yet' : 'minutes'], ['Runs', rounds.length], ['Cubes solved', solves || '-', solves ? 'in one run' : undefined]]}
    >
      <p class="muted">
        For steady hands: your cube hops from island to island, and every coloured tile is a turn. Do it right on the beat. The islands lead through a solve, then
        the cube is mixed and the next solve begins.
      </p>
      <p class="muted">
        Every island is faster than the last one. {LIVES} mistakes end the run, but there are spare stickers on the way.
      </p>
      <label class="check">
        <input type="checkbox" checked={hopMusic} onChange={() => changeSettings({ hopMusic: !hopMusic })} />
        Play music
      </label>
    </GameCard>
  );
}

const meanLately = (scores: number[]) =>
  scores.map((_, i) => {
    const latest = scores.slice(Math.max(0, i + 1 - RECENT), i + 1);
    return latest.reduce((sum, score) => sum + score, 0) / latest.length;
  });

function Scores({ rounds, title, one, many }: { rounds: GameRound[]; title: string; one: string; many: string }) {
  if (rounds.length < FOR_A_CURVE) {
    return (
      <Empty kind="chart-card" title={title}>
        Play two rounds, and your curve starts here.
      </Empty>
    );
  }
  const scores = rounds.map(({ score }) => score);
  const line = meanLately(scores);
  const isRush = !!rounds[0].rush;
  /** With a handful of cases, a half one makes a difference. */
  const round = (value: number) => (isRush ? value.toFixed(1) : String(Math.round(value)));
  return (
    <ChartCard
      title={title}
      note={`Every point is a round, the curve is the mean of your last ${RECENT}.${isRush ? ' Click one for details.' : ''}`}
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

/** How long the runs over the islands were. */
function Lengths({ rounds }: { rounds: GameRound[] }) {
  if (rounds.length < FOR_A_CURVE) {
    return (
      <Empty kind="chart-card" title="Turn Tide">
        Play two rounds, and your curve starts here.
      </Empty>
    );
  }
  const scores = rounds.map(({ score }) => score);
  const line = meanLately(scores);
  const text = (seconds: number) => lasting(Math.round(seconds) * 1000);
  return (
    <ChartCard
      title="Turn Tide"
      note={`Every point is a run, the curve is the mean of your last ${RECENT}.`}
      table={() => ({
        head: ['Date', 'Minutes', 'Cubes solved', 'Longest streak', 'Beats per minute'],
        rows: rounds.map(({ date, score, streak, hop }) => [formatDate(date), text(score), hop!.solves, streak, hop!.bpm]).reverse(),
      })}
    >
      <LineChart
        label={`Length of ${rounds.length} runs`}
        height={200}
        line={line}
        dots={scores}
        end={text}
        axisLabel={(i) => shortDate(rounds[i].date)}
        read={(i, isPointed) => ({
          value: text(line[i]),
          name: 'minutes lately',
          mark: 'line',
          detail: `${text(scores[i])}, ${count(rounds[i].hop!.solves, 'cube')} solved${isPointed ? `, ${formatDate(rounds[i].date)}` : ''}`,
          detailMark: 'dot',
        })}
      />
    </ChartCard>
  );
}
