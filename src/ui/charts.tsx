import type { ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { curvePath, rangeOf, type Point } from '../timer/curve';
import { Icon } from './parts';

export interface TableData {
  head: string[];
  rows: (string | number)[][];
}

interface ChartCardProps {
  title: string;
  /** Other charts for the same place. With them, the title is only for screen readers. */
  tabs?: ComponentChildren;
  /** What the user can choose for it, next to the title. */
  end?: ComponentChildren;
  note?: ComponentChildren;
  table: () => TableData;
  legend?: ComponentChildren;
  children: ComponentChildren;
}

/** A chart with its title. The same numbers are available as a table, which is only made on demand. */
export function ChartCard({ title, tabs, end, note, table, legend, children }: ChartCardProps) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section class="panel chart-card">
      {tabs}
      <header>
        <h2 class={tabs ? 'hidden-text' : undefined}>{title}</h2>
        {tabs && (note ? <p class="muted">{note}</p> : <span />)}
        {end}
        <button type="button" class="quiet" aria-pressed={asTable} onClick={() => setAsTable(!asTable)} aria-label={asTable ? `Show ${title} as a chart` : `Show ${title} as a table`}>
          <Icon name={asTable ? 'chart' : 'table'} />
        </button>
      </header>
      {note && !tabs && <p class="muted">{note}</p>}
      {asTable ? (
        <DataTable {...table()} />
      ) : (
        <>
          {legend && <div class="legend">{legend}</div>}
          {children}
        </>
      )}
    </section>
  );
}

/** Which of several charts to show. Every button has the latest number of its chart. */
export function ChartTabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string; now: string }[]; onChange: (value: T) => void }) {
  return (
    <div class="chart-tabs" role="group" aria-label={label} style={{ '--count': options.length }}>
      {options.map(({ id, name, now }) => (
        <button type="button" key={id} aria-pressed={id === value} onClick={() => onChange(id)}>
          <span>{name}</span>
          <b>{now}</b>
        </button>
      ))}
    </div>
  );
}

const MAX_ROWS = 500;

function DataTable({ head, rows }: TableData) {
  return (
    <div class="data-table">
      <div class="table-scroll tall">
        <table class="numbers">
          <thead>
            <tr>
              {head.map((text) => (
                <th scope="col" key={text}>
                  {text}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, MAX_ROWS).map((row, i) => (
              <tr key={i}>
                {row.map((cell, n) => (n === 0 ? <th scope="row" key={n}>{cell}</th> : <td key={n}>{cell}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > MAX_ROWS && <p class="muted">The newest {MAX_ROWS} of {rows.length}. Choose a shorter time to see others.</p>}
    </div>
  );
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Measured before the first picture, so that nothing appears empty and then jumps.
  useLayoutEffect(() => {
    setWidth(ref.current!.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** Round numbers that cover a range in about `count` steps. */
export function niceTicks(min: number, max: number, count: number, whole = false): number[] {
  const span = max - min || Math.abs(max) || 1;
  const rough = whole ? Math.max(1, span / count) : span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const steps = [1, 2, 2.5, 5, 10].map((factor) => factor * power);
  const step = steps.find((size) => size >= rough && (!whole || Number.isInteger(size)))!;
  const first = Math.floor(min / step + 1e-9) * step;
  const ticks: number[] = [];
  for (let value = first; ; value += step) {
    ticks.push(Number(value.toPrecision(12)));
    if (value >= max - 1e-9) return ticks;
  }
}

export interface TooltipRow {
  name: string;
  value: string;
  /** How the series looks in the chart. */
  mark?: 'oll' | 'pll';
}

function Tooltip({ x, width, title, rows }: { x: number; width: number; title: string; rows: TooltipRow[] }) {
  // Flips to the other side before it leaves the chart.
  const side = x > width / 2 ? { right: `${width - x + 12}px` } : { left: `${x + 12}px` };
  const style = { ...side, maxWidth: `${Math.max(x, width - x) - 12}px` };
  return (
    <div class="tooltip" style={style}>
      <span>{title}</span>
      {rows.map(({ name, value, mark }) => (
        <span key={name} class="tooltip-row">
          {mark && <i class={`key ${mark}`} />}
          <b>{value}</b> {name}
        </span>
      ))}
    </div>
  );
}

const PAD = { top: 10, right: 12, bottom: 24, left: 44 };
const at = (value: number) => value.toFixed(1);

/** What the row above a graph says about one position. */
export interface Reading {
  /** The number in large. */
  value: string;
  name: string;
  /** The sign of the number in the graph. */
  mark?: Mark;
  /** What else there is to know, such as the single result behind an average. */
  detail?: string;
  detailMark?: Mark;
}

type Mark = 'line' | 'dot' | 'open';

/** The numbers of the position that is pointed at. It takes the place of a scale, a legend and a tooltip. */
function Readout({ value, name, mark, detail, detailMark, isNarrow }: Reading & { isNarrow: boolean }) {
  return (
    <p class={`readout ${isNarrow ? 'narrow' : ''}`}>
      <span>
        <b>{value}</b>
        {mark && <i class={`key ${mark}`} />}
        {name}
      </span>
      {(detail || isNarrow) && (
        <span>
          {detailMark && <i class={`key ${detailMark}`} />}
          {detail || '\u00a0'}
        </span>
      )}
    </p>
  );
}

/** A position that follows the pointer or the arrow keys, or null. */
function usePointing(count: number, first: number, onPick?: (index: number) => void) {
  const [pointed, setPointed] = useState<number | null>(null);
  const active = pointed !== null && pointed < count ? pointed : null;
  const inside = (index: number) => Math.max(0, Math.min(count - 1, index));
  return {
    active,
    point: (index: number) => setPointed(inside(index)),
    handlers: {
      tabIndex: 0,
      role: 'img' as const,
      onPointerLeave: () => setPointed(null),
      onFocus: () => setPointed((now) => now ?? first),
      onBlur: () => setPointed(null),
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === 'Enter' && onPick) {
          event.preventDefault(); // it would press the first button of what opens
          onPick(active ?? first);
        }
        const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 }[event.key];
        if (!step) return;
        event.preventDefault();
        setPointed(inside((active ?? first) + step));
      },
    },
  };
}

/** Below this width, the row above a graph takes two lines, so that it never changes its height. */
const NARROW = 490;
/** Up to so many results, every single one is in front of the curve. More of them would hide it. */
const FEW = 150;
const FLOOR = 26; // for the dates
/** So many pixels to each side still mean the same place. */
const FINGER = 24;

export interface LineChartProps {
  label: string;
  /** The curve, usually a rolling mean. Null before its first value. */
  line: (number | null)[];
  /** The single results behind it, as points. */
  dots: (number | null)[];
  /** Results that don't count for the curve, as hollow points. */
  hollow?: (number | null)[];
  read: (index: number, isPointed: boolean) => Reading;
  /** Written at the end of the curve. */
  end: (value: number) => string;
  /** Text below the graph for a position. */
  axisLabel: (index: number) => string;
  height?: number;
  /** Opens what is behind the result that is pointed at. */
  onPick?: (index: number) => void;
  /** The best result, with its text. */
  best?: { index: number; text: string };
  /** A line across the graph to aim for. */
  goal?: { value: number; text: string };
}

/** A soft curve over time with every single result as a point, and a row above that tells the numbers. */
export function LineChart({ label, line, dots, hollow = [], read, end, axisLabel, height = 220, onPick, best, goal }: LineChartProps) {
  const { ref, width } = useWidth();
  const id = useId();
  const count = line.length;
  const { active, point, handlers } = usePointing(count, count - 1, onPick);
  const isFinger = useRef(false);
  /** The result that a finger has tapped on. */
  const tapped = useRef<number | null>(null);
  const values = [...line, ...dots, ...hollow, goal?.value ?? null].filter((value) => value !== null);
  if (values.length === 0) return null;
  if ([...dots, ...hollow].filter((value) => value !== null).length < 2) {
    return (
      <div ref={ref} class="graph">
        <Readout {...read(count - 1, false)} isNarrow={width < NARROW} />
        <p class="muted">One result so far. The curve starts with the next one.</p>
      </div>
    );
  }

  const first = line.findIndex((value) => value !== null);
  const last = count - 1;
  const text = first < 0 ? '' : end(line[last]!);
  const [left, right, top, floor] = [8, Math.round(text.length * 7.8) + 22, 10, height - FLOOR];
  const [low, high] = rangeOf(values);
  const x = (index: number) => left + (count > 1 ? index / last : 0.5) * Math.max(0, width - left - right);
  const y = (value: number) => top + ((high - value) / (high - low)) * (floor - top - (goal || best ? 28 : 16));

  const curve = line.flatMap((value, i): Point[] => (value === null ? [] : [[x(i), y(value)]]));
  const path = curvePath(curve);
  // Before anything counts for the curve, a fine line connects what is there.
  const lead = hollow.slice(0, first < 0 ? count : first).flatMap((value, i): Point[] => (value === null ? [] : [[x(i), y(value)]]));
  const leadPath = lead.length ? curvePath(first < 0 ? lead : [...lead, curve[0]]) : '';
  // Zero-length strokes with round ends draw thousands of points as one shape.
  const points = dots.map((value, i) => (value === null ? '' : `M${at(x(i))} ${at(y(value))}h0`)).join('');
  const isFew = count <= FEW;
  const size = count <= 12 ? 8 : isFew ? 6 : count <= 1000 ? 4.5 : 3.5;
  const fade = curve.length > 1 ? Math.min(0.5, 24 / (curve.at(-1)![0] - curve[0][0])) : 0;
  const [from, to] = [axisLabel(0), axisLabel(last)];
  const single = (index: number) => dots[index] ?? hollow[index] ?? null;
  const indexAt = ({ clientX, currentTarget }: { clientX: number; currentTarget: HTMLElement }) => {
    const from = currentTarget.getBoundingClientRect().left + left;
    return Math.max(0, Math.min(last, Math.round(((clientX - from) / Math.max(1, width - left - right)) * last)));
  };

  const bestAt = best && dots[best.index] != null ? { x: x(best.index), y: y(dots[best.index]!) } : null;
  const goalText = goal ? y(goal.value) + 18 : 0;
  // Its text goes below the best result, unless the text of the goal is there.
  const isAbove = bestAt !== null && goal !== undefined && bestAt.x < 150 && Math.abs(bestAt.y + 22 - goalText) < 16;

  return (
    <div ref={ref} class="graph">
      <Readout {...read(active ?? last, active !== null)} isNarrow={width < NARROW} />
      <div
        class="chart"
        style={{ height: `${height}px` }}
        aria-label={label}
        {...handlers}
        onPointerMove={(event) => point(indexAt(event))}
        data-picks={!!onPick}
        onPointerDown={({ pointerType }) => {
          isFinger.current = pointerType !== 'mouse';
          if (!isFinger.current) tapped.current = null;
        }}
        onBlur={() => {
          tapped.current = null;
          handlers.onBlur();
        }}
        onClick={(event) => {
          const at = indexAt(event);
          if (!isFinger.current) return onPick?.(at);
          // A finger covers many results. The first tap shows one, and the next tap there opens it.
          const before = tapped.current;
          if (onPick && before !== null && Math.abs(x(before) - x(at)) < FINGER) return onPick(before);
          tapped.current = at;
          point(at);
        }}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            {curve.length > 1 && (
              <>
                <linearGradient id={`${id}-down`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" class="area-top" />
                  <stop offset="1" class="area-bottom" />
                </linearGradient>
                <linearGradient id={`${id}-across`}>
                  <stop offset="0" stop-color="#000" />
                  <stop offset={fade} stop-color="#fff" />
                  <stop offset={1 - fade} stop-color="#fff" />
                  <stop offset="1" stop-color="#000" />
                </linearGradient>
                <mask id={`${id}-ends`} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
                  <rect x={curve[0][0]} y="0" width={curve.at(-1)![0] - curve[0][0]} height={height} fill={`url(#${id}-across)`} />
                </mask>
                <path d={`${path}V${floor}H${at(curve[0][0])}z`} fill={`url(#${id}-down)`} mask={`url(#${id}-ends)`} />
              </>
            )}
            {goal && <line class="goal-mark" x1="0" x2={width} y1={y(goal.value)} y2={y(goal.value)} />}
            {active !== null && <line class="crosshair" x1={x(active)} x2={x(active)} y1={top} y2={floor} />}
            {leadPath && <path class="line lead" d={leadPath} />}
            {!isFew && points && <path class="dots" d={points} stroke-width={size} />}
            {!isFew && <path class="line halo" d={path} />}
            <path class="line" d={path} />
            {isFew && points && (
              <>
                <path class="dots gap" d={points} stroke-width={size + 3} />
                <path class="dots" d={points} stroke-width={size} />
              </>
            )}
            {hollow.map((value, i) => value !== null && <circle key={i} class="hollow" cx={x(i)} cy={y(value)} r={isFew ? 4 : 2.5} />)}
            {goal && (
              <text class="strong" x={left} y={goalText}>
                {goal.text}
              </text>
            )}
            {active === null && first >= 0 && (
              <>
                <circle class="point" cx={x(last)} cy={y(line[last]!)} r="5" />
                <text class="strong" x={x(last) + 12} y={y(line[last]!) + 4.5}>
                  {text}
                </text>
              </>
            )}
            {active === null && bestAt && (
              <>
                <rect class="point" x={bestAt.x - 5.5} y={bestAt.y - 5.5} width="11" height="11" rx="3" />
                <text class="strong" x={bestAt.x + (bestAt.x < 60 ? -6 : 0)} y={bestAt.y + (isAbove ? -13 : 22)} text-anchor={bestAt.x < 60 ? 'start' : bestAt.x > width - 80 ? 'end' : 'middle'}>
                  {best!.text}
                </text>
              </>
            )}
            {active !== null && line[active] !== null && <circle class="point" cx={x(active)} cy={y(line[active])} r="5" />}
            {active !== null && single(active) !== null && <circle class={`single ${dots[active] == null ? 'open' : ''}`} cx={x(active)} cy={y(single(active)!)} r="5" />}
            <text x={left} y={height - 6}>
              {from}
            </text>
            {to !== from && (
              <text x={x(last)} y={height - 6} text-anchor="end">
                {to}
              </text>
            )}
          </svg>
        )}
      </div>
    </div>
  );
}

export interface Bar {
  /** Below the column, where there is room. */
  label: string;
  value: number;
  reading: Reading;
}

/** Round columns for counts or percentages. `start` is the one the row above tells about while nobody points. */
export function BarChart({ label, bars, format, max, height = 180, showValues = false, start = bars.length - 1 }: { label: string; bars: Bar[]; format: (value: number) => string; max?: number; height?: number; showValues?: boolean; start?: number }) {
  const { ref, width } = useWidth();
  const id = useId();
  const { active, point, handlers } = usePointing(bars.length, start);
  const top = 22;
  const floor = height - FLOOR;
  const highest = Math.max(...bars.map((bar) => bar.value));
  const peak = bars.findLastIndex((bar) => bar.value === highest);
  // Every label needs about seven pixels per letter, also at the edges.
  const longest = Math.max(...bars.map((bar) => bar.label.length)) * 7;
  const inset = Math.max(0, Math.min(longest, longest - width / bars.length) / 2);
  const band = Math.max(1, width - 2 * inset) / bars.length;
  const size = Math.max(2, Math.min(20, band * 0.7));
  const every = Math.max(1, Math.ceil((longest + 10) / band));

  return (
    <div ref={ref} class="graph">
      <Readout {...bars[active ?? start].reading} isNarrow={width < NARROW} />
      <div
        class="chart"
        style={{ height: `${height}px` }}
        aria-label={label}
        {...handlers}
        onPointerMove={(event) => point(Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left - inset) / band))}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1={top} x2="0" y2={floor}>
              <stop offset="0" class="bar-top" />
              <stop offset="1" class="bar-bottom" />
            </linearGradient>
            {bars.map((bar, i) => {
              const middle = inset + band * (i + 0.5);
              const tall = bar.value > 0 ? Math.max(size / 2, (bar.value / Math.max(max ?? 0, highest)) * (floor - top)) : 3;
              return (
                <g key={i} class={`bar ${active !== null && active !== i ? 'aside' : ''}`}>
                  <rect class={bar.value > 0 ? '' : 'none'} x={middle - size / 2} y={floor - tall} width={size} height={tall} rx={Math.min(size, tall) / 2} fill={bar.value > 0 ? `url(#${id})` : undefined} />
                  {bar.value > 0 && ((showValues && band > 18) || i === peak) && (
                    <text class="strong" x={Math.max(14, Math.min(width - 14, middle))} y={floor - tall - 6} text-anchor="middle">
                      {format(bar.value)}
                    </text>
                  )}
                  {i % every === 0 && (
                    <text x={middle} y={height - 6} text-anchor="middle">
                      {bar.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
}

export interface Stack {
  /** From the bottom up, in the order of the chart's `parts`. */
  values: number[];
  mark?: 'best' | 'missed';
  tooltip: { title: string; rows: TooltipRow[] };
}

const STAR = 'M0 -5L1.5 -1.7 5 -1.5 2.3 .8 3.2 4.4 0 2.4 -3.2 4.4 -2.3 .8 -5 -1.5 -1.5 -1.7z';

/** Columns made of several parts, one for every try. */
export function StackChart({ label, stacks, parts, format, axisLabel, height = 220 }: { label: string; stacks: Stack[]; parts: string[]; format: (value: number, step: number) => string; axisLabel: (index: number) => string; height?: number }) {
  const { ref, width } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const totals = stacks.map(({ values }) => values.reduce((a, b) => a + b, 0));
  const ticks = niceTicks(0, totals.reduce((a, b) => Math.max(a, b), 1), 4);
  const high = ticks.at(-1)!;
  const padTop = 20; // room for the marks
  const plotWidth = Math.max(0, width - PAD.left - PAD.right);
  const plotHeight = height - padTop - PAD.bottom;
  const band = Math.min(48, plotWidth / stacks.length);
  const size = Math.max(1, Math.min(24, band - 2));
  const y = (value: number) => padTop + (1 - value / high) * plotHeight;
  const labelled = stacks.length > 1 ? [0, stacks.length - 1] : [0];

  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setActive(Math.max(0, Math.min(stacks.length - 1, (active ?? stacks.length) + step)));
  };
  return (
    <div
      ref={ref}
      class="chart"
      style={{ height: `${height}px` }}
      tabIndex={0}
      role="img"
      aria-label={label}
      onPointerMove={(event) => {
        const left = ref.current!.getBoundingClientRect().left;
        const at = Math.floor((event.clientX - left - PAD.left) / band);
        setActive(at >= 0 && at < stacks.length ? at : null);
      }}
      onPointerLeave={() => setActive(null)}
      onFocus={() => setActive((now) => now ?? stacks.length - 1)}
      onBlur={() => setActive(null)}
      onKeyDown={onKey}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          {ticks.map((tick) => (
            <g key={tick}>
              <line class={tick === 0 ? 'axis' : 'grid'} x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
              <text x={PAD.left - 8} y={y(tick)} text-anchor="end" dominant-baseline="middle">
                {format(tick, ticks[1] - ticks[0])}
              </text>
            </g>
          ))}
          {stacks.map(({ values, mark }, i) => {
            const middle = PAD.left + band * (i + 0.5);
            const top = values.findLastIndex((value) => value > 0);
            let sum = 0;
            return (
              <g key={i} class={`stack ${mark ?? ''} ${active === i ? 'active' : ''}`}>
                {values.map((value, n) => {
                  if (value <= 0) return null;
                  const bottom = y(sum) - (sum ? 2 : 0);
                  const end = Math.min(bottom - 1, y((sum += value)));
                  const r = n === top ? Math.min(4, size / 2, bottom - end) : 0;
                  const left = middle - size / 2;
                  return <path key={n} data-part={parts[n]} d={`M${left} ${bottom}V${end + r}q0 ${-r} ${r} ${-r}h${size - 2 * r}q${r} 0 ${r} ${r}V${bottom}z`} />;
                })}
                {mark === 'best' && <path class="star" transform={`translate(${middle} ${y(sum) - 9})`} d={STAR} />}
                {mark === 'missed' && band > 7 && <path class="cross" transform={`translate(${middle} ${y(sum) - 9})`} d="M-3 -3L3 3M3 -3L-3 3" />}
              </g>
            );
          })}
          {labelled.map((index, i) => (
            <text key={index} x={PAD.left + (i ? band * stacks.length : 0)} y={height - 6} text-anchor={i ? 'end' : 'start'}>
              {i > 0 && axisLabel(index) === axisLabel(0) ? '' : axisLabel(index)}
            </text>
          ))}
        </svg>
      )}
      {active !== null && stacks[active] && <Tooltip x={PAD.left + band * (active + 0.5)} width={width} {...stacks[active].tooltip} />}
    </div>
  );
}

/** The course of a few values as a small line, for a table or a card that has the numbers as text. */
export function Sparkline({ values, best, width = 96, height = 28 }: { values: number[]; best?: number; width?: number; height?: number }) {
  if (values.length < 2) return <svg class="sparkline" width={width} height={height} aria-hidden="true" />;
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const x = (i: number) => 4 + (i / (values.length - 1)) * (width - 8);
  const y = (value: number) => 4 + (1 - (value - low) / span) * (height - 8);
  return (
    <svg class="sparkline" viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
      <path d={curvePath(values.map((value, i): Point => [x(i), y(value)]))} />
      {best !== undefined && <rect x={x(best) - 3.5} y={y(values[best]) - 3.5} width="7" height="7" rx="2" />}
    </svg>
  );
}
