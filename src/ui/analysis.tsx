import { useEffect, useRef } from 'preact/hooks';
import type { Hold } from '../cube/geometry';
import { formatTurn, type Turn } from '../cube/model';
import { nameOf, type Analysis, type Detour, type Line, type Mark, type Played } from '../timer/analysis';
import { STEP_NAMES, type StepId } from '../timer/breakdown';
import type { Pause } from '../timer/pauses';
import { asSeenBy } from '../train/setup';
import { Icon } from './parts';
import { count } from './text';
import { words } from '../words';

/** A better way from some point of the solve, shown instead of the solve itself. */
export interface Way {
  /** Such as "Corner 2". */
  name: string;
  /** Quarter turns of the solve before it. */
  index: number;
  turns: Turn[];
}

const PARTS: Record<string, string> = {
  'Top cross': 'the top cross',
  'Place edges': 'placing the edges',
  'Place corners': 'placing the corners',
  'Turn corners': 'turning the corners',
};
const STEPS: Partial<Record<StepId, string>> = { cross: 'the cross', oll: 'the OLL', pll: 'the PLL' };

/** "pair 2", "the cross", "the OLL corners". */
const nameInText = (step: StepId, part: string | null): string =>
  part === null
    ? (STEPS[step] ?? STEP_NAMES[step].toLowerCase())
    : (PARTS[part] ?? (step === 'oll' || step === 'pll' ? `the ${STEP_NAMES[step]} ${part.toLowerCase()}` : part.toLowerCase()));

/** "Before pair 2", "During the cross". */
export const describePause = ({ step, part, isBefore }: Pause): string => `${isBefore ? 'Before' : 'During'} ${nameInText(step, part)}`;

/** "Detour in the cross". */
export const describeDetour = ({ line: { step, part } }: Detour): string => `Extra turns in ${nameInText(step, part)}`;

/** What went wrong, and how much shorter it could have been. */
export function explainDetour({ wrong, turns, better, line }: Detour, hold: Hold): string {
  if (line.algCase) return `${line.algCase.label} took you ${count(turns, 'turn')}. The algorithm has ${better.length}.`;
  if (!wrong) return `${nameOf(line)} took you ${count(turns, 'turn')}. From here, ${count(better.length, 'turn')} would have been enough.`;
  const turn = formatTurn(asSeenBy(hold, wrong.turn));
  const what =
    wrong.lost === 0 ? 'led away from the cross' : wrong.lost === 1 ? 'took a finished edge out again' : `took ${wrong.lost} finished edges out again`;
  const story = `You turned ${turn} here, which ${what}`;
  // As short as possible after a wrong turn: it was taken back.
  if (turns <= better.length) return `${story}, and then went back.`;
  return `${story}. From here, ${count(better.length, 'turn')} would have been enough. You took ${turns}.`;
}

const MARKS: Record<Mark, string> = { closer: 'closer to the cross', idle: 'no closer to the cross', away: 'further away from the cross' };

function PlayedTurn({ played, hold, isNow, onJump }: { played: Played; hold: Hold; isNow: boolean; onJump: (index: number) => void }) {
  const { turn, face, to, stop, mark } = played;
  const name = formatTurn(asSeenBy(hold, turn ?? { face, amount: 1 }));
  return (
    <>
      {stop > 0 && <li class="stop">{(stop / 1000).toFixed(1)}s</li>}
      <li>
        <button
          type="button"
          class={`played ${mark ?? ''} ${turn ? '' : 'undone'}`}
          aria-current={isNow ? 'step' : undefined}
          title={turn ? (mark ? MARKS[mark] : undefined) : 'There and back'}
          onClick={() => onJump(to)}
        >
          {turn ? name : `${name} ${name}'`}
          {mark === 'away' && '?'}
        </button>
      </li>
    </>
  );
}

interface EveryTurnProps {
  analysis: Analysis;
  hold: Hold;
  /** Quarter turns that the replay has shown. Null while it shows something else. */
  index: number | null;
  onJump: (index: number) => void;
  onShow: (way: Way) => void;
}

/** The whole solve in writing, one line for everything there was to do. */
export function EveryTurn({ analysis: { lines, luck }, hold, index, onJump, onShow }: EveryTurnProps) {
  const list = useRef<HTMLDivElement>(null);
  // Follows the replay, without moving anything but the list.
  useEffect(() => {
    const now = list.current!.querySelector<HTMLElement>('[aria-current]');
    if (!now) return;
    const [inside, outside] = [now.getBoundingClientRect(), list.current!.getBoundingClientRect()];
    if (inside.top < outside.top) list.current!.scrollTop -= outside.top - inside.top + 40;
    else if (inside.bottom > outside.bottom) list.current!.scrollTop += inside.bottom - outside.bottom + 40;
  }, [index]);
  const summary = ({ better, turns, isClean }: Line) => (
    <>
      {count(turns, 'turn')}
      {isClean && (
        <span class="good" title="No pause and few extra turns">
          <Icon name="check" />
        </span>
      )}
      {better && ', '}
    </>
  );
  return (
    <div class="every-turn" ref={list}>
      <ol>
        {lines.map((line) => (
          <li key={line.from} class="turn-line" data-step={line.step}>
            <p>
              <i class="swatch" />
              <b>{nameOf(line)}</b>
              <span>
                {summary(line)}
                {line.better && (
                  <button type="button" class="link" onClick={() => onShow({ name: nameOf(line), index: line.from, turns: line.better! })}>
                    possible in {line.better.length}
                  </button>
                )}
              </span>
            </p>
            <ol class="line-turns" aria-label={`Turns of ${nameOf(line)}`}>
              {line.played.map((played) => (
                <PlayedTurn key={played.from} played={played} hold={hold} isNow={index !== null && index > played.from && index <= played.to} onJump={onJump} />
              ))}
            </ol>
          </li>
        ))}
      </ol>
      {luck.map(({ what, odds }) => (
        <p key={what} class="muted">
          {what === 'PLL' || what === 'OLL' ? `The ${what} was` : `The ${what} were`} already solved. That happens in 1 of {odds} solves.
        </p>
      ))}
      <p class="muted marks">
        In the cross: <span class="played closer">closer</span> <span class="played idle">no closer</span> <span class="played away">further away?</span>
      </p>
      {words.cleanLine && <p class="muted marks">{words.cleanLine}</p>}
    </div>
  );
}
