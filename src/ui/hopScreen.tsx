import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { GameRound } from '../data/records';
import { games, settings } from '../data/store';
import { isHit, levelOf, LIVES, PERFECT, type Hop, type Leg } from '../game/hop';
import { easyRounds, hardTurns, hopRounds, type Trouble } from '../game/pace';
import { tideOf } from '../game/tides';
import { IslandStage } from '../view/islands/stage';
import { cube, notice, receiveTurns } from './cube';
import { NoCube, SignButton } from './drillScreen';
import { Flashes, MusicButtons } from './gameParts';
import { endHop, frame, go, hopReceiver, isSolvable, leaveHop, nextSong, showOn, solveIt, toggleMusic, togglePause, watchHop, type Word } from './hop';
import { HoldHint } from './holdHint';
import { News, Specials } from './hopSpecials';
import { isHeld } from './holding';
import { leaveButton, useKeys } from './parts';
import { count, lasting, percent } from './text';
import { SCRAMBLE_HOLD } from './timer';

/** The cube hops over the sea, and every tile it lands on is a turn. */
export function HopScreen() {
  const { hop, result } = watchHop();
  const { phase, isPaused } = hop;
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = place.current!;
    const stage = new IslandStage(host, (now) => {
      // Words stay next to the cube.
      const { x, y } = stage.show.above;
      host.parentElement!.style.setProperty('--x', `${(x * 100).toFixed(1)}%`);
      host.parentElement!.style.setProperty('--y', `${(y * 100).toFixed(1)}%`);
      return frame(now);
    });
    showOn(stage.show);
    const unwatch = isHeld.subscribe((isRight) => stage.show.outline(isRight));
    const stop = receiveTurns(hopReceiver);
    return () => {
      stop();
      unwatch();
      showOn(null);
      stage.dispose();
      leaveHop();
    };
  }, []);
  useKeys((key, event) => {
    if (key !== ' ') return;
    event.preventDefault(); // the page would scroll
    (phase === 'play' ? togglePause : go)();
  });
  return (
    <main class="game hop" onClick={leaveButton} data-phase={phase === 'play' && isPaused ? 'pause' : phase}>
      <div class="hop-stage" ref={place} />
      {phase !== 'over' && <div class="shade" />}
      <Flashes full={hop.solves} miss={hop.mistakes} />
      {phase === 'ready' && <Welcome />}
      {phase === 'play' && <Numbers />}
      {phase === 'over' ? <Result result={result} /> : <Below />}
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
      <h1>Turn Tide</h1>
      <p>
        A coloured tile is a turn: do it when the cube lands, just as the white frame closes. On grey tiles, there is nothing to do. The further
        you get, the faster it goes, and nine mistakes end the run.
      </p>
      <Specials />
      <HoldHint {...SCRAMBLE_HOLD} />
    </div>
  );
}

const PARTS: Record<Leg['kind'], string> = { mix: 'Mix the cube', cross: 'Cross', pair: 'Pair', oll: 'Top colour', pll: 'Last turns' };

/** What the turns after an island are for. */
function nameOf({ kind, name, round }: Leg, { legs }: Hop): string {
  if (kind === 'pair') return `Pair ${legs.filter((leg) => leg.round === round && leg.kind === 'pair').findIndex((leg) => leg.name === name) + 1}`;
  return name ? `${PARTS[kind]}: ${name}` : PARTS[kind];
}

/** After so many runs, nobody has to explain the special tiles any more. */
const ENOUGH_RUNS = 12;

function Numbers() {
  const { hop, best, words, isBest } = watchHop();
  const { leg, solves, isPaused } = hop;
  const last = words.at(-1);
  return (
    <>
      <p class="score" data-best={isBest}>
        <Lasted hop={hop} />
        <small>
          minutes
          {best !== null && <span>{isBest ? 'new best' : `best ${lasting(best * 1000)}`}</span>}
        </small>
      </p>
      {leg && (
        <p class="look-name" key={leg.index}>
          {nameOf(leg, hop)}
        </p>
      )}
      <Lives hop={hop} />
      <p class="time">
        <small>
          turns
          <span>per second</span>
        </small>
        <b>{(leg ?? levelOf(0)).pace.toFixed(1)}</b>
      </p>
      {solves > 0 && <p class="hop-solves">{count(solves, 'cube')} solved</p>}
      {!isPaused && <News hop={hop} isNew={hopRounds(games.value).length + easyRounds(games.value).length < ENOUGH_RUNS} />}
      {isPaused ? (
        <div class="hop-pause" role="status">
          <h2>Paused</h2>
          <SignButton sign={cube.value ? 'U2' : null} keyName="the space bar" isMain onClick={togglePause}>
            Go on
          </SignButton>
        </div>
      ) : (
        last && <Said word={last} />
      )}
      <Scale words={words} good={leg?.good ?? levelOf(0).good} />
    </>
  );
}

/** Changes with every frame, without redrawing the page. */
function Lasted({ hop }: { hop: Hop }) {
  const text = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    let request = 0;
    const write = () => {
      const now = lasting(Math.max(0, hop.time()) * 1000);
      if (text.current!.textContent !== now) text.current!.textContent = now;
      request = requestAnimationFrame(write);
    };
    write();
    return () => cancelAnimationFrame(request);
  }, [hop]);
  return <b ref={text} role="timer" />;
}

/** A shorter row of right turns is nothing to talk about. */
const LONG_ROW = 5;

/** One sticker for each mistake that is left, and how far away the next spare one is. */
function Lives({ hop: { lives, streak, untilSpare } }: { hop: Hop }) {
  return (
    <div class="face-meter lives" data-low={lives <= 3} role="status">
      <div aria-hidden="true">
        {Array.from({ length: LIVES }, (_, i) => (
          <i key={i} class={i < lives ? 'on' : ''} />
        ))}
      </div>
      <span>{count(lives, 'sticker')} left</span>
      {streak >= LONG_ROW && <small>{untilSpare === null ? `${streak} in a row` : `one more in ${count(untilSpare, 'turn')}`}</small>}
    </div>
  );
}

const WORDS: Record<Word['grade'], string> = { perfect: 'Perfect', good: 'Good', early: 'Too early', late: 'Too late', missed: 'Missed', wrong: 'Wrong turn, take it back', stray: 'Wait for the beat' };

const EXTRAS = { spare: 'A sticker back', trigger: 'Clean trigger' };

function Said({ word: { grade, id, extra } }: { word: Word }) {
  return (
    <p class="hop-word" data-grade={extra ? 'perfect' : grade} key={id}>
      {extra ? EXTRAS[extra] : WORDS[grade]}
    </p>
  );
}

/** The scale ends where a turn is hardly meant for the tile any more. */
const WIDEST = 0.27;
const placeOf = (off: number) => `${50 + Math.max(-1, Math.min(1, off / WIDEST)) * 50}%`;
const zone = (seconds: number) => ({ left: placeOf(-seconds), right: `calc(100% - ${placeOf(seconds)})` });

/** When the latest turns came, compared to the beat. */
function Scale({ words, good }: { words: Word[]; good: number }) {
  return (
    <div class="hop-scale" aria-hidden="true">
      <span>early</span>
      <div>
        <i class="good" style={zone(good)} />
        <i class="perfect" style={zone(PERFECT)} />
        {words
          .filter(({ off }) => off !== null)
          .map(({ off, id, grade }) => (
            <b key={id} data-grade={grade} style={{ left: placeOf(off!) }} />
          ))}
      </div>
      <span>late</span>
    </div>
  );
}

function Below() {
  const { hop, best, song, coming } = watchHop();
  const isNew = best === null && hop.phase === 'play' && hop.hits < 3 && !hop.isPaused;
  return (
    <footer>
      <p role="status">
        {notice.value ||
          (isNew
            ? 'Turn when the frame closes. The arrows on the cube show which way.'
            : hop.phase === 'ready' && cube.value?.isDemo && 'Turn the cube with the keyboard: I K right, J F up, H G front, D E left, S L down, W O back.')}
      </p>
      <div class="hop-actions">
        {hop.phase === 'ready' && cube.value && (
          <SignButton sign="U2" isMain onClick={go}>
            Start
          </SignButton>
        )}
        {hop.phase === 'play' && !hop.isPaused && (
          <button type="button" onClick={togglePause}>
            Pause
          </button>
        )}
        <SignButton sign={hop.phase === 'ready' && cube.value ? 'B4' : null} onClick={endHop}>
          {hop.phase === 'ready' ? 'Done' : 'End'}
        </SignButton>
      </div>
      <MusicButtons song={hop.isPaused ? null : song} coming={coming} isOn={settings.value.hopMusic} onNext={nextSong} onToggle={toggleMusic} />
    </footer>
  );
}

function verdictOf(result: GameRound | null, best: number | null): string {
  if (!result) return 'No turn on the beat, so this run is not saved';
  if (best === null) return 'Your first run';
  if (result.score > best) return `New best, ${count(result.score - best, 'second')} longer than before`;
  return result.score === best ? 'As long as your best run' : `Your best is ${lasting(best * 1000)}`;
}

function Result({ result }: { result: GameRound | null }) {
  const { hop, best, isListening } = watchHop();
  const { hits, perfect, longest, solves, legs, offs } = hop;
  const tiles = legs.flatMap((leg) => leg.tiles).filter(({ grade }) => grade);
  const hard = hardTurns(hopRounds(games.value));
  return (
    <section class="game-result">
      <h1>
        <b>{lasting(hop.time() * 1000)}</b> <span class="hidden-text">minutes</span>
      </h1>
      <p class={result && best !== null && result.score > best ? 'verdict good' : 'verdict'}>{verdictOf(result, best)}</p>
      <dl>
        <div>
          <dt>Cubes solved</dt>
          <dd>{solves}</dd>
        </div>
        <div>
          <dt>Longest streak</dt>
          <dd>{longest}</dd>
        </div>
        <div>
          <dt>On the beat</dt>
          <dd>{percent(tiles.filter(isHit).length, tiles.length)}</dd>
        </div>
      </dl>
      {offs.length > 4 && <Timing offs={offs} />}
      <p>
        You got to the {(hop.leg?.tide ?? tideOf(0)).name.toLowerCase()} at {(hop.leg ?? levelOf(0)).pace.toFixed(1)} turns per second, with{' '}
        {count(hits, 'turn')} on the beat and {perfect} of them perfect.
      </p>
      {hard.length > 0 && (
        <div class="worst">
          <HardTurns list={hard} />
        </div>
      )}
      {/* While the hands are still turning, commands don't count yet. */}
      <div class="game-buttons" data-listening={isListening}>
        {cube.value && (
          <>
            <SignButton sign="U2" isMain onClick={go}>
              Play again
            </SignButton>
            {isSolvable.value && (
              <SignButton sign="F2" onClick={solveIt}>
                Solve this cube
              </SignButton>
            )}
          </>
        )}
        <SignButton sign={cube.value ? 'B4' : null} onClick={endHop}>
          Done
        </SignButton>
      </div>
    </section>
  );
}

const BINS = 27;

/** All turns of the run by their moment: early ones on the left, late ones on the right. */
function Timing({ offs }: { offs: number[] }) {
  const bins = Array<number>(BINS).fill(0);
  for (const off of offs) bins[Math.min(BINS - 1, Math.max(0, Math.round(((off / WIDEST + 1) / 2) * (BINS - 1))))]++;
  const most = Math.max(...bins);
  const gradeOf = (i: number) => {
    const far = Math.abs((i / (BINS - 1)) * 2 - 1) * WIDEST;
    return far <= PERFECT ? 'perfect' : far <= levelOf(0).good ? 'good' : 'late';
  };
  return (
    <div class="hop-timing" role="img" aria-label="When your turns came, compared to the beat">
      <div>
        {bins.map((number, i) => (
          <i key={i} data-grade={gradeOf(i)} style={{ height: `${number && 8 + (number / most) * 92}%` }} />
        ))}
      </div>
      <p>
        <span>early</span>
        <span>on the beat</span>
        <span>late</span>
      </p>
    </div>
  );
}

/** Turns that go wrong more often than others. */
export function HardTurns({ list }: { list: Trouble[] }) {
  return (
    <>
      <h2>{list.length === 1 ? 'The turn' : 'The turns'} you miss most</h2>
      <ol class="slow-turns">
        {list.map(({ turn, part }) => (
          <li key={turn}>
            <b>{turn}</b>
            <i class="meter">
              <span style={{ width: `${part * 100}%` }} />
            </i>
            <small>{percent(part, 1)}</small>
          </li>
        ))}
      </ol>
    </>
  );
}
