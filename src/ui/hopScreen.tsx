import { effect } from '@preact/signals';
import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { GameRound } from '../data/records';
import { games, settings } from '../data/store';
import { levelOf, LIVES, PERFECT, type Hop } from '../game/hop';
import { hardTurns, hopRounds, timedRounds, type Trouble } from '../game/pace';
import { STEPS } from '../game/points';
import { tideOf } from '../game/tides';
import { faceColors } from '../view/colors';
import { IslandStage } from '../view/islands/stage';
import { cube, facelets, notice, receiveTurns } from './cube';
import { SignButton } from './drillScreen';
import { Flashes, GameTitle, MusicButtons } from './gameParts';
import { endHop, frame, go, hopReceiver, isSolvable, leaveHop, nextSong, showOn, solveIt, stopHop, toggleMusic, togglePause, watchHop, type Word } from './hop';
import { HoldCard } from './holdHint';
import { News, Specials } from './hopSpecials';
import { isHeld } from './holding';
import { leaveButton, useKeys } from './parts';
import { count, inThousands, lasting, percent } from './text';
import { SCRAMBLE_HOLD } from './timer';
import { words } from '../words';

/** The cube hops over the sea, and every tile it lands on is a turn. */
export function HopScreen() {
  const { hop, result } = watchHop();
  const { phase, isPaused } = hop;
  const place = useRef<HTMLDivElement>(null);
  const beside = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = place.current!;
    const stage = new IslandStage(host, frame);
    // Words stay next to the cube. They are only moved, so nothing on the page has to be laid out or painted again.
    stage.show.follow = (x, y) => {
      if (beside.current) beside.current.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    };
    showOn(stage.show);
    const unwatch = isHeld.subscribe((isRight) => stage.show.outline(isRight));
    // All of this shows on the sea, which rests while nobody plays.
    const stopStirring = effect(() => {
      facelets.value;
      isHeld.value;
      faceColors.value;
      stage.stir();
    });
    const stop = receiveTurns(hopReceiver);
    return () => {
      stop();
      unwatch();
      stopStirring();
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
      {phase === 'play' && <Numbers beside={beside} />}
      {phase === 'over' ? <Result result={result} /> : <Below />}
    </main>
  );
}

function Welcome() {
  return (
    <GameTitle name="Turn Tide">
      <p>Turn when the cube lands on a tile and the white frame closes. The closer to the beat, the more points. You have {LIVES} lives. Every mistake costs one.</p>
      <Specials />
      <HoldCard {...SCRAMBLE_HOLD}>Start whenever you like.</HoldCard>
    </GameTitle>
  );
}

/** After so many runs, nobody has to explain the special tiles any more. */
const ENOUGH_RUNS = 12;

function Numbers({ beside }: { beside: RefObject<HTMLDivElement | null> }) {
  const { hop, best, words, isBest } = watchHop();
  const { leg, points, solves, isPaused } = hop;
  return (
    <>
      <p class="score" data-best={isBest}>
        <Rolling value={points.total} />
        <small>
          points
          {best !== null && <span>{isBest ? 'new best' : `best ${inThousands(best)}`}</span>}
        </small>
      </p>
      <Lives hop={hop} />
      <p class="time">
        <small>
          turns
          <span>per second</span>
        </small>
        <b>{(leg ?? levelOf(0)).pace.toFixed(1)}</b>
      </p>
      {solves > 0 && <p class="hop-solves">{count(solves, 'cube')} solved</p>}
      {!isPaused && <News hop={hop} isNew={hopRounds(games.value).length + timedRounds(games.value).length < ENOUGH_RUNS} />}
      {isPaused && (
        <div class="hop-pause" role="status">
          <h2>Paused</h2>
          <SignButton sign={cube.value ? 'U2' : null} keyName="the space bar" isMain onClick={togglePause}>
            Go on
          </SignButton>
        </div>
      )}
      {/* The last turn of a solve has its own word, right before that of the cube. */}
      <div class="hop-beside" ref={beside}>
        {words.slice(words.at(-1)?.grade === 'cube' ? -2 : -1).map((word) => (
          <Said key={word.id} word={word} />
        ))}
      </div>
      <Scale words={words} good={leg?.good ?? levelOf(0).good} />
    </>
  );
}

/** Milliseconds in which new points are counted up. */
const ROLLS = 260;

/** Goes up quickly instead of jumping, without redrawing the page. */
function Rolling({ value }: { value: number }) {
  const text = useRef<HTMLElement>(null);
  const shown = useRef(value);
  useLayoutEffect(() => {
    const from = Math.min(value, shown.current);
    const start = performance.now();
    let request = 0;
    const write = () => {
      const part = Math.min(1, (performance.now() - start) / ROLLS);
      shown.current = from + (value - from) * (1 - (1 - part) ** 3);
      text.current!.textContent = inThousands(shown.current);
      if (part < 1) request = requestAnimationFrame(write);
    };
    write();
    return () => cancelAnimationFrame(request);
  }, [value]);
  return <b ref={text} />;
}

/** So close to an extra life, it's worth knowing how many turns are missing. */
const CLOSE = 10;

/** One sticker for each mistake that is left. */
function Lives({ hop: { lives, untilSpare } }: { hop: Hop }) {
  return (
    <div class="face-meter lives" data-low={lives <= 3} role="status">
      <div aria-hidden="true">
        {Array.from({ length: LIVES }, (_, i) => (
          <i key={i} class={i < lives ? 'on' : ''} />
        ))}
      </div>
      <span>{lives === 1 ? '1 life' : `${lives} lives`} left</span>
      {untilSpare !== null && untilSpare <= CLOSE && <small>one more in {count(untilSpare, 'turn')}</small>}
    </div>
  );
}

const WORDS: Record<Word['grade'], string> = {
  perfect: 'Perfect', good: 'Good', early: 'Too early', late: 'Too late', missed: 'Missed', wrong: 'Wrong turn, take it back', stray: 'Wait for the beat', cube: 'Cube solved',
};

/** What the last turn was like and what it has brought, right above the cube. */
function Said({ word: { grade, extra, points } }: { word: Word }) {
  const word = WORDS[grade];
  return (
    <p class="hop-word" data-grade={grade}>
      {extra === 'spare' ? 'Extra life' : extra === 'trigger' ? `${word}, clean trigger` : extra === 'blind' ? `${word}, blind` : word}
      {points > 0 && <b>+{inThousands(points)}</b>}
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
            : hop.phase === 'ready' && cube.value?.isDemo && words.hopDemo)}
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
        <SignButton sign={(hop.phase === 'ready' || hop.isPaused) && cube.value ? 'B4' : null} onClick={stopHop}>
          {hop.phase === 'ready' ? 'Done' : 'End'}
        </SignButton>
      </div>
      <MusicButtons song={hop.isPaused ? null : song} coming={coming} isOn={settings.value.hopMusic} onNext={nextSong} onToggle={toggleMusic} />
    </footer>
  );
}

function verdictOf(result: GameRound | null, best: number | null): string {
  if (!result) return "No turn on the beat. This run isn't saved";
  if (best === null) return timedRounds(games.value).length ? 'Your first run with points' : 'Your first run';
  if (result.score > best) return `New best, ${inThousands(result.score - best)} more than before`;
  return result.score === best ? 'The same as your best run' : `Your best is ${inThousands(best)} points`;
}

function Result({ result }: { result: GameRound | null }) {
  const { hop, best, isListening, cut } = watchHop();
  const { hits, perfect, mistakes, solves, offs, points } = hop;
  const hard = hardTurns(hopRounds(games.value));
  return (
    <section class="game-result">
      <h1>
        <b>{inThousands(points.total)}</b> <span class="hidden-text">points</span>
      </h1>
      <p class={result && best !== null && result.score > best ? 'verdict good' : 'verdict'}>{verdictOf(result, best)}</p>
      {cut && <p role="status">{cut}</p>}
      <dl>
        <div>
          <dt>Highest combo</dt>
          <dd>×{points.highest}</dd>
        </div>
        <div>
          <dt>Perfect turns</dt>
          <dd>{percent(perfect, hits + mistakes)}</dd>
        </div>
        <div>
          <dt>Minutes</dt>
          <dd>{lasting(hop.time() * 1000)}</dd>
        </div>
      </dl>
      {points.highest > 1 && <Course hop={hop} />}
      {offs.length > 4 && <Timing offs={offs} />}
      <p>
        You reached the {(hop.reached?.tide ?? tideOf(0)).name.toLowerCase()} at {(hop.reached ?? levelOf(0)).pace.toFixed(1)} turns per second
        {solves > 0 && ` and solved ${count(solves, 'cube')}`}.
        {points.fromCombo > 0 && ` ${inThousands(points.fromCombo)} points came from your combo.`}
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

/** Its size in pixels. The highest step has room for its name above it. */
const [WIDE, HIGH, ROOM] = [372, 62, 14];
const TOP = STEPS.length + 1;
const heightOf = (combo: number) => HIGH - 2 - ((combo - 1) / (TOP - 1)) * (HIGH - ROOM);

/** How the combo went up and broke during the run. */
function Course({ hop }: { hop: Hop }) {
  const all = Math.max(1, hop.time());
  const line = hop.points.course.map(({ time, combo }) => `H${((Math.max(0, time) / all) * WIDE).toFixed(1)}V${heightOf(combo)}`).join('');
  const path = `M0 ${heightOf(1)}${line}H${WIDE}`;
  return (
    <figure class="hop-course">
      <figcaption>Your combo</figcaption>
      <svg viewBox={`0 0 ${WIDE} ${HIGH}`} role="img" aria-label={`Your combo during the run, up to ×${hop.points.highest}`}>
        {Array.from({ length: TOP }, (_, i) => (
          <line key={i} x2={WIDE} y1={heightOf(i + 1)} y2={heightOf(i + 1)} />
        ))}
        <text x={WIDE} y={heightOf(TOP) - 4}>
          ×{TOP}
        </text>
        <path class="fill" d={`${path}V${HIGH - 2}H0Z`} />
        <path class="line" d={path} />
      </svg>
    </figure>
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
