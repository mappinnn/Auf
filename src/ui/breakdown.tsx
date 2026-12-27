import { computed } from '@preact/signals';
import { breakdownOf } from '../data/cases';
import { solves } from '../data/store';
import { STEP_NAMES, wayOf, type Breakdown, type Span, type StageId, type StepId } from '../timer/breakdown';
import { stillIn, type Pause } from '../timer/pauses';
import { formatTime, type Solve } from '../timer/stats';
import { COLOR_NAMES } from '../view/colors';
import { count } from './text';

export const duration = ({ start, end }: Pick<Span, 'start' | 'end'>) => end - start;

const COMPARE_WITH = 50;

const recentSolves = computed(() => solves.value.slice(-COMPARE_WITH - 1));

/** Fewer solves say nothing about what is usual. */
const COMPARE_FROM = 5;

/** What each step usually takes, without the given solve. Null if there is too little to compare with. */
function usualSteps(solve: Solve, breakdown: Breakdown): number[] | null {
  const way = wayOf(breakdown);
  // Solves with another method have other steps.
  const others = recentSolves.value
    .filter(({ id }) => id !== solve.id)
    .map(breakdownOf)
    .filter((other) => other !== null && wayOf(other) === way);
  if (others.length < COMPARE_FROM) return null;
  return breakdown.steps.map((_, i) => others.reduce((sum, other) => sum + duration(other!.steps[i]), 0) / others.length);
}

/** A thin bar split into the steps of a solve. */
export function StepBar({ steps }: { steps: { id: StepId | StageId; time: number }[] }) {
  return (
    <div class="step-bar" aria-hidden="true">
      {steps.map(({ id, time }) => time > 0 && <span key={id} data-step={id} style={{ flexGrow: time }} />)}
    </div>
  );
}

export function Difference({ time, usual }: { time: number; usual: number }) {
  const by = Math.abs(time - usual);
  if (by < 50) return <span class="difference">as usual</span>;
  const isFaster = time < usual;
  return (
    <span class={`difference ${isFaster ? 'good' : 'bad'}`}>
      {isFaster ? '▼' : '▲'} {(by / 1000).toFixed(1)} s<span class="faster"> {isFaster ? 'faster' : 'slower'}</span>
    </span>
  );
}

/** The steps at a glance, compared with recent solves. */
export function BreakdownSummary({ solve }: { solve: Solve }) {
  const breakdown = breakdownOf(solve);
  if (!breakdown) return null;
  const usual = usualSteps(solve, breakdown);
  return (
    <div class="breakdown">
      <StepBar steps={breakdown.steps.map((step) => ({ id: step.id, time: duration(step) }))} />
      <ol style={{ '--steps': breakdown.steps.length }}>
        {breakdown.steps.map((step, i) => (
          <li key={step.id} data-step={step.id}>
            <span class="step-name">{STEP_NAMES[step.id]}</span>
            <b>{step.skipped && step.turns === 0 ? 'Skip' : formatTime(duration(step))}</b>
            {usual ? (
              <Difference time={duration(step)} usual={usual[i]} />
            ) : (
              <span class="difference">{count(step.turns, 'turn')}</span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function SpanCells({ span, total, pauses }: { span: Span; total: number; pauses: Pause[] }) {
  const time = duration(span);
  const still = stillIn(pauses, span);
  return (
    <>
      <td>{formatTime(time)}</td>
      <td>{total ? Math.round((time / total) * 100) : 0}%</td>
      <td>{formatTime(still)}</td>
      <td>{formatTime(time - still)}</td>
      <td>{span.turns}</td>
    </>
  );
}

/** Every step and its parts in numbers. */
export function BreakdownTable({ breakdown, pauses, bestCross }: { breakdown: Breakdown; pauses: Pause[]; bestCross: number }) {
  const { steps, cross } = breakdown;
  const total = steps.at(-1)!.end;
  return (
    <div class="table-scroll">
      <table class="numbers breakdown-table">
        <thead>
          <tr>
            <th scope="col">Step</th>
            <th scope="col">Time</th>
            <th scope="col">Share</th>
            <th scope="col">Standing still</th>
            <th scope="col">Turning</th>
            <th scope="col">Turns</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((step) => [
            <tr key={step.id} data-step={step.id}>
              <th scope="row">
                <span class="swatch" />
                {STEP_NAMES[step.id]}
                {step.id === 'cross' && (
                  <small>
                    {' '}
                    on {COLOR_NAMES[cross]}
                    {step.turns > bestCross && `, possible in ${bestCross}`}
                  </small>
                )}
                {step.skipped && step.id !== 'cross' && <small> skipped</small>}
              </th>
              <SpanCells span={step} total={total} pauses={pauses} />
            </tr>,
            ...step.parts.map((part) => (
              <tr key={step.id + part.label} class="part">
                <th scope="row">{part.label}</th>
                <SpanCells span={part} total={total} pauses={pauses} />
              </tr>
            )),
          ])}
        </tbody>
      </table>
    </div>
  );
}
