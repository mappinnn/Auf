import type { Stage } from '../cube/stages';
import { games, settings } from '../data/store';
import { slowCases, type SlowCase } from '../game/cases';
import { rushRounds } from '../game/pace';
import { BONUS, LENGTH, ROW } from '../game/rush';
import { CasesChoice, hasKinds, KindChoice } from './caseChoices';
import { CasePicture } from './casePicture';
import { cube, lost, notice } from './cube';
import { GOALS, SignButton } from './drillScreen';
import { Clock, describeScore, FaceMeter, Flashes, GameTitle, LookName, MusicButtons, Reach, Score, useTunnel } from './gameParts';
import { HoldNote, useHold } from './holdHint';
import { leaveButton, LiveCube } from './parts';
import { anotherSong, raceSong, toggleSong } from './raceMusic';
import { drill, endRush, go, leaveRush, POINTS, restart, reveal, rushCases, rushReceiver, skip, toggleDetails, watchRush } from './rush';
import { inSeconds } from './text';
import { AlgSteps } from './turns';
import { showCase } from './windows';

/** The cases have to be easy to see, and nothing else is as important. */
const SIZE = 1.24;

/** Cases come flying through the tunnel, one after the other. */
export function RushScreen() {
  const { round, countdown } = watchRush();
  useTunnel(rushReceiver, leaveRush, go, SIZE);
  useHold(round.phase === 'ready' ? drill.hold : null);
  const isOver = round.phase === 'over';
  return (
    <main class="game rush" onClick={leaveButton} data-phase={countdown === null ? round.phase : 'play'}>
      <LiveCube />
      {!isOver && <div class="shade" />}
      <Flashes full={round.score} miss={round.mistakes + round.missed.length} />
      {round.phase === 'play' && <Numbers />}
      {countdown !== null && (
        <p class="countdown" role="status" key={countdown}>
          {countdown}
        </p>
      )}
      {!isOver && round.phase === 'ready' && countdown === null && <Welcome />}
      {isOver ? <Result /> : <Below />}
      {!isOver && cube.value && (
        <MusicButtons song={round.phase === 'ready' && countdown === null ? raceSong.value?.name : null} isOn={settings.value.gameMusic} onNext={anotherSong} onToggle={toggleSong} />
      )}
    </main>
  );
}

function Welcome() {
  const { set } = watchRush();
  return (
    <GameTitle name="Case Rush">
      <p>
        As many {set === 'f2l' ? 'pairs' : 'cases'} as you can in {LENGTH / 1000} seconds. Pretend that your cube looks like the one on the screen.
      </p>
      <p class="how-to-hold" role="status">
        <HoldNote {...drill.hold}>Start whenever you like.</HoldNote>
      </p>
    </GameTitle>
  );
}

function Numbers() {
  const { round, best } = watchRush();
  return (
    <>
      <Score score={round.score} best={best} one="case" many="cases" />
      <LookName points={round.score * POINTS} />
      <FaceMeter streak={round.streak} invitation={`${ROW} in a row: +${BONUS / 1000}s`} />
      <Clock left={(now) => round.left(now)} length={LENGTH} bonuses={round.rows} bonus={BONUS} />
    </>
  );
}

/** On a phone, a second line would cover the slot. */
const goalOf = (stage: Stage) => (stage === 'f2l' ? 'Put in the missing pair' : GOALS[stage]);

/** What to do, and how to ask for something without letting go of the cube. */
function Below() {
  const { round, countdown, note } = watchRush();
  const { phase, revealed, guide, started, knowsSides, isLost, asking } = drill;
  const isCase = round.phase === 'play' && phase === 'case' && !!round.current;
  const isOffTheWay = isCase && revealed && isLost && !asking;
  return (
    <footer>
      <div class="rush-task" role="status">
        {isCase && revealed && !isOffTheWay ? (
          <AlgSteps steps={guide!.steps} fix={asking ? [] : guide!.fix} hold={guide!.currentHold} />
        ) : (
          isCase && <h2>{round.isOvertime(performance.now()) ? 'Time is up. Finish this one!' : goalOf(round.current!.stage)}</h2>
        )}
        {/* It keeps its place, so that nothing jumps. */}
        {round.phase === 'play' ? <p>{note || (isOffTheWay && 'That went far from the algorithm. Start again with D4.')}</p> : <p>{notice.value || lost.value}</p>}
      </div>
      {round.phase === 'ready' && countdown === null && cube.value && (
        <div class="rush-cases">
          <div>
            <CasesChoice />
            <kbd title="Turn the front halfway round for the next one">F2</kbd>
          </div>
          {hasKinds.value && <KindChoice />}
        </div>
      )}
      <div class="actions">
        {isCase ? (
          <>
            {!revealed && (
              <SignButton sign="L4" keyName={null} onClick={reveal}>
                Show algorithm
              </SignButton>
            )}
            {started && (
              <SignButton sign="D4" keyName={null} onClick={() => restart()}>
                Start again
              </SignButton>
            )}
            <SignButton sign={knowsSides ? 'R4' : null} keyName={null} onClick={skip}>
              Skip
            </SignButton>
          </>
        ) : (
          round.phase === 'ready' &&
          countdown === null &&
          cube.value && (
            <SignButton sign="U2" isMain onClick={go}>
              Start
            </SignButton>
          )
        )}
        {round.phase === 'ready' ? (
          countdown === null && (
            <SignButton sign={cube.value ? 'B4' : null} onClick={endRush}>
              Done
            </SignButton>
          )
        ) : (
          <button type="button" onClick={endRush}>
            End
          </button>
        )}
      </div>
    </footer>
  );
}

function Result() {
  const { round, best, set, result, isListening } = watchRush();
  const { score, longest, missed, times } = round;
  const total = Object.values(times).reduce((sum, [, time]) => sum + time, 0);
  const slow = slowCases(rushRounds(games.value, set), rushCases.value.chosen);
  return (
    <section class="game-result">
      <h1>
        <b>{score}</b> <span class="hidden-text">{score === 1 ? 'case' : 'cases'}</span>
      </h1>
      <p class={best !== null && score > best ? 'verdict good' : 'verdict'}>{score ? describeScore(score, best) : 'No case solved, so this round is not saved'}</p>
      <dl>
        <div>
          <dt>Longest streak</dt>
          <dd>{longest}</dd>
        </div>
        <div>
          <dt>Time per case</dt>
          <dd>{score ? inSeconds(total / score) : '-'}</dd>
        </div>
        <div>
          <dt>Skipped or helped</dt>
          <dd>{missed.length}</dd>
        </div>
      </dl>
      {score > 0 && <Reach score={score} worth={POINTS} many="cases" />}
      {slow.length > 0 && (
        <div class="worst">
          <SlowCases list={slow} />
          <p>This counts your latest rounds. The next one has more of {slow.length === 1 ? 'it' : 'them'}.</p>
        </div>
      )}
      {/* While the hands are still turning, commands don't count yet. */}
      <div class="game-buttons" data-listening={isListening}>
        {cube.value && (
          <SignButton sign="U2" isMain onClick={go}>
            Play again
          </SignButton>
        )}
        {result && (
          <SignButton sign={cube.value ? 'F2' : null} onClick={toggleDetails}>
            Details
          </SignButton>
        )}
        <SignButton sign="B4" onClick={endRush}>
          Done
        </SignButton>
      </div>
    </section>
  );
}

/** Cases that hold the player up. A click shows everything about one of them. */
export function SlowCases({ list }: { list: SlowCase[] }) {
  return (
    <>
      <h2>{list.length === 1 ? 'Your slowest case' : 'Your slowest cases'}</h2>
      <ol class="worst-cases">
        {list.map(({ item, time, missed }) => (
          <li key={item.id}>
            <button type="button" onClick={() => showCase(item.id)} title={`Details of ${item.label}`}>
              <CasePicture item={item} size={44} />
              <b>{item.label}</b>
              <small>
                {time !== null && inSeconds(time)}
                {missed > 0 && <span>{missed === 1 ? 'missed once' : `missed ${missed} times`}</span>}
              </small>
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}
