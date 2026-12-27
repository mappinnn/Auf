import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { applyTurn, applyTurns, formatTurn, type Facelets } from '../cube/model';
import { nameOf, type Analysis, type Detour } from '../timer/analysis';
import { countTurns, STEP_NAMES, type Breakdown } from '../timer/breakdown';
import { noticeable, totalOf, type Pause } from '../timer/pauses';
import { readRecording, type Recording } from '../timer/recording';
import { formatTime } from '../timer/stats';
import { trainingHold } from '../train/hold';
import { asSeenBy } from '../train/setup';
import { CubeView } from '../view/cubeView';
import { describeDetour, describePause, EveryTurn, explainDetour, type Way } from './analysis';
import { duration } from './breakdown';
import { Choice, Icon } from './parts';
import { count, percent, shortStop } from './text';
import { TurnList } from './turns';

/** Without pauses, nothing in the replay takes longer than this, and in a fast solve not longer than half a stop. */
const SHORT = 300;
const SHOWN = 6;
/** Slow enough to follow a way that somebody sees for the first time. */
const TURN_EVERY = 750;

/** Something that took time: a stop or a detour. */
type Loss = { time: number; start: number; index: number } & ({ pause: Pause; detour?: undefined } | { detour: Detour; pause?: undefined });

interface ReplayProps {
  recording: Recording;
  breakdown: Breakdown;
  pauses: Pause[];
  analysis: Analysis;
  startAt: number | null;
  /** The steps in numbers. */
  steps: ComponentChildren;
}

/**
 * Plays the solve again in 3D, at the speed it happened, and tells what took time. The bar shows the whole solve: full
 * where the cube turned, pale where the hands stood still.
 */
export function Replay({ recording, breakdown, pauses, analysis, startAt, steps }: ReplayProps) {
  const { turns, states, hold } = useMemo(() => {
    const list = readRecording(recording);
    const positions: Facelets[] = [recording.start];
    for (const { turn } of list) positions.push(applyTurn(positions.at(-1)!, turn));
    return { turns: list, states: positions, hold: trainingHold(breakdown.cross) };
  }, [recording]);
  const [index, setIndex] = useState(startAt ?? 0);
  const [playing, setPlaying] = useState(false);
  const [isBrisk, setBrisk] = useState(false);
  const [showsAll, setShowsAll] = useState(false);
  const [list, setList] = useState<'losses' | 'steps' | 'turns'>('losses');
  const [detour, setDetour] = useState<Detour | null>(null);
  const [way, setWay] = useState<Way | null>(null);
  /** Turns of the better way that the picture has shown. */
  const [done, setDone] = useState(0);
  const section = useRef<HTMLElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const view = useRef<CubeView | null>(null);
  const shown = useRef(index);

  useEffect(() => {
    view.current = new CubeView(place.current!);
    view.current.expectHold(hold);
    view.current.show(states[index]);
    if (startAt !== null) section.current!.scrollIntoView({ block: 'center' });
    return () => view.current!.dispose();
  }, []);

  useEffect(() => {
    if (way) return;
    if (index === shown.current + 1) view.current!.turn(turns[index - 1].turn, states[index]);
    else if (index !== shown.current) view.current!.show(states[index]);
    shown.current = index;
    if (!playing) return;
    if (index >= turns.length) return setPlaying(false);
    const wait = turns[index].time - (index ? turns[index - 1].time : 0);
    const timer = setTimeout(() => setIndex(index + 1), index ? (isBrisk ? Math.min(wait, SHORT, noticeable(turns.at(-1)!.time) / 2) : wait) : 400);
    return () => clearTimeout(timer);
  }, [index, playing, isBrisk, way]);

  useEffect(() => {
    if (!way) return;
    const position = applyTurns(states[way.index], way.turns.slice(0, done));
    if (done) view.current!.turn(way.turns[done - 1], position);
    else view.current!.show(position);
    // The picture isn't at any point of the solve now.
    shown.current = -1;
    if (done === way.turns.length) return;
    const timer = setTimeout(() => setDone(done + 1), TURN_EVERY);
    return () => clearTimeout(timer);
  }, [way, done]);

  const turnCount = useMemo(() => countTurns(turns.map(({ turn }) => turn)), [turns]);
  const total = turns.at(-1)!.time;
  const step = breakdown.steps.find(({ to }) => index < to) ?? breakdown.steps.at(-1)!;
  const time = index ? turns[index - 1].time : 0;
  const pause = pauses.find((item) => item.index === index);
  const stood = totalOf(pauses);
  const losses = [
    ...pauses.map((item): Loss => ({ time: item.time, start: item.start, index: item.index, pause: item })),
    ...analysis.detours.map((item): Loss => ({ time: item.time, start: item.start, index: item.index, detour: item })),
  ].sort((a, b) => b.time - a.time);

  const jump = (next: number, to: Detour | null = null) => {
    setPlaying(false);
    setWay(null);
    setDetour(to);
    setIndex(next);
  };
  const show = (next: Way) => {
    setPlaying(false);
    setIndex(next.index);
    setDone(0);
    setWay({ ...next });
    // On a phone, the list is below the cube.
    place.current!.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const at = (ms: number) => `${total ? (ms / total) * 100 : 0}%`;

  return (
    <section class="replay" ref={section}>
      <div class="cube" ref={place} role="img" aria-label={way ? 'A shorter way in 3D' : '3D replay of the solve'} />
      {way ? (
        <div class="way" role="status">
          <p>
            <b>{way.name}</b> in {count(way.turns.length, 'turn')}
          </p>
          <TurnList turns={way.turns} hold={hold} done={done} label={`${way.name}, a shorter way`} />
          <div class="way-actions">
            <button type="button" onClick={() => show(way)}>
              Play again
            </button>
            <button type="button" onClick={() => jump(way.index, detour)}>
              Back to your solve
            </button>
          </div>
        </div>
      ) : (
        detour && (
          <div class="way" role="status">
            <p>{explainDetour(detour, hold)}</p>
            <button type="button" onClick={() => show({ name: nameOf(detour.line), index: detour.index, turns: detour.better })}>
              <Icon name="play" /> Show {detour.line.algCase ? 'the algorithm' : 'the shortest way'}
            </button>
          </div>
        )
      )}
      <div class="replay-controls">
        <button
          type="button"
          class="round"
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={() => {
            if (!playing && index >= turns.length) setIndex(0);
            setWay(null);
            setDetour(null);
            setPlaying(!playing);
          }}
        >
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <div class="timeline">
          <div class="timeline-bar" aria-hidden="true">
            {breakdown.steps.map((item) => (
              <span key={item.id} data-step={item.id} style={{ left: at(item.start), width: at(duration(item)) }} />
            ))}
            {pauses.map((item) => (
              <i key={item.index} class={item === pause ? 'now' : ''} style={{ left: at(item.start), width: at(item.time) }} />
            ))}
          </div>
          <input
            type="range"
            min="0"
            max={total}
            step="any"
            value={time}
            aria-label="Position in the solve"
            aria-valuetext={`${formatTime(time)}, ${STEP_NAMES[step.id]}`}
            onInput={(event) => {
              const wanted = Number(event.currentTarget.value);
              const next = turns.findIndex((turn) => turn.time > wanted);
              jump(next < 0 ? turns.length : wanted === 0 ? 0 : next);
            }}
            onKeyDown={(event) => {
              const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
              if (!by) return;
              // One turn at a time.
              event.preventDefault();
              jump(Math.max(0, Math.min(turns.length, index + by)));
            }}
          />
        </div>
        <output>
          <b>{formatTime(time)}</b> {STEP_NAMES[step.id]}
          {pause
            ? ` · you stood still here for ${(pause.time / 1000).toFixed(1)} s`
            : index > 0 && ` · ${formatTurn(asSeenBy(hold, turns[index - 1].turn))}, turn ${countTurns(turns.slice(0, index).map(({ turn }) => turn))} of ${turnCount}`}
        </output>
        {pauses.length > 0 && (
          <label class="check">
            <input type="checkbox" checked={isBrisk} onChange={() => setBrisk(!isBrisk)} />
            Play without the {count(pauses.length, 'stop')}
          </label>
        )}
      </div>
      <div class="replay-side">
        <Choice
          label="Analysis"
          value={list}
          options={[
            ['losses', 'What took time'],
            ['steps', 'Steps'],
            ['turns', 'Every turn'],
          ]}
          onChange={setList}
        />
        {list === 'turns' ? (
          <EveryTurn analysis={analysis} hold={hold} index={way ? null : index} onJump={jump} onShow={show} />
        ) : list === 'steps' ? (
          <div class="solve-steps">{steps}</div>
        ) : (
          <div class="losses">
            <p>
              {pauses.length === 0 ? (
                <>
                  <b>No stop longer than {shortStop(noticeable(total))}.</b> You kept turning from start to end.
                </>
              ) : (
                <>
                  You stood still for <b>{formatTime(stood)}</b>, {percent(stood, total)} of the time.
                </>
              )}
            </p>
            <ol>
              {losses.slice(0, showsAll ? losses.length : SHOWN).map((item) => (
                <li key={`${item.index} ${item.detour ? 'detour' : 'stop'}`}>
                  <button
                    type="button"
                    class="loss"
                    aria-pressed={item.detour ? item.detour === detour : !detour && !way && item.index === index}
                    onClick={() => jump(item.index, item.detour ?? null)}
                  >
                    <b>{(item.time / 1000).toFixed(1)} s</b>
                    <span>{item.detour ? describeDetour(item.detour) : describePause(item.pause)}</span>
                    <small>at {formatTime(item.start)}</small>
                  </button>
                </li>
              ))}
            </ol>
            {losses.length > SHOWN && (
              <button type="button" class="link" onClick={() => setShowsAll(!showsAll)}>
                {showsAll ? 'Only the longest' : `All ${losses.length}`}
              </button>
            )}
          </div>
        )}
      </div>
      <ul class="legend">
        {breakdown.steps.map(({ id }) => (
          <li key={id} data-step={id}>
            <i class="swatch" /> {STEP_NAMES[id]}
          </li>
        ))}
        <li>
          <i class="swatch stop" /> Standing still
        </li>
      </ul>
    </section>
  );
}
