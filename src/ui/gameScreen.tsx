import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { formatTurn } from '../cube/model';
import type { GameRound } from '../data/records';
import { changeSettings, games, settings } from '../data/store';
import { bestScore, slowTurns, type Pace } from '../game/pace';
import { ALL_SIDES, BONUS, FACE, HALF_TURNS, LENGTH } from '../game/round';
import { Tunnel } from '../view/tunnel';
import { ChartCard, LineChart } from './charts';
import { cube, liveView, notice, receiveTurns } from './cube';
import { NoCube, SignButton } from './drillScreen';
import { again, endGame, gameReceiver, leaveGame, playIn, solveScramble, startGame, watchGame } from './game';
import { leaveButton, LiveCube, useKeys } from './parts';
import { count, formatDate, inSeconds, shortDate } from './text';
import { fastest } from './timer';

/** Turns come one after the other, and the cube flies through a tunnel meanwhile. */
export function GameScreen() {
  const { round, result } = watchGame();
  useEffect(() => {
    const { view } = liveView();
    const tunnel = new Tunnel();
    view.setBackdrop(tunnel);
    playIn(tunnel);
    const stop = receiveTurns(gameReceiver);
    return () => {
      stop();
      playIn(null);
      view.setBackdrop(null);
      leaveGame();
    };
  }, []);
  useKeys((key, event) => {
    if (key !== ' ') return;
    event.preventDefault(); // the page would scroll
    again();
  });
  const isReady = !result && !!cube.value;
  return (
    <main class="game" onClick={leaveButton} data-phase={round.phase} data-off={round.isOff}>
      <LiveCube />
      {!result && <div class="shade" />}
      {/* Another key is another element, so the light goes on anew. */}
      {round.faces > 0 && <div class="flash full" key={`full-${round.faces}`} />}
      {round.mistakes > 0 && <div class="flash miss" key={`miss-${round.mistakes}`} />}
      {round.phase === 'play' && <Numbers />}
      {!result && round.phase === 'ready' && <Welcome />}
      {isReady && <NextTurns />}
      {result ? <Result result={result} /> : <Below />}
    </main>
  );
}

function Welcome() {
  if (!cube.value) {
    return (
      <div class="game-title">
        <NoCube />
      </div>
    );
  }
  return (
    <div class="game-title">
      <h1>Scramble Tunnel</h1>
      <p>
        As many correct turns as you can in {LENGTH / 1000} seconds. Your first turn starts the clock.
        <br />
        Hold the cube with white on top and green in front.
      </p>
    </div>
  );
}

function Below() {
  const { round } = watchGame();
  const isNew = round.phase === 'play' && !round.last;
  return (
    <footer>
      <p role="status">
        {notice.value ||
          (isNew
            ? 'That was too far off, so here are new turns.'
            : cube.value?.isDemo && 'Turn the cube with the keyboard: I K right, J F up, H G front, D E left, S L down, W O back.')}
      </p>
      {round.phase === 'ready' ? (
        <SignButton sign={cube.value ? 'B4' : null} onClick={endGame}>
          Done
        </SignButton>
      ) : (
        <button type="button" onClick={endGame}>
          End
        </button>
      )}
    </footer>
  );
}

/** Score, streak and time. */
function Numbers() {
  const { round, best } = watchGame();
  const { score, streak } = round;
  const filled = streak && streak % FACE === 0 ? FACE : streak % FACE;
  return (
    <>
      <p class="score">
        <b>{score}</b>
        <small>
          {score === 1 ? 'turn' : 'turns'}
          {best !== null && <span>best {best}</span>}
        </small>
      </p>
      <div class="face-meter">
        <div aria-hidden="true">
          {Array.from({ length: FACE }, (_, i) => (
            <i key={i} class={i < filled ? 'on' : ''} />
          ))}
        </div>
        <span>{streak ? `${streak} in a row` : 'Fill the face'}</span>
      </div>
      <Clock />
    </>
  );
}

/** In the last seconds, tenths count. */
const LAST = 10_000;

/** Changes with every frame, without redrawing the page. */
function Clock() {
  const { round } = watchGame();
  const [text, bar] = [useRef<HTMLElement>(null), useRef<HTMLElement>(null)];
  useLayoutEffect(() => {
    let frame = 0;
    const write = () => {
      const left = round.left(performance.now());
      const isLast = left < LAST;
      text.current!.textContent = isLast ? (left / 1000).toFixed(1) : String(Math.ceil(left / 1000));
      text.current!.dataset.last = bar.current!.dataset.last = String(isLast);
      bar.current!.style.transform = `scaleX(${Math.min(1, left / LENGTH)})`;
      frame = requestAnimationFrame(write);
    };
    write();
    return () => cancelAnimationFrame(frame);
  }, [round]);
  return (
    <>
      <p class="time" role="timer">
        <small>
          seconds
          <span>left</span>
        </small>
        <b ref={text} />
        {round.faces > 0 && (
          <span class="bonus" key={round.faces}>
            +{BONUS / 1000} s
          </span>
        )}
      </p>
      <div class="time-line">
        <i ref={bar} />
      </div>
    </>
  );
}

/** Where the turns are on their way to the middle: distance, size and how clear they are. */
const PLACES = [
  [0, 1, 1],
  [148, 0.64, 1],
  [242, 0.54, 0.86],
  [323, 0.46, 0.66],
  [392, 0.39, 0.42],
  [450, 0.3, 0],
];
const DONE = [-150, 0.55, 0];

function placed(at: number) {
  const [x, scale, opacity] = at < 0 ? DONE : PLACES[Math.min(at, PLACES.length - 1)];
  return { transform: `translateX(calc(${x} * var(--unit))) scale(${scale})`, opacity };
}

/** The turn to do in the middle, and those after it to its right. */
function NextTurns() {
  const { queue, last, score, deals, isOff, isHalfway, wayBack } = watchGame().round;
  const [back] = wayBack;
  const tiles = [...(last ? [{ turn: last, at: -1 }] : []), ...queue.map((turn, at) => ({ turn, at }))];
  return (
    <div class="next-turns">
      <ol aria-label="Next turns" class={isOff ? 'waiting' : ''}>
        {tiles.map(({ turn, at }) => (
          <li key={`${deals}-${score + at}`} class={at ? '' : isHalfway ? 'now half' : 'now'} style={placed(at)} aria-hidden={at < 0 || at > 4}>
            {formatTurn(turn)}
          </li>
        ))}
      </ol>
      {back && (
        <p class="undo" key={wayBack.length} role="status">
          Turn it back <b>{formatTurn(back)}</b>
        </p>
      )}
    </div>
  );
}

function describeScore(score: number, best: number | null): string {
  if (best === null) return 'Your first round';
  if (score > best) return `New best, ${score - best} more than before`;
  return score === best ? 'As many as in your best round' : `Your best is ${best}`;
}

function Result({ result }: { result: GameRound }) {
  const { best, isListening } = watchGame();
  const { score, streak, mistakes, time } = result;
  const slow = slowTurns(games.value);
  return (
    <section class="game-result">
      <h1>
        <b>{score}</b> <span class="hidden-text">{score === 1 ? 'turn' : 'turns'}</span>
      </h1>
      <p class={best !== null && score > best ? 'verdict good' : 'verdict'}>{describeScore(score, best)}</p>
      <dl>
        <div>
          <dt>Longest streak</dt>
          <dd>{streak}</dd>
        </div>
        <div>
          <dt>Turns per second</dt>
          <dd>{((score / time) * 1000).toFixed(1)}</dd>
        </div>
        <div>
          <dt>Mistakes</dt>
          <dd>{mistakes}</dd>
        </div>
      </dl>
      {slow.length > 0 && (
        <div>
          <SlowTurns list={slow} />
          <p>The next round has more of {slow.length === 1 ? 'it' : 'them'}.</p>
        </div>
      )}
      {/* While the hands are still turning, commands don't count yet. */}
      <div class="game-buttons" data-listening={isListening}>
        <SignButton sign="U2" isMain onClick={again}>
          Play again
        </SignButton>
        {cube.value && (
          <SignButton sign="F2" onClick={solveScramble}>
            Solve this scramble
          </SignButton>
        )}
        <SignButton sign="B4" onClick={endGame}>
          Done
        </SignButton>
      </div>
    </section>
  );
}

function SlowTurns({ list }: { list: Pace[] }) {
  return (
    <>
      <h2>Your slowest {list.length === 1 ? 'turn' : 'turns'}</h2>
      <ol class="slow-turns">
        {list.map(({ turn, time }) => (
          <li key={turn}>
            <b>{turn}</b>
            <i class="meter">
              <span style={{ width: `${(time / list[0].time) * 100}%` }} />
            </i>
            <small>{inSeconds(time)}</small>
          </li>
        ))}
      </ol>
    </>
  );
}

/** The page before and after the rounds. */
export function GamePage() {
  const list = games.value;
  const best = bestScore(list);
  const slow = slowTurns(list);
  const { gameSound } = settings.value;
  return (
    <>
      <section class="panel game-start">
        <header>
          <h2>Scramble Tunnel</h2>
          <button type="button" class="primary" onClick={startGame}>
            Play
          </button>
        </header>
        <div class="figures">
          <div>
            <span>Best round</span>
            <b>{best ?? '-'}</b>
            <small>{best === null ? 'Not played yet' : 'turns'}</small>
          </div>
          <div>
            <span>Rounds</span>
            <b>{list.length}</b>
          </div>
          <div>
            <span>Fastest scramble</span>
            <b>{fastest.value === null ? '-' : inSeconds(fastest.value)}</b>
            <small>in the timer</small>
          </div>
        </div>
        <p class="muted">
          Turns appear one after the other, and you do as many as you can in {LENGTH / 1000} seconds. The next four are always in sight. Every {FACE} correct
          turns in a row fill a face and give you one more second. A wrong turn ends the row and has to go back first. A round starts with R, U and F. The other sides
          come after {ALL_SIDES} turns, half turns after {HALF_TURNS}.
        </p>
        <label class="check">
          <input type="checkbox" checked={gameSound} onChange={() => changeSettings({ gameSound: !gameSound })} />
          Play a tone with every turn
        </label>
      </section>
      <Scores />
      {slow.length > 0 && (
        <section class="panel">
          <SlowTurns list={slow} />
          <p class="muted">Your next round has more of {slow.length === 1 ? 'it' : 'them'}.</p>
        </section>
      )}
    </>
  );
}

/** The score after so many rounds, on average of the latest ones. */
const LATELY = 5;

function Scores() {
  const list = games.value;
  if (list.length < 2) return null;
  const scores = list.map(({ score }) => score);
  const line = scores.map((_, i) => {
    const latest = scores.slice(Math.max(0, i + 1 - LATELY), i + 1);
    return latest.reduce((sum, score) => sum + score, 0) / latest.length;
  });
  return (
    <ChartCard
      title="Your rounds"
      note={`Every point is a round, and the curve is the mean of your last ${LATELY}`}
      table={() => ({
        head: ['Date', 'Turns', 'Longest streak', 'Mistakes'],
        rows: list.map(({ date, score, streak, mistakes }) => [formatDate(date), score, streak, mistakes]).reverse(),
      })}
    >
      <LineChart
        label={`Turns in ${list.length} rounds`}
        height={200}
        line={line}
        dots={scores}
        end={(value) => String(Math.round(value))}
        axisLabel={(i) => shortDate(list[i].date)}
        read={(i, isPointed) => ({
          value: String(Math.round(line[i])),
          name: 'turns lately',
          mark: 'line',
          detail: `${count(scores[i], 'turn')}, ${count(list[i].mistakes, 'mistake')}${isPointed ? `, ${formatDate(list[i].date)}` : ''}`,
          detailMark: 'dot',
        })}
      />
    </ChartCard>
  );
}
