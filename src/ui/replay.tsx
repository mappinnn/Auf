import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { applyTurn, formatTurn, type Facelets } from '../cube/model';
import { countTurns, STEP_NAMES, type Breakdown, type StepId } from '../timer/breakdown';
import { totalOf, type Pause } from '../timer/pauses';
import { readRecording, type Recording } from '../timer/recording';
import { formatTime } from '../timer/stats';
import { asSeenBy } from '../train/setup';
import { CubeView } from '../view/cubeView';
import { duration } from './breakdown';
import { trainingHold } from '../train/hold';
import { Icon } from './parts';
import { count, percent } from './text';

const PARTS: Record<string, string> = {
  'Top cross': 'the top cross',
  'Place edges': 'placing the edges',
  'Place corners': 'placing the corners',
  'Turn corners': 'turning the corners',
};
const STEPS: Partial<Record<StepId, string>> = { cross: 'the cross', oll: 'the OLL', pll: 'the PLL' };

/** "Before pair 2", "During the cross". */
export function describePause({ step, part, isBefore }: Pause): string {
  const what =
    part === null
      ? (STEPS[step] ?? STEP_NAMES[step].toLowerCase())
      : (PARTS[part] ?? (step === 'oll' || step === 'pll' ? `the ${STEP_NAMES[step]} ${part.toLowerCase()}` : part.toLowerCase()));
  return `${isBefore ? 'Before' : 'During'} ${what}`;
}

/** Without pauses, nothing in the replay takes longer than this. */
const SHORT = 300;
const SHOWN = 6;

/**
 * Plays the solve again in 3D, at the speed it happened. The bar shows the whole solve: full where the cube turned,
 * pale where the hands stood still.
 */
export function Replay({ recording, breakdown, pauses, startAt }: { recording: Recording; breakdown: Breakdown; pauses: Pause[]; startAt: number | null }) {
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
    if (index === shown.current + 1) view.current!.turn(turns[index - 1].turn, states[index]);
    else if (index !== shown.current) view.current!.show(states[index]);
    shown.current = index;
    if (!playing) return;
    if (index >= turns.length) return setPlaying(false);
    const wait = turns[index].time - (index ? turns[index - 1].time : 0);
    const timer = setTimeout(() => setIndex(index + 1), index ? (isBrisk ? Math.min(wait, SHORT) : wait) : 400);
    return () => clearTimeout(timer);
  }, [index, playing, isBrisk]);

  const turnCount = useMemo(() => countTurns(turns.map(({ turn }) => turn)), [turns]);
  const total = turns.at(-1)!.time;
  const step = breakdown.steps.find(({ to }) => index < to) ?? breakdown.steps.at(-1)!;
  const time = index ? turns[index - 1].time : 0;
  const pause = pauses.find((item) => item.index === index);
  const stood = totalOf(pauses);
  const longest = [...pauses].sort((a, b) => b.time - a.time).slice(0, showsAll ? pauses.length : SHOWN);
  const jump = (next: number) => {
    setPlaying(false);
    setIndex(next);
  };
  const at = (ms: number) => `${total ? (ms / total) * 100 : 0}%`;

  return (
    <section class="replay" ref={section}>
      <h3>Replay</h3>
      <div class="replay-stage">
        <div class="cube" ref={place} role="img" aria-label="3D replay of the solve" />
        <div class="pauses">
          {pauses.length === 0 ? (
            <p>
              <b>No stop longer than a second.</b> You kept turning from start to end.
            </p>
          ) : (
            <>
              <p>
                You stood still for <b>{formatTime(stood)}</b>, {percent(stood, total)} of the time.
              </p>
              <ol>
                {longest.map((item) => (
                  <li key={item.index}>
                    <button type="button" class="pause" aria-pressed={item.index === index} onClick={() => jump(item.index)}>
                      <b>{(item.time / 1000).toFixed(1)} s</b>
                      <span>{describePause(item)}</span>
                      <small>at {formatTime(item.start)}</small>
                    </button>
                  </li>
                ))}
              </ol>
              {pauses.length > SHOWN && (
                <button type="button" class="link" onClick={() => setShowsAll(!showsAll)}>
                  {showsAll ? 'Only the longest' : `All ${pauses.length} stops`}
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <div class="replay-controls">
        <button
          type="button"
          class="round"
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={() => {
            if (!playing && index >= turns.length) setIndex(0);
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
