import { formatTurn } from '../cube/model';
import type { GameRound } from '../data/records';
import { games, settings } from '../data/store';
import { slowTurns, tunnelRounds, type Pace } from '../game/pace';
import { BONUS, FACE, LENGTH } from '../game/round';
import { cube, lost, notice } from './cube';
import { SignButton } from './drillScreen';
import { again, endGame, gameReceiver, leaveGame, solveScramble, watchGame } from './game';
import { Clock, describeScore, FaceMeter, Flashes, GameTitle, LookName, MusicButtons, Reach, Score, useTunnel } from './gameParts';
import { HoldNote, useHold } from './holdHint';
import { leaveButton, LiveCube } from './parts';
import { anotherSong, raceSong, toggleSong } from './raceMusic';
import { inSeconds } from './text';
import { canSolveNow, SCRAMBLE_HOLD } from './timer';
import { describeTurn } from './turns';
import { words } from '../words';

/** Turns come one after the other, and the cube flies through a tunnel meanwhile. */
export function GameScreen() {
  const { round, result } = watchGame();
  useTunnel(gameReceiver, leaveGame, again);
  const isReady = !result && !!cube.value;
  useHold(isReady && round.phase === 'ready' ? SCRAMBLE_HOLD : null);
  return (
    <main class="game" onClick={leaveButton} data-phase={round.phase}>
      <LiveCube />
      {!result && <div class="shade" />}
      <Flashes full={round.faces} miss={round.mistakes} />
      {round.phase === 'play' && <Numbers />}
      {!result && round.phase === 'ready' && <Welcome />}
      {isReady && <NextTurns />}
      {result ? <Result result={result} /> : <Below />}
      {isReady && <MusicButtons song={round.phase === 'ready' ? raceSong.value?.name : null} isOn={settings.value.gameMusic} onNext={anotherSong} onToggle={toggleSong} />}
    </main>
  );
}

function Welcome() {
  // Any other turn does nothing yet, so it has to say which one it is.
  const [first] = watchGame().round.queue;
  return (
    <GameTitle name="Scramble Tunnel">
      <p>As many correct turns as you can in {LENGTH / 1000} seconds.</p>
      <p class="how-to-hold" role="status">
        <HoldNote {...SCRAMBLE_HOLD}>
          {describeTurn(first, SCRAMBLE_HOLD)} ({formatTurn(first)}) to start.
        </HoldNote>
      </p>
    </GameTitle>
  );
}

function Below() {
  const { round } = watchGame();
  const isNew = round.phase === 'play' && !round.last;
  return (
    <footer>
      <p role="status">
        {notice.value ||
          lost.value ||
          (isNew
            ? 'That was too far off, so here are new turns.'
            : cube.value?.isDemo && words.turnDemo)}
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
  return (
    <>
      <Score score={round.score} best={best} one="turn" many="turns" />
      <LookName points={round.score} />
      <FaceMeter streak={round.streak} invitation={`${FACE} in a row: +${BONUS / 1000}s`} />
      <Clock left={(now) => round.left(now)} length={LENGTH} bonuses={round.faces} bonus={BONUS} />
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

function Result({ result }: { result: GameRound }) {
  const { best, isListening } = watchGame();
  const { score, streak, mistakes, time } = result;
  const slow = slowTurns(tunnelRounds(games.value));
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
      <Reach score={score} worth={1} many="turns" />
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
        {cube.value && canSolveNow.value && (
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

/** Turns that hold the player up. */
export function SlowTurns({ list }: { list: Pace[] }) {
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
