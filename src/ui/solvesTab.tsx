import { computed, signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import type { AlgCase } from '../algs/library';
import { breakdownOf } from '../data/cases';
import { changeSettings, settings, solves } from '../data/store';
import { methodName, STAGE_NAMES, STAGE_OF, STAGES, STEP_NAMES, wayOf, type Breakdown, type StageId, type StepId } from '../timer/breakdown';
import type { SolveFacts } from '../timer/coach';
import { shortTime } from '../timer/curve';
import { solvesToGo } from '../timer/goal';
import { noticeable, stillIn, totalOf } from '../timer/pauses';
import { averageName, byPeriod, histogram, meanValue, rollingOfficial, windowFor } from '../timer/progress';
import { average, bestAverage, bestSingle, finalTime, formatSolve, formatTime, mean, roundMean, type Solve } from '../timer/stats';
import { duration, StepBar, useStepPick } from './breakdown';
import { CaseLink } from './casePicture';
import { BarChart, ChartCard, ChartTabs, LineChart, type LineChartProps } from './charts';
import { clock } from './clock';
import { trainCases } from './drill';
import { factsOf } from './facts';
import { inRange, latestPeriod, Nothing, periodInText, periodName, range, RangePicker, WhoseResults } from './filters';
import { finishedTimes, roundTime, standing } from './goal';
import { Figures, GoLink, PageHead } from './pageParts';
import { Choice, Picker } from './parts';
import { turnsPerSecond } from './solveDialog';
import { axisTime, capital, count, formatDate, percent, practiceTime, shortDate, shortStop } from './text';
import { showSolve } from './windows';

/** Everything about the solves: a page with the most important things, and one each for all cases and all solves. */

/** The method of the solves to show. Empty for all of them. */
const chosenWay = signal('');

/** Every method that was used so far. */
const ways = computed(() => {
  const found = new Map<string, string>();
  for (const solve of solves.value) {
    const breakdown = breakdownOf(solve);
    if (breakdown && !found.has(wayOf(breakdown))) found.set(wayOf(breakdown), methodName(breakdown));
  }
  return found;
});
const way = computed(() => (settings.value.extended && ways.value.size > 1 && ways.value.has(chosenWay.value) ? chosenWay.value : ''));

/** All solves with the chosen method. */
const pool = computed(() => {
  const wanted = way.value;
  if (!wanted) return solves.value;
  return solves.value.filter((solve) => {
    const breakdown = breakdownOf(solve);
    return breakdown !== null && wayOf(breakdown) === wanted;
  });
});
const shown = computed(() => inRange(pool.value));

/** From here on, the lists are about all solves again. */
export function showEverySolve(): void {
  chosenWay.value = '';
  range.value = 'all';
}

function WayPicker() {
  if (!settings.value.extended || ways.value.size < 2) return null;
  return <Picker label="Method" value={way.value} options={[['', 'All methods'], ...ways.value]} onChange={(value) => void (chosenWay.value = value)} />;
}

/** The page starts with the numbers that matter most, and this adds all the others. */
function ExtendedButton() {
  const { extended } = settings.value;
  return (
    <button type="button" class="extended" aria-pressed={extended} onClick={() => changeSettings({ extended: !extended })}>
      <span>
        Extended<span class="on-wide"> stats</span>
      </span>
    </button>
  );
}

const NoSolves = () =>
  solves.value.length ? <Nothing>No solves in this period.</Nothing> : <Nothing to="timer" action="Go to the timer">Your progress shows up here after your first solve.</Nothing>;

export function SolvesTab() {
  const list = shown.value;
  const { extended } = settings.value;
  return (
    <>
      <section class="panel">
        <header>
          <h2>{count(list.length, 'solve')}</h2>
          <div class="tools">
            <WayPicker />
            {list.length > 0 && <ExtendedButton />}
            <RangePicker />
          </div>
        </header>
        {list.length > 0 && <SolveFigures list={list} />}
      </section>
      {list.length === 0 ? (
        <NoSolves />
      ) : (
        <>
          <OverTime list={list} />
          {extended && (
            <div class="columns">
              <TimeSplit list={list} />
              <Amounts list={list} />
            </div>
          )}
          <div class={extended ? 'columns' : undefined}>
            {extended && (
              <GoLink to="progress/solves/cases" title="Last layer cases">
                Your slowest cases in real solves
              </GoLink>
            )}
            <GoLink to="progress/solves/all" title="All solves">
              Every solve with its steps
            </GoLink>
          </div>
        </>
      )}
    </>
  );
}

function SolveFigures({ list }: { list: Solve[] }) {
  const { extended } = settings.value;
  const best = list.reduce((a, b) => (finalTime(b) < finalTime(a) ? b : a));
  const half = Math.floor(list.length / 2);
  // The newer half against the older one tells whether things are getting better.
  const [older, newer] = list.length >= 10 ? [mean(list.slice(0, half)), mean(list.slice(half))] : [null, null];
  const change = older !== null && newer !== null ? newer - older : null;
  const isSame = change === null || Math.abs(change) < 50;
  return (
    <Figures
      list={[
        {
          name: 'Best time',
          value: formatTime(bestSingle(list)),
          ...(Number.isFinite(finalTime(best)) && { note: shortDate(best.date), onOpen: () => showSolve(best.id) }),
        },
        ...[5, 12, 50, 100, 1000]
          .filter((size) => size <= 12 || (extended && list.length >= size))
          .map((size) => ({
            // The latest one, as next to the timer: the same name always means the same number.
            name: `Average of ${size}`,
            value: formatTime(average(list, size)),
            note: list.length < size ? `after ${size} solves` : `best ${formatTime(bestAverage(list, size))}`,
          })),
        ...(extended
          ? [
              {
                name: 'Average of all',
                value: formatTime(mean(list)),
                tone: isSame ? undefined : change < 0 ? ('good' as const) : ('bad' as const),
                note: change === null ? undefined : isSame ? 'as fast as before' : `${(Math.abs(change) / 1000).toFixed(1)}s ${change < 0 ? 'faster' : 'slower'} lately`,
              },
              { name: 'Solving time', value: practiceTime(list.reduce((sum, { time }) => sum + time, 0)) },
            ]
          : []),
      ]}
    />
  );
}

/** One column of numbers that all chosen solves have in common: a step of a method, or a stage of any method. */
interface StepColumn {
  id: StepId | StageId;
  name: string;
  read(facts: SolveFacts): { time: number; still: number; turns: number; skipped: boolean };
}

const readSteps = ({ breakdown, pauses }: SolveFacts, isPart: (id: StepId) => boolean) => {
  const steps = breakdown.steps.filter(({ id }) => isPart(id));
  const sum = (read: (step: Breakdown['steps'][0]) => number) => steps.reduce((total, step) => total + read(step), 0);
  return { time: sum(duration), still: sum((step) => stillIn(pauses, step)), turns: sum(({ turns }) => turns), skipped: steps.every(({ skipped }) => skipped) };
};

const stageColumns = STAGES.map((stage): StepColumn => ({ id: stage, name: STAGE_NAMES[stage], read: (facts) => readSteps(facts, (id) => STAGE_OF[id] === stage) }));
const stepColumns = ({ steps }: Breakdown) =>
  steps.map(({ id }): StepColumn => ({ id, name: STEP_NAMES[id], read: (facts) => readSteps(facts, (other) => other === id) }));

interface Recorded {
  solve: Solve;
  facts: SolveFacts;
}

/** The solves with a recording, and what their steps are. */
function recordedIn(list: Solve[]): { recorded: Recorded[]; columns: StepColumn[]; isMixed: boolean } {
  const recorded = list.flatMap((solve): Recorded[] => {
    const facts = factsOf(solve);
    return facts ? [{ solve, facts }] : [];
  });
  if (recorded.length === 0) return { recorded, columns: stageColumns, isMixed: false };
  const byWay = new Map<string, Recorded[]>();
  for (const one of recorded) {
    const way = wayOf(one.facts.breakdown);
    const same = byWay.get(way);
    if (same) same.push(one);
    else byWay.set(way, [one]);
  }
  const usual = [...byWay.values()].reduce((a, b) => (b.length > a.length ? b : a));
  const isMixed = usual.length < recorded.length * USUAL;
  return isMixed ? { recorded, columns: stageColumns, isMixed } : { recorded: usual, columns: stepColumns(usual[0].facts.breakdown), isMixed };
}

/** Now and then, a solve looks like one with another method. If nearly all have the same steps, it is left out. */
const USUAL = 0.9;

/** "pauses of a second or more". In faster solves, shorter ones count as well. */
function countedStops(recorded: Recorded[]): string {
  const least = recorded.map(({ facts }) => noticeable(facts.time));
  const [short, long] = [Math.min(...least), Math.max(...least)];
  return `pauses of ${shortStop(short)} or more${short === long ? '' : `, in slower solves of ${shortStop(long)} or more`}`;
}

/** How much of a solve the hands stood still, in percent. */
const standingShare = ({ pauses, time }: SolveFacts) => (time ? (totalOf(pauses) / time) * 100 : 0);
const showPercent = (value: number | null) => (value === null ? '-' : `${Math.round(value)}%`);
const showTurns = (value: number | null) => (value === null ? '-' : String(Number(value.toFixed(1))));

/** One number of every solve. */
interface Line {
  id: string;
  name: string;
  about?: string;
  solves: Solve[];
  /** Null for a solve that wasn't finished. */
  values: (number | null)[];
  /** The rolling average. */
  line: (number | null)[];
  show(value: number | null): string;
  end(value: number): string;
  /** What the average is called. */
  mean: string;
  more?: Pick<LineChartProps, 'best' | 'goal'>;
  /** Solves that were faster than all before. */
  records?: Set<number>;
}

const chosenLine = signal('time');

const numbers = computed(() => new Map(solves.value.map(({ id }, i) => [id, i + 1])));
/** The first solve is number 1, as in the list next to the timer. */
const numberOf = ({ id }: Solve): number => numbers.value.get(id)!;

function OverTime({ list }: { list: Solve[] }) {
  const { recorded, columns } = recordedIn(list);
  const size = windowFor(recorded.length);
  const lineOf = (id: string, name: string, read: (facts: SolveFacts) => number, show: Line['show'], end: Line['end'], about?: string): Line => {
    const values = recorded.map(({ facts }) => read(facts));
    return { id, name, about, solves: recorded.map(({ solve }) => solve), values, line: rollingOfficial(values, size), show, end, mean: averageName(values.length, size) };
  };
  const extendedLines = () => [
    lineOf('still', 'Pauses', standingShare, showPercent, showPercent, `${capital(countedStops(recorded))}, as a share of the whole solve`),
    lineOf('extra', 'Extra turns', ({ breakdown, bestCross }) => breakdown.steps[0].turns - bestCross, showTurns, showTurns, 'In the cross, beyond the shortest solution'),
  ];
  const lines = [
    wholeTime(list),
    ...(recorded.length
      ? [
          ...columns.map(({ id, name, read }) => lineOf(id, name, (facts) => read(facts).time, formatTime, shortTime)),
          ...(settings.value.extended ? extendedLines() : []),
        ]
      : []),
  ];
  const line = lines.find(({ id }) => id === chosenLine.value) ?? lines[0];
  const { solves: all, values } = line;
  const last = values.findLastIndex((value) => value !== null);
  return (
    <ChartCard
      title={line.name}
      note={line.id === 'time' ? <TimeToGoal /> : (line.about ?? 'Share of each solve')}
      tabs={
        <ChartTabs
          label="What to show"
          value={line.id}
          options={lines.map(({ id, name, line: means, show }) => ({ id, name, now: show(means.findLast((value) => value !== null) ?? null) }))}
          onChange={(id) => void (chosenLine.value = id)}
        />
      }
      table={() => ({
        head: ['Solve', 'Date', line.name, capital(line.mean)],
        rows: all.map((solve, i) => [numberOf(solve), formatDate(solve.date), line.id === 'time' ? formatSolve(solve) : line.show(values[i]), line.show(line.line[i])]).reverse(),
      })}
    >
      {last < 0 ? (
        <p class="muted">No finished solve in this period.</p>
      ) : (
        <LineChart
          key={line.id}
          label={`${line.name} of ${count(all.length, 'solve')} with the ${line.mean}`}
          height={260}
          line={line.line}
          dots={values}
          end={line.end}
          {...line.more}
          onPick={(i) => showSolve(all[i].id)}
          axisLabel={(i) => shortDate(all[i].date)}
          read={(i, isPointed) => {
            const value = line.id === 'time' ? formatSolve(all[i]) : line.show(values[i]);
            return {
              value: line.show(line.line[i]),
              name: line.mean,
              mark: 'line',
              detail: isPointed ? `solve ${numberOf(all[i])}: ${value}${line.records?.has(i) ? ', a new best' : ''}, ${formatDate(all[i].date)}` : `last solve ${value}`,
              detailMark: 'dot',
            };
          }}
        />
      )}
    </ChartCard>
  );
}

/** The time of every solve, with the best one and the goal. */
function wholeTime(list: Solve[]): Line {
  // Averages and records also depend on the solves before the chosen time.
  const all = pool.value;
  const offset = all.length - list.length;
  const times = all.map(finalTime).map((time) => (Number.isFinite(time) ? time : null));
  const values = times.slice(offset);
  // Unlike an official average, it has no gaps after a DNF.
  const size = windowFor(list.length);
  const line = rollingOfficial(times, size).slice(offset).map((time) => time && roundMean(time));
  const done = times.filter((time) => time !== null);
  const records = new Set<number>();
  let fastest = Infinity;
  times.forEach((time, i) => {
    if (time === null || time >= fastest) return;
    fastest = time;
    records.add(i - offset);
  });
  const best = [...records].at(-1) ?? -1;
  const { goal } = settings.value;
  return {
    id: 'time',
    name: 'Time',
    solves: list,
    values,
    line,
    show: formatTime,
    end: shortTime,
    mean: averageName(done.length, size),
    records,
    more: {
      best: best >= 0 && values[best] != null ? { index: best, text: `Best ${formatTime(values[best])}` } : undefined,
      goal: { value: goal, text: `Goal ${roundTime(goal)}` },
    },
  };
}

/** What it takes to get to the goal, as far as anybody can tell. */
function TimeToGoal() {
  const { goal } = settings.value;
  const isOpen = range.value === 'all' && !way.value && standing.value && !standing.value.isReached;
  const more = isOpen ? solvesToGo(finishedTimes.value, goal) : null;
  return more === null ? <>Every point is a solve. Open one for its replay.</> : <>About {more} more solves to {roundTime(goal)}, if you keep getting faster like this</>;
}

function TimeSplit({ list }: { list: Solve[] }) {
  const { look, handlers } = useStepPick();
  const { recorded, columns, isMixed } = recordedIn(list);
  if (recorded.length === 0) {
    return (
      <section class="panel">
        <h2>Where your time goes</h2>
        <p class="muted">Solves from now on are split into their steps, whether you solve layer by layer or with CFOP.</p>
      </section>
    );
  }
  const values = columns.map(({ read }) => recorded.map(({ facts }) => read(facts)));
  const means = values.map((column) => meanValue(column.map(({ time }) => time)));
  const total = means.reduce((a, b) => a + b, 0);
  return (
    <section class="panel" {...handlers}>
      <h2>Where your time goes</h2>
      <StepBar steps={columns.map(({ id }, n) => ({ id, time: means[n] }))} look={look} />
      <div class="table-scroll">
        <table class="numbers breakdown-table">
          <thead>
            <tr>
              <th scope="col">Step</th>
              <th scope="col">Average</th>
              <th scope="col">Share</th>
              <th scope="col">Pauses</th>
              <th scope="col">Turns</th>
              <th scope="col">Turns/s</th>
              <th scope="col">Best</th>
            </tr>
          </thead>
          <tbody>
            {columns.map(({ id, name }, n) => {
              const real = values[n].filter(({ skipped }) => !skipped);
              const turns = meanValue(values[n].map((value) => value.turns));
              return (
                <tr key={id} class={look(id)} data-step={id}>
                  <th scope="row">
                    <span class="swatch" />
                    {name}
                  </th>
                  <td>
                    <b>{formatTime(means[n])}</b>
                  </td>
                  <td>{percent(means[n], total)}</td>
                  <td>{formatTime(meanValue(values[n].map(({ still }) => still)))}</td>
                  <td>{Math.round(turns)}</td>
                  <td>{means[n] ? (turns / (means[n] / 1000)).toFixed(1) : '-'}</td>
                  <td>{real.length ? formatTime(Math.min(...real.map(({ time }) => time))) : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="muted">
        Average of {count(recorded.length, 'solve')}
        {isMixed ? ' with different methods' : `, ${methodName(recorded[0].facts.breakdown)}`}. "Pauses" adds up all {countedStops(recorded)}.
      </p>
    </section>
  );
}

const amounts = signal<'spread' | 'periods'>('spread');

/** How often each time comes up, or how much was solved when. */
function Amounts({ list }: { list: Solve[] }) {
  const periods = byPeriod(list, new Date(clock.value));
  const bins = histogram(list.map(finalTime).filter(Number.isFinite));
  const { isWeek } = periods[0];
  const choice = (
    <Choice
      label="What to count"
      value={amounts.value}
      options={[['spread', 'Distribution'], ['periods', isWeek ? 'Per week' : 'Per day']]}
      onChange={(value) => void (amounts.value = value)}
    />
  );
  if (amounts.value === 'periods') {
    return (
      <ChartCard
        key="periods"
        title="Solves"
        end={choice}
        table={() => ({
          head: [isWeek ? 'Week' : 'Day', 'Solves', 'Average'],
          rows: periods.map((period) => [periodName(period), period.items.length, formatTime(mean(period.items))]).reverse(),
        })}
      >
        <BarChart
          label={`Solves in ${count(periods.length, isWeek ? 'week' : 'day')}`}
          height={200}
          start={latestPeriod(periods)}
          format={String}
          bars={periods.map((period) => ({
            label: shortDate(period.start),
            value: period.items.length,
            reading: {
              value: String(period.items.length),
              name: `${period.items.length === 1 ? 'solve' : 'solves'}, ${periodInText(period)}`,
              detail: mean(period.items) === null ? undefined : `average ${formatTime(mean(period.items))}`,
            },
          }))}
        />
      </ChartCard>
    );
  }
  const whole = bins.reduce((sum, bin) => sum + bin.count, 0);
  const size = bins.length ? bins[0].to - bins[0].from : 0;
  const text = ({ from, to }: { from: number; to: number }) => `${axisTime(from, size)} to ${axisTime(to, size)}`;
  let below = 0;
  return (
    <ChartCard key="spread" title="Solves" end={choice} table={() => ({ head: ['Time', 'Solves'], rows: bins.map((bin) => [text(bin), bin.count]) })}>
      {bins.length === 0 ? (
        <p class="muted">No finished solve in this period.</p>
      ) : (
        <BarChart
          label={`How often each time occurs in ${count(whole, 'solve')}`}
          height={200}
          format={String}
          start={bins.reduce((most, bin, i) => (bin.count > bins[most].count ? i : most), 0)}
          bars={bins.map((bin) => {
            below += bin.count;
            return {
              label: axisTime(bin.from, size).replace('s', ''),
              value: bin.count,
              reading: { value: String(bin.count), name: `${bin.count === 1 ? 'solve' : 'solves'} from ${text(bin)}`, detail: `${percent(below, whole)} under ${axisTime(bin.to, size)}` },
            };
          })}
        />
      )}
    </ChartCard>
  );
}

const SLOWEST = 5;

/** Which last layer cases come up in real solves, and how long they take there. */
export function LayerCasesPage() {
  const found = new Map<string, { item: AlgCase; times: number[]; looking: number[] }>();
  for (const solve of inRange(solves.value)) {
    for (const { algCase, recognition, ...span } of breakdownOf(solve)?.cases ?? []) {
      const entry = found.get(algCase.id) ?? { item: algCase, times: [], looking: [] };
      entry.times.push(span.end - span.start);
      entry.looking.push(recognition);
      found.set(algCase.id, entry);
    }
  }
  const rows = [...found.values()].map((entry) => ({ ...entry, mean: meanValue(entry.times) })).sort((a, b) => b.mean - a.mean);
  return (
    <main class="page">
      <PageHead
        end={
          <div class="tools">
            <RangePicker />
            {rows.length > 3 && (
              <button type="button" class="primary" onClick={() => trainCases(rows.slice(0, SLOWEST).map(({ item }) => item.id), 'Slowest in solves')}>
                Train the slowest {Math.min(SLOWEST, rows.length)}
              </button>
            )}
          </div>
        }
      >
        How long they take you in real solves
      </PageHead>
      <WhoseResults />
      {rows.length === 0 ? (
        <Nothing>{range.value === 'all' ? 'Once you solve the last layer with OLL and PLL, its cases show up here.' : 'No OLL or PLL in this period.'}</Nothing>
      ) : (
        <section class="panel">
          <div class="table-scroll">
            <table class="numbers case-table">
              <thead>
                <tr>
                  <th scope="col">Case</th>
                  <th scope="col">Average</th>
                  <th scope="col">Looking</th>
                  <th scope="col">Turning</th>
                  <th scope="col">Best</th>
                  <th scope="col">Seen</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ item, times, looking, mean: time }) => (
                  <tr key={item.id}>
                    <th scope="row">
                      <CaseLink item={item} />
                    </th>
                    <td>
                      <b>{formatTime(time)}</b>
                    </td>
                    <td>{formatTime(meanValue(looking))}</td>
                    <td>{formatTime(time - meanValue(looking))}</td>
                    <td>{formatTime(Math.min(...times))}</td>
                    <td>{times.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}

const PAGE = 50;

export function AllSolvesPage() {
  const list = shown.value;
  const { extended } = settings.value;
  const [most, setMost] = useState(PAGE);
  return (
    <main class="page">
      <PageHead
        end={
          <div class="tools">
            <WayPicker />
            <RangePicker />
          </div>
        }
      />
      <WhoseResults />
      {list.length === 0 ? (
        <NoSolves />
      ) : (
        <section class="panel">
          <div class="table-scroll">
            <table class="numbers">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Time</th>
                  {stageColumns.map(({ id, name }) => (
                    <th scope="col" key={id}>
                      {name}
                    </th>
                  ))}
                  {extended && <th scope="col">Pauses</th>}
                  <th scope="col">Turns</th>
                  {extended && <th scope="col">Turns/s</th>}
                </tr>
              </thead>
              <tbody>
                {list
                  .slice(-most)
                  .reverse()
                  .map((solve) => {
                    const facts = factsOf(solve);
                    return (
                      <tr key={solve.id}>
                        <th scope="row">
                          <button type="button" class="link" onClick={() => showSolve(solve.id)}>
                            {formatDate(solve.date)}
                          </button>
                        </th>
                        <td>
                          <b>{formatSolve(solve)}</b>
                        </td>
                        {stageColumns.map(({ id, read }) => (
                          <td key={id}>{facts ? formatTime(read(facts).time) : '-'}</td>
                        ))}
                        {extended && <td>{facts ? showPercent(standingShare(facts)) : '-'}</td>}
                        <td>{solve.turns}</td>
                        {extended && <td>{turnsPerSecond(solve)}</td>}
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          {list.length > most && (
            <button type="button" onClick={() => setMost(most + 200)}>
              Show more
            </button>
          )}
        </section>
      )}
    </main>
  );
}
