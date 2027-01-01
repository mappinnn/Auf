import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { lookOf, LOOKS, stageOf } from '../view/looks';
import { Tunnel } from '../view/tunnel';
import { cube, liveView, receiveTurns, type TurnReceiver } from './cube';
import { NoCube } from './drillScreen';
import { useKeys } from './parts';
import { playIn } from './scenery';

/** What all games have in common: the tunnel, the clock and the face that fills up. */

/** What a game shows before it starts. Without a cube, there is nothing to explain yet. */
export function GameTitle({ name, children }: { name: string; children: ComponentChildren }) {
  return (
    <div class="game-title">
      {cube.value ? (
        <>
          <h1>{name}</h1>
          {children}
        </>
      ) : (
        <NoCube />
      )}
    </div>
  );
}

/**
 * The cube flies through its tunnel as long as the game is on the screen.
 *
 * @param size of the cube
 */
export function useTunnel(receiver: TurnReceiver, leave: () => void, goOn: () => void, size?: number): void {
  useEffect(() => {
    const { view } = liveView();
    const tunnel = new Tunnel(size);
    view.setBackdrop(tunnel);
    playIn(tunnel);
    const stop = receiveTurns(receiver);
    return () => {
      stop();
      playIn(null);
      view.setBackdrop(null);
      leave();
    };
  }, []);
  useKeys((key, event) => {
    if (key !== ' ') return;
    event.preventDefault(); // the page would scroll
    goOn();
  });
}

/** In the last seconds, tenths count. */
const LAST = 10_000;

/**
 * Changes with every frame, without redrawing the page.
 *
 * @param length milliseconds of a full line
 * @param bonuses how often some time was added, and how many milliseconds each time
 */
export function Clock({ left, length, bonuses, bonus }: { left(now: number): number; length: number; bonuses: number; bonus: number }) {
  const [text, bar] = [useRef<HTMLElement>(null), useRef<HTMLElement>(null)];
  useLayoutEffect(() => {
    let frame = 0;
    const write = () => {
      const time = left(performance.now());
      const isLast = time < LAST;
      text.current!.textContent = isLast ? (time / 1000).toFixed(1) : String(Math.ceil(time / 1000));
      text.current!.dataset.last = bar.current!.dataset.last = String(isLast);
      bar.current!.style.transform = `scaleX(${Math.min(1, time / length)})`;
      frame = requestAnimationFrame(write);
    };
    write();
    return () => cancelAnimationFrame(frame);
  });
  return (
    <>
      <p class="time" role="timer">
        <small>
          seconds
          <span>left</span>
        </small>
        <b ref={text} />
        {bonuses > 0 && (
          <span class="bonus" key={bonuses}>
            +{bonus / 1000}s
          </span>
        )}
      </p>
      <div class="time-line">
        <i ref={bar} />
      </div>
    </>
  );
}

const STICKERS = 9;

/** One sticker for each thing done in a row. */
export function FaceMeter({ streak, invitation }: { streak: number; invitation: string }) {
  const filled = streak && streak % STICKERS === 0 ? STICKERS : streak % STICKERS;
  return (
    <div class="face-meter">
      <div aria-hidden="true">
        {Array.from({ length: STICKERS }, (_, i) => (
          <i key={i} class={i < filled ? 'on' : ''} />
        ))}
      </div>
      <span>{streak ? `${streak} in a row` : invitation}</span>
    </div>
  );
}

export function Score({ score, best, one, many }: { score: number; best: number | null; one: string; many: string }) {
  return (
    <p class="score">
      <b>{score}</b>
      <small>
        {score === 1 ? one : many}
        {best !== null && <span>best {best}</span>}
      </small>
    </p>
  );
}

/** Says what the tunnel turns into, for a moment. */
export function LookName({ points }: { points: number }) {
  const stage = stageOf(points);
  return stage > 0 ? (
    <p class="look-name" key={stage}>
      {lookOf(stage).name}
    </p>
  ) : null;
}

/** Another key is another element, so the light goes on anew. */
export function Flashes({ full, miss }: { full: number; miss: number }) {
  return (
    <>
      {full > 0 && <div class="flash full" key={`full-${full}`} />}
      {miss > 0 && <div class="flash miss" key={`miss-${miss}`} />}
    </>
  );
}

/**
 * How far through the tunnel somebody got, and when it would have changed again.
 *
 * @param worth points of one turn or case
 */
export function Reach({ score, worth, many }: { score: number; worth: number; many: string }) {
  const stage = stageOf(score * worth);
  const next = LOOKS[stage + 1];
  return (
    <p>
      You reached {lookOf(stage).name}.{next && ` Next: ${next.name}, at ${Math.ceil(next.from / worth)} ${many}.`}
    </p>
  );
}

export function describeScore(score: number, best: number | null): string {
  if (best === null) return 'Your first round';
  if (score > best) return `New best, ${score - best} more than before`;
  return score === best ? 'As many as in your best round' : `Your best is ${best}`;
}

/**
 * Which song plays, with a way to another one.
 *
 * @param coming the song that was asked for, until it plays
 */
export function MusicButtons({ song, coming, isOn, onNext, onToggle }: { song: string | null | undefined; coming?: string | null; isOn: boolean; onNext(): void; onToggle(): void }) {
  return (
    <div class="hop-actions game-music">
      {song && (
        <button type="button" onClick={onNext} title="Play another song">
          <span>{coming ?? song}</span> <small>{coming ? 'Coming up' : 'Next song'}</small>
        </button>
      )}
      <button type="button" onClick={onToggle}>
        Music {isOn ? 'on' : 'off'}
      </button>
    </div>
  );
}
