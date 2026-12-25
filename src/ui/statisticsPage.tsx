import { computed, signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { caseById, setById, SETS, type AlgCase, type SetId } from '../algs/library';
import { breakdownOf, reviewCards } from '../data/cases';
import type { Attempt } from '../data/records';
import { attempts, isDemo, place, solves } from '../data/store';
import { methodName, STAGE_NAMES, STAGE_OF, STAGES, STEP_NAMES, wayOf, type Breakdown, type StageId, type StepId } from '../timer/breakdown';
import type { SolveFacts } from '../timer/coach';
import { stillIn, totalOf } from '../timer/pauses';
import { curvePath, rangeOf, shortTime, type Point } from '../timer/curve';
import { byPeriod, histogram, meanName, rollingMean, streak, windowFor, type Period } from '../timer/progress';
import { average, bestAverage, bestSingle, finalTime, formatSolve, formatTime, mean, roundMean, type Solve } from '../timer/stats';
import { attemptTime, bestOf, byCase, clockTime, isFromMemory, isTest, meanOf, RECENT, trendOf, turnSpeed } from '../train/insights';
import { kindOf, layersOf, type Layer, type LayerKind } from '../train/layer';
import { sessionsOf, type Session } from '../train/sessions';
import { duration, StepBar } from './breakdown';
import { showCase } from './caseDialog';
import { CasePicture } from './casePicture';
import { BarChart, ChartCard, LineChart, Sparkline, Tile } from './charts';
import { calendarDay, clock } from './clock';
import { LAYER_NAMES, nextReview, trainCases, trainLayers } from './drill';
import { factsOf } from './facts';
import { ReviewForecast } from './forecast';
import { Trend } from './insights';
import { Choice } from './parts';
import { goTo, page } from './route';
import { LayerChart, SessionReport, sessionTitle } from './sessionReport';
import { showSolve, turnsPerSecond } from './solveDialog';
import { axisTime, capital, count, formatDate, percent, practiceTime, shortDate } from './text';

type Area = 'solves' | 'training';
type Range = 'all' | '90' | '30' | '7';

const area = signal<Area>('solves');
const range = signal<Range>('all');
const trainingSet = signal<SetId | 'all'>('all');
/** The attempts of the session whose report is open. A session may change its id when its first attempt is deleted. */
const reported = signal<Set<string> | null>(null);
page.subscribe(() => void (reported.value = null));

function openReport(session: Session | null): void {
  reported.value = session && new Set(session.attempts.map(({ id }) => id));
  scrollTo(0, 0);
}

const inRange = <T extends { date: string }>(list: T[], days: Range): T[] => {
  if (days === 'all') return list;
  const now = new Date(calendarDay.value);
  // Whole days: "7 days" is today and the six days before.
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - Number(days) + 1);
  return list.filter((item) => new Date(item.date) >= start);
};

const shownSolves = computed(() => inRange(solves.value, range.value));
/** Attempts of the chosen set. */
const setAttempts = computed(() =>
  attempts.value.filter(({ caseId }) => trainingSet.value === 'all' || caseById(caseId)!.set === trainingSet.value),
);
const shownAttempts = computed(() => inRange(setAttempts.value, range.value));

const periodName = ({ start, isWeek }: Period) => (isWeek ? `Week of ${shortDate(start)}` : shortDate(start));
/** The last day or week with anything in it. */
const latest = (periods: { items: unknown[] }[]) => periods.findLastIndex(({ items }) => items.length > 0);
const inText = (period: Period) => periodName(period).replace('Week', 'week');

export function StatisticsPage() {
  const open = reported.value;
  const report = open && sessionsOf(attempts.value).find((session) => session.attempts.some(({ id }) => open.has(id)));
  if (report) {
    const ids = [...new Set(report.attempts.map(({ caseId }) => caseId))];
    const isLayers = report.attempts.some(({ layer }) => layer);
    const title = ids.length === 1 || report.mode === 'review' ? undefined : sessionTitle(report);
    return (
      <SessionReport
        session={report}
        title={sessionTitle(report)}
        actions={
          <>
            <button type="button" onClick={() => openReport(null)}>
              Back to statistics
            </button>
            <button type="button" onClick={() => (isLayers ? trainLayers(kindOf(report.attempts)) : trainCases(ids, title))}>
              Train {isLayers ? 'last layers again' : ids.length === 1 ? 'this case' : `these ${ids.length} cases`}
            </button>
          </>
        }
      />
    );
  }
  return (
    <main class="page statistics">
      <div class="page-head with-filter">
        <h1>Statistics</h1>
        <Choice
          label="Area"
          value={area.value}
          options={[['solves', 'Solves'], ['training', 'Algorithm training']]}
          onChange={(value) => void (area.value = value)}
        />
      </div>
      <div class="filters">
        <Choice
          label="Time range"
          value={range.value}
          options={[['all', 'All time'], ['90', '90 days'], ['30', '30 days'], ['7', '7 days']]}
          onChange={(value) => void (range.value = value)}
        />
        {area.value === 'training' && (
          <Choice
            label="Set"
            value={trainingSet.value}
            options={[['all', 'All sets'], ...usedSets.value.map((set): [SetId, string] => [set.id, set.name])]}
            onChange={(value) => void (trainingSet.value = value)}
          />
        )}
      </div>
      {isDemo.value && <p class="muted">You're using the demo cube. Its results and settings aren't saved, and your own are back when you disconnect it.</p>}
      {place.value === 'guest' && <p class="muted">These are only the results of your guest. Your own are back when you are.</p>}
      {area.value === 'solves' ? <SolveStatistics /> : <TrainingStatistics />}
    </main>
  );
}

/** Sets with training data. The three basic ones always show. */
const usedSets = computed(() => {
  const used = new Set(attempts.value.map(({ caseId }) => caseById(caseId)!.set));
  return SETS.filter((set) => used.has(set.id) || ['f2l', 'oll2', 'pll2'].includes(set.id));
});

function Nothing({ children }: { children: ComponentChildren }) {
  return <section class="panel nothing">{children}</section>;
}

// Solves

function SolveStatistics() {
  const list = shownSolves.value;
  if (list.length === 0) {
    return (
      <Nothing>
        <p>{solves.value.length ? 'No solves in this time.' : 'Your progress shows up here after your first solve.'}</p>
        {solves.value.length === 0 && (
          <button type="button" class="primary" onClick={() => goTo('timer')}>
            Go to the timer
          </button>
        )}
      </Nothing>
    );
  }
  return (
    <>
      <SolveTiles list={list} />
      <SolveProgress list={list} />
      <StepStatistics list={list} />
      <div class="columns">
        <Distribution list={list} />
        <SolvesPerDay list={list} />
      </div>
      <LastLayerInSolves list={list} />
      <AllSolves list={list} />
    </>
  );
}

function SolveTiles({ list }: { list: Solve[] }) {
  const best = list.reduce((a, b) => (finalTime(b) < finalTime(a) ? b : a));
  const half = Math.floor(list.length / 2);
  const now = mean(list);
  // The newer half against the older one tells whether things are getting better.
  const [older, newer] = list.length >= 10 ? [mean(list.slice(0, half)), mean(list.slice(half))] : [null, null];
  const change = older !== null && newer !== null ? newer - older : null;
  const turning = list.reduce((sum, { time }) => sum + time, 0);
  return (
    <div class="tiles">
      <Tile
        label="Best time"
        value={formatTime(bestSingle(list))}
        {...(Number.isFinite(finalTime(best)) && { note: shortDate(best.date), onOpen: () => showSolve(best.id) })}
      />
      {[5, 12, 100].map((size) => {
        if (size === 100 && list.length < size) return null;
        const note = list.length < size ? `After ${size} solves` : `Now ${formatTime(average(list, size))}`;
        return <Tile key={size} label={`Best average of ${size}`} value={formatTime(bestAverage(list, size))} note={note} />;
      })}
      <Tile
        label="Mean"
        value={formatTime(now)}
        tone={change === null || Math.abs(change) < 50 ? undefined : change < 0 ? 'good' : 'bad'}
        note={
          change === null
            ? undefined
            : Math.abs(change) < 50
              ? 'As fast as before'
              : `${change < 0 ? '▼' : '▲'} ${(Math.abs(change) / 1000).toFixed(1)} s ${change < 0 ? 'faster' : 'slower'} lately`
        }
      />
      <Tile label="Solves" value={String(list.length)} note={`${practiceTime(turning)} on the clock`} />
    </div>
  );
}

function SolveProgress({ list }: { list: Solve[] }) {
  // Means, numbers and records also depend on the solves before the chosen time.
  const all = solves.value;
  const offset = all.length - list.length;
  const times = all.map(finalTime).map((time) => (Number.isFinite(time) ? time : null));
  const dots = times.slice(offset);
  // Unlike an official average, a mean of finished solves has no gaps after a DNF.
  const size = windowFor(list.length);
  const trend = rollingMean(times, size).slice(offset).map((time) => time && roundMean(time));
  const records: number[] = [];
  let best = Infinity;
  times.forEach((time, i) => {
    if (time === null || time >= best) return;
    if (i >= offset) records.push(i - offset);
    best = time;
  });
  const name = meanName(times.filter((time) => time !== null).length, size);
  const record = records.at(-1);
  if (dots.every((dot) => dot === null)) return null;
  return (
    <ChartCard
      title="Progress"
      table={() => ({
        head: ['Solve', 'Date', 'Time', capital(name)],
        rows: list.map((solve, i) => [offset + i + 1, formatDate(solve.date), formatSolve(solve), formatTime(trend[i])]).reverse(),
      })}
    >
      <LineChart
        label={`Times of ${list.length} solves with their ${name}`}
        height={260}
        line={trend}
        dots={dots}
        best={record === undefined ? undefined : { index: record, text: `Best ${formatTime(dots[record])}` }}
        end={shortTime}
        axisLabel={(i) => shortDate(list[i].date)}
        read={(i, isPointed) => ({
          value: formatTime(trend[i]),
          name,
          mark: 'line',
          detail: isPointed
            ? `${formatSolve(list[i])}${records.includes(i) ? ', a new best,' : ''} in solve ${offset + i + 1}, ${formatDate(list[i].date)}`
            : `last solve ${formatSolve(list[i])}`,
          detailMark: 'dot',
        })}
      />
    </ChartCard>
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

/** Whose steps to show: those of one method, or what all methods have in common. */
const shownWay = signal('');

function StepStatistics({ list }: { list: Solve[] }) {
  const all = list.flatMap((solve) => {
    const facts = factsOf(solve);
    return facts ? [{ solve, facts, breakdown: facts.breakdown }] : [];
  });
  if (all.length === 0) {
    return (
      <Nothing>
        <p>Solves from now on are split into their steps, whether you solve layer by layer or with CFOP. Their progress shows up here.</p>
      </Nothing>
    );
  }
  const ways = new Map<string, typeof all>();
  for (const item of all) ways.set(wayOf(item.breakdown), [...(ways.get(wayOf(item.breakdown)) ?? []), item]);
  const isMixed = ways.size > 1;
  const recorded = (isMixed && ways.get(shownWay.value)) || all;
  const columns = isMixed && recorded === all ? stageColumns : stepColumns(recorded[0].breakdown);
  const values = columns.map(({ read }) => recorded.map(({ facts }) => read(facts)));
  const meanOf = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0) / numbers.length;
  const means = values.map((column) => meanOf(column.map(({ time }) => time)));
  const total = means.reduce((a, b) => a + b, 0);
  const size = windowFor(recorded.length);
  return (
    <section class="steps">
      <div class="panel">
        <header>
          <h2>Where your time goes</h2>
          {isMixed && (
            <select aria-label="Method" value={recorded === all ? '' : shownWay.value} onChange={(event) => void (shownWay.value = event.currentTarget.value)}>
              <option value="">All methods</option>
              {[...ways].map(([way, items]) => (
                <option key={way} value={way}>
                  {methodName(items[0].breakdown)} ({items.length})
                </option>
              ))}
            </select>
          )}
        </header>
        <StepBar steps={columns.map(({ id }, n) => ({ id, time: means[n] }))} />
        <div class="table-scroll">
          <table class="numbers breakdown-table">
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">Mean</th>
                <th scope="col">Share</th>
                <th scope="col">Best</th>
                <th scope="col">Standing still</th>
                <th scope="col">Turns</th>
                <th scope="col">Turns/s</th>
              </tr>
            </thead>
            <tbody>
              {columns.map(({ id, name }, n) => {
                const real = values[n].filter(({ skipped }) => !skipped);
                const turns = meanOf(values[n].map((value) => value.turns));
                return (
                  <tr key={id} data-step={id}>
                    <th scope="row">
                      <span class="swatch" />
                      {name}
                    </th>
                    <td>{formatTime(means[n])}</td>
                    <td>{percent(means[n], total)}</td>
                    <td>{real.length ? formatTime(Math.min(...real.map(({ time }) => time))) : '-'}</td>
                    <td>{formatTime(meanOf(values[n].map(({ still }) => still)))}</td>
                    <td>{Math.round(turns)}</td>
                    <td>{means[n] ? (turns / (means[n] / 1000)).toFixed(1) : '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p class="muted">
          Mean of {count(recorded.length, 'solve')}
          {isMixed && recorded === all ? ' with different methods' : `, ${methodName(recorded[0].breakdown)}`}. Standing still adds up
          the stops of a second or more.
        </p>
      </div>
      {recorded.length > 1 && (
        <div class="multiples">
          {columns.map(({ id, name }, n) => (
            <OverTime key={id} title={`${name} over time`} solves={recorded} values={values[n].map(({ time }) => time)} size={size} show={formatTime} end={shortTime} />
          ))}
          <OverTime
            title="Standing still over time"
            about="Pauses of a second or more, as a share of the whole solve"
            solves={recorded}
            values={recorded.map(({ facts }) => standingShare(facts))}
            size={size}
            show={showPercent}
            end={showPercent}
          />
          <OverTime
            title="Extra turns in the cross over time"
            about="Turns beyond the shortest way"
            solves={recorded}
            values={recorded.map(({ facts }) => facts.breakdown.steps[0].turns - facts.bestCross)}
            size={size}
            show={(value) => (value === null ? '-' : String(Number(value.toFixed(1))))}
            end={(value) => String(Number(value.toFixed(1)))}
          />
        </div>
      )}
    </section>
  );
}

/** How much of a solve the hands stood still, in percent. */
const standingShare = ({ pauses, time }: SolveFacts) => (time ? (totalOf(pauses) / time) * 100 : 0);
const showPercent = (value: number | null) => (value === null ? '-' : `${Math.round(value)}%`);

interface OverTimeProps {
  title: string;
  about?: string;
  solves: { solve: Solve }[];
  values: number[];
  size: number;
  show(value: number | null): string;
  end(value: number): string;
}

/** One number of every solve around its mean. */
function OverTime({ title, about, solves: recorded, values, size, show, end }: OverTimeProps) {
  const line = rollingMean(values, size);
  const name = title.replace(' over time', '');
  const mean = meanName(values.length, size);
  return (
    <ChartCard
      title={title}
      note={about}
      table={() => ({
        head: ['Date', name, capital(mean)],
        rows: recorded.map(({ solve }, i) => [formatDate(solve.date), show(values[i]), show(line[i])]).reverse(),
      })}
    >
      <LineChart
        label={`${name} over ${recorded.length} solves`}
        height={140}
        line={line}
        dots={values}
        end={end}
        axisLabel={(i) => shortDate(recorded[i].solve.date)}
        read={(i, isPointed) => ({
          value: show(line[i]),
          name: mean,
          mark: 'line',
          detail: isPointed ? `this solve ${show(values[i])}, ${formatDate(recorded[i].solve.date)}` : `last solve ${show(values[i])}`,
          detailMark: 'dot',
        })}
      />
    </ChartCard>
  );
}

function Distribution({ list }: { list: Solve[] }) {
  const bins = histogram(list.map(finalTime).filter(Number.isFinite));
  if (bins.length === 0) return null;
  const whole = bins.reduce((sum, bin) => sum + bin.count, 0);
  const size = bins[0].to - bins[0].from;
  const text = ({ from, to }: { from: number; to: number }) => `${axisTime(from, size)} to ${axisTime(to, size)}`;
  let below = 0;
  return (
    <ChartCard title="Spread of times" table={() => ({ head: ['Time', 'Solves'], rows: bins.map((bin) => [text(bin), bin.count]) })}>
      <BarChart
        label={`How often each time occurs in ${whole} solves`}
        format={String}
        start={bins.reduce((most, bin, i) => (bin.count > bins[most].count ? i : most), 0)}
        bars={bins.map((bin) => {
          below += bin.count;
          return {
            label: axisTime(bin.from, size).replace(' s', ''),
            value: bin.count,
            reading: { value: String(bin.count), name: `${bin.count === 1 ? 'solve' : 'solves'} from ${text(bin)}`, detail: `${percent(below, whole)} under ${axisTime(bin.to, size)}` },
          };
        })}
      />
    </ChartCard>
  );
}

function SolvesPerDay({ list }: { list: Solve[] }) {
  const periods = byPeriod(list, new Date(clock.value));
  const isWeek = periods[0].isWeek;
  return (
    <ChartCard
      title={isWeek ? 'Solves per week' : 'Solves per day'}
      table={() => ({
        head: [isWeek ? 'Week' : 'Day', 'Solves', 'Mean'],
        rows: periods.map((period) => [periodName(period), period.items.length, formatTime(mean(period.items))]).reverse(),
      })}
    >
      <BarChart
        label={`Solves in ${periods.length} ${isWeek ? 'weeks' : 'days'}`}
        start={latest(periods)}
        format={String}
        bars={periods.map((period) => ({
          label: shortDate(period.start),
          value: period.items.length,
          reading: {
            value: String(period.items.length),
            name: `${period.items.length === 1 ? 'solve' : 'solves'}, ${inText(period)}`,
            detail: mean(period.items) === null ? undefined : `mean ${formatTime(mean(period.items))}`,
          },
        }))}
      />
    </ChartCard>
  );
}

/** Which last layer cases come up in real solves, and how long they take there. */
function LastLayerInSolves({ list }: { list: Solve[] }) {
  const found = new Map<string, { item: AlgCase; times: number[]; looking: number[] }>();
  for (const solve of list) {
    for (const { algCase, recognition, ...span } of breakdownOf(solve)?.cases ?? []) {
      const entry = found.get(algCase.id) ?? { item: algCase, times: [], looking: [] };
      entry.times.push(span.end - span.start);
      entry.looking.push(recognition);
      found.set(algCase.id, entry);
    }
  }
  if (found.size === 0) return null;
  const meanOf = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const rows = [...found.values()].map((entry) => ({ ...entry, mean: meanOf(entry.times) })).sort((a, b) => b.mean - a.mean);
  return (
    <section class="panel">
      <header>
        <h2>Last layer cases in your solves</h2>
        {rows.length > 3 && (
          <button type="button" onClick={() => trainCases(rows.slice(0, 5).map(({ item }) => item.id), 'Slowest in solves')}>
            Train the slowest {Math.min(5, rows.length)}
          </button>
        )}
      </header>
      <div class="table-scroll tall">
        <table class="numbers case-table">
          <thead>
            <tr>
              <th scope="col">Case</th>
              <th scope="col">Seen</th>
              <th scope="col">Mean</th>
              <th scope="col">Looking</th>
              <th scope="col">Turning</th>
              <th scope="col">Best</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, times, looking, mean: time }) => (
              <tr key={item.id}>
                <th scope="row">
                  <CaseLink item={item} />
                </th>
                <td>{times.length}</td>
                <td>{formatTime(time)}</td>
                <td>{formatTime(meanOf(looking))}</td>
                <td>{formatTime(time - meanOf(looking))}</td>
                <td>{formatTime(Math.min(...times))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function CaseLink({ item }: { item: AlgCase }) {
  return (
    <button type="button" class="case-link" onClick={() => showCase(item.id)}>
      <CasePicture item={item} size={40} />
      {item.label}
    </button>
  );
}

const PAGE = 50;

function AllSolves({ list }: { list: Solve[] }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <section class="panel">
      <h2>All solves</h2>
      <div class="table-scroll">
        <table class="numbers solves-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Time</th>
              {stageColumns.map(({ id, name }) => (
                <th scope="col" key={id}>
                  {name}
                </th>
              ))}
              <th scope="col">Standing still</th>
              <th scope="col">Turns</th>
              <th scope="col">Turns/s</th>
            </tr>
          </thead>
          <tbody>
            {list
              .slice(-shown)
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
                    <td>{facts ? showPercent(standingShare(facts)) : '-'}</td>
                    <td>{solve.turns}</td>
                    <td>{turnsPerSecond(solve)}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      {list.length > shown && (
        <button type="button" onClick={() => setShown(shown + 200)}>
          Show more
        </button>
      )}
    </section>
  );
}

// Algorithm training

function TrainingStatistics() {
  const list = shownAttempts.value;
  if (list.length === 0) {
    return (
      <Nothing>
        <p>
          {attempts.value.length === 0
            ? 'Your training progress shows up here after your first case.'
            : `No ${trainingSet.value === 'all' ? '' : `${setById(trainingSet.value).name} `}training ${range.value === 'all' ? 'yet' : 'in this time'}.`}
        </p>
        <button type="button" class="primary" onClick={() => goTo('train')}>
          Train algorithms
        </button>
      </Nothing>
    );
  }
  return (
    <>
      <TrainingTiles list={list} />
      <Algorithms list={list} />
      <TrainingProgress list={list} />
      <LastLayers />
      <Sessions list={list} />
      <div class="columns">
        <FromMemory list={list.filter(isTest)} />
        <ReviewForecast set={trainingSet.value === 'all' ? undefined : trainingSet.value} />
      </div>
    </>
  );
}

const fromMemory = (list: Attempt[]) => list.filter(isFromMemory);

function TrainingTiles({ list }: { list: Attempt[] }) {
  const solved = fromMemory(list);
  const tests = list.filter(isTest).length;
  const sets = trainingSet.value === 'all' ? usedSets.value : [setById(trainingSet.value)];
  const all = sets.reduce((sum, set) => sum + set.cases.length, 0);
  const days = streak(setAttempts.value.map(({ date }) => date), new Date(clock.value));
  return (
    <div class="tiles">
      <Tile label="Cases trained" value={`${new Set(list.map(({ caseId }) => caseId)).size}`} note={`of ${all}`} />
      <Tile label="Attempts" value={String(list.length)} note={`${practiceTime(clockTime(list))} on the clock`} />
      <Tile label="From memory" value={percent(solved.length, tests)} note={tests ? `${solved.length} of ${count(tests, 'try')}` : 'The algorithms were on screen'} />
      <Tile label="Mean time" value={formatTime(meanOf(solved))} />
      <Tile label="Turns per second" value={turnSpeed(solved)?.toFixed(1) ?? '-'} />
      <Tile label="Practice streak" value={count(days, 'day')} />
    </div>
  );
}

function TrainingProgress({ list }: { list: Attempt[] }) {
  const solved = fromMemory(list);
  const size = windowFor(solved.length);
  if (solved.length < 2) return null;
  const name = meanName(solved.length, size);
  const speed = ({ turns, execution }: Attempt) => (execution ? turns / (execution / 1000) : 0);
  const parts: [string, (attempt: Attempt) => number, (value: number | null) => string, (value: number) => string][] = [
    ['Time per case', attemptTime, formatTime, shortTime],
    ['Turns per second', speed, (value) => value?.toFixed(1) ?? '-', (value) => value.toFixed(1)],
  ];
  return (
    <div class="columns">
      {parts.map(([title, read, show, end]) => {
        const line = rollingMean(solved.map(read), size);
        return (
          <ChartCard
            key={title}
            title={`${title} over time`}
            note="Cases solved from memory"
            table={() => ({
              head: ['Date', 'Case', title, capital(name)],
              rows: solved
                .map((attempt, i) => [formatDate(attempt.date), caseById(attempt.caseId)!.label, show(read(attempt)), show(line[i])])
                .reverse(),
            })}
          >
            <LineChart
              label={`${title} over ${solved.length} attempts`}
              height={180}
              line={line}
              dots={solved.map(read)}
              end={end}
              axisLabel={(i) => shortDate(solved[i].date)}
              read={(i, isPointed) => ({
                value: show(line[i]),
                name,
                mark: 'line',
                detail: `${caseById(solved[i].caseId)!.label} ${show(read(solved[i]))}${isPointed ? `, ${formatDate(solved[i].date)}` : ''}`,
                detailMark: 'dot',
              })}
            />
          </ChartCard>
        );
      })}
    </div>
  );
}

function FromMemory({ list }: { list: Attempt[] }) {
  if (list.length === 0) return null;
  const periods = byPeriod(list, new Date(clock.value)).map((period) => ({ ...period, solved: fromMemory(period.items).length }));
  return (
    <ChartCard
      title={`Solved from memory per ${periods[0].isWeek ? 'week' : 'day'}`}
      table={() => ({
        head: [periods[0].isWeek ? 'Week' : 'Day', 'Attempts', 'From memory', 'Share'],
        rows: periods.map((period) => [periodName(period), period.items.length, period.solved, percent(period.solved, period.items.length)]).reverse(),
      })}
    >
      <BarChart
        label="Share of cases solved from memory"
        start={latest(periods)}
        height={180}
        max={100}
        format={(value) => `${Math.round(value)}%`}
        bars={periods.map((period) => ({
          label: shortDate(period.start),
          value: period.items.length ? (period.solved / period.items.length) * 100 : 0,
          reading: period.items.length
            ? { value: percent(period.solved, period.items.length), name: `from memory, ${inText(period)}`, detail: `${period.solved} of ${count(period.items.length, 'attempt')}` }
            : { value: '0', name: `attempts, ${inText(period)}` },
        }))}
      />
    </ChartCard>
  );
}

type Column = 'case' | 'attempts' | 'memory' | 'speed' | 'total' | 'best' | 'trend' | 'due';
const COLUMNS: [Column, string][] = [
  ['case', 'Case'],
  ['best', 'Best'],
  ['total', 'Average'],
  ['trend', 'Trend'],
  ['speed', 'Turns/s'],
  ['memory', 'From memory'],
  ['attempts', 'Attempts'],
  ['due', 'Next review'],
];
/** These start with the smallest value, all others with the largest. */
const RISING: Column[] = ['case', 'due', 'memory', 'best', 'speed'];

const algView = signal<'graphs' | 'table'>('graphs');
const algSort = signal<{ by: Column; down: boolean }>({ by: 'total', down: true });
const sortBy = (by: Column) => void (algSort.value = { by, down: algSort.value.by === by ? !algSort.value.down : !RISING.includes(by) });

interface CaseRow {
  item: AlgCase;
  attempts: Attempt[];
  next: string | null;
  values: Record<Column, number | null>;
}

const ORDER = new Map(SETS.flatMap((set) => set.cases).map((item, i) => [item.id, i]));

function rowsOf(list: Attempt[], { by, down }: { by: Column; down: boolean }): CaseRow[] {
  const rows = [...byCase(list)].map(([id, items]): CaseRow => {
    const solved = fromMemory(items);
    const recent = solved.slice(-RECENT);
    const tests = items.filter(isTest).length;
    const best = bestOf(items);
    return {
      item: caseById(id)!,
      attempts: items,
      next: nextReview(caseById(id)!),
      values: {
        case: ORDER.get(id)!,
        attempts: items.length,
        memory: tests ? solved.length / tests : null,
        speed: turnSpeed(recent),
        total: meanOf(recent),
        best: best && attemptTime(best),
        trend: trendOf(items),
        due: reviewCards.value.get(id)?.due ?? null,
      },
    };
  });
  // Cases without a value come first when the slowest do: they need the most practice.
  const value = (row: CaseRow) => row.values[by] ?? Infinity;
  return rows.sort((a, b) =>
    value(a) === value(b) ? a.values.case! - b.values.case! : (value(a) < value(b) ? -1 : 1) * (down ? -1 : 1),
  );
}

/** Best time, average and graph of every trained algorithm. */
function Algorithms({ list }: { list: Attempt[] }) {
  const rows = rowsOf(list, algSort.value);
  const { by, down } = algSort.value;
  const isTable = algView.value === 'table';
  return (
    <section class={`algorithms ${isTable ? 'panel' : ''}`}>
      <header>
        <h2>Your algorithms</h2>
        <div class="toolbar-end">
          {!isTable && (
            <label class="sort">
              Sort by
              <select
                value={`${by} ${down}`}
                onChange={(event) => {
                  const [column, isDown] = event.currentTarget.value.split(' ');
                  algSort.value = { by: column as Column, down: isDown === 'true' };
                }}
              >
                {SORTS.map(([column, isDown, name]) => (
                  <option key={name} value={`${column} ${isDown}`}>
                    {name}
                  </option>
                ))}
                {!SORTS.some(([column, isDown]) => column === by && isDown === down) && (
                  <option value={`${by} ${down}`}>{COLUMNS.find(([id]) => id === by)![1]}</option>
                )}
              </select>
            </label>
          )}
          <Choice label="View" value={algView.value} options={[['graphs', 'Graphs'], ['table', 'Table']]} onChange={(value) => void (algView.value = value)} />
          {rows.length > 5 && (
            <button type="button" onClick={() => trainCases(rows.slice(0, 5).map(({ item }) => item.id), 'First 5 of your list')}>
              Train the first 5
            </button>
          )}
        </div>
      </header>
      {isTable ? <CaseTable rows={rows} /> : <CaseGraphs rows={rows} />}
      <p class="muted">Averages are of the last {RECENT} attempts from memory. The trend compares newer with older ones.</p>
    </section>
  );
}

const SORTS: [Column, boolean, string][] = [
  ['total', true, 'Slowest first'],
  ['total', false, 'Fastest first'],
  ['trend', false, 'Most improved'],
  ['memory', false, 'Most missed'],
  ['attempts', true, 'Most trained'],
  ['case', false, 'Order of the set'],
];

function CaseGraphs({ rows }: { rows: CaseRow[] }) {
  return (
    <ul class="case-graphs">
      {rows.map(({ item, attempts: list, values }) => (
        <li key={item.id}>
          <button type="button" class="case-graph" onClick={() => showCase(item.id)}>
            <span class="case-graph-head">
              <CasePicture item={item} size={44} />
              <span>
                <b>{item.label}</b>
                <small>{count(list.length, 'attempt')}</small>
              </span>
            </span>
            <MiniChart attempts={list} />
            <span class="case-graph-numbers">
              <span>
                <small>Best</small>
                <b>{formatTime(values.best)}</b>
              </span>
              <span>
                <small>Average</small>
                <b>{formatTime(values.total)}</b>
              </span>
              <Trend attempts={list} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const LATEST = 60;

/** The latest times of a case with their trend, small enough for dozens on one page. */
function MiniChart({ attempts: list }: { attempts: Attempt[] }) {
  const times = fromMemory(list).slice(-LATEST).map(attemptTime);
  const [width, height] = [220, 64];
  if (times.length < 2) {
    return (
      <span class="mini-chart empty">
        <small>{times.length ? 'One time from memory so far' : 'Not from memory yet'}</small>
      </span>
    );
  }
  const [low, high] = rangeOf(times);
  const x = (i: number) => 6 + (i / (times.length - 1)) * (width - 12);
  const y = (time: number) => 7 + ((high - time) / (high - low)) * (height - 16);
  const curve = rollingMean(times, windowFor(times.length)).map((time, i): Point => [x(i), y(time!)]);
  const best = times.indexOf(Math.min(...times));
  return (
    <svg class="mini-chart" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path class="area" d={`${curvePath(curve)}V${height}H${x(0)}z`} />
      <path class="line" d={curvePath(curve)} />
      <path class="dots" d={times.map((time, i) => `M${x(i).toFixed(1)} ${y(time).toFixed(1)}h0`).join('')} />
      <rect x={x(best) - 4} y={y(times[best]) - 4} width="8" height="8" rx="2.5" />
    </svg>
  );
}

function CaseTable({ rows }: { rows: CaseRow[] }) {
  const { by, down } = algSort.value;
  return (
    <div class="table-scroll">
      <table class="numbers case-table sortable">
        <thead>
          <tr>
            {COLUMNS.map(([id, name]) => (
              <th scope="col" key={id} aria-sort={by === id ? (down ? 'descending' : 'ascending') : 'none'}>
                <button type="button" onClick={() => sortBy(id)}>
                  {name}
                  {by === id && <span aria-hidden="true">{down ? '↓' : '↑'}</span>}
                </button>
              </th>
            ))}
            <th scope="col">Graph</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, attempts: list, next, values }) => {
            const times = fromMemory(list).slice(-24).map(attemptTime);
            return (
              <tr key={item.id}>
                <th scope="row">
                  <CaseLink item={item} />
                </th>
                <td>
                  <b>{formatTime(values.best)}</b>
                </td>
                <td>{formatTime(values.total)}</td>
                <td>{values.trend === null ? '-' : <Trend attempts={list} />}</td>
                <td>{values.speed?.toFixed(1) ?? '-'}</td>
                <td>{values.memory === null ? '-' : `${Math.round(values.memory * 100)}%`}</td>
                <td>{values.attempts}</td>
                <td>{next ?? '-'}</td>
                <td>
                  <Sparkline values={times} best={times.indexOf(Math.min(...times))} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Whole last layers, OLL and PLL in one go. */
function LastLayers() {
  // A set can't filter single cases here, or a whole last layer would lose its OLL or PLL.
  const set = trainingSet.value;
  const all = layersOf(inRange(attempts.value, range.value)).filter((layer) => set === 'all' || layer.attempts.some(({ caseId }) => caseById(caseId)!.set === set));
  return (
    <>
      {(['two', 'full'] as const).map((kind) => (
        <LayersOfKind key={kind} kind={kind} all={all.filter((layer) => kindOf(layer.attempts) === kind)} />
      ))}
    </>
  );
}

function LayersOfKind({ kind, all }: { kind: LayerKind; all: Layer[] }) {
  if (all.length === 0) return null;
  const clean = all.filter(({ isClean }) => isClean).map(({ time }) => time);
  const recent = clean.slice(-RECENT);
  const mean = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : null;
  return (
    <section class="steps">
      <LayerChart layers={all.slice(-200)} title={`Whole last layers, ${LAYER_NAMES[kind]}`} />
      <div class="tiles">
        <Tile label="Best last layer" value={formatTime(clean.length ? Math.min(...clean) : null)} />
        <Tile label="Average" value={formatTime(mean)} note={recent.length ? `of the last ${recent.length} from memory` : undefined} />
        <Tile label="Last layers solved" value={String(all.length)} note={`${clean.length} all from memory`} />
      </div>
    </section>
  );
}

const SESSIONS = 10;

/** Past trainings and reviews. Each opens with the same report as right after it. */
function Sessions({ list }: { list: Attempt[] }) {
  const [shown, setShown] = useState(SESSIONS);
  const all = useMemo(() => sessionsOf(list), [list]);
  return (
    <section class="panel">
      <h2>Sessions</h2>
      <div class="table-scroll">
        <table class="numbers sessions-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Session</th>
              <th scope="col">Attempts</th>
              <th scope="col">From memory</th>
              <th scope="col">Average</th>
              <th scope="col">On the clock</th>
            </tr>
          </thead>
          <tbody>
            {all
              .slice(-shown)
              .reverse()
              .map((session) => {
                const tests = session.attempts.filter(isTest);
                const solved = fromMemory(tests);
                return (
                  <tr key={session.id}>
                    <th scope="row">
                      <button type="button" class="link" onClick={() => openReport(session)}>
                        {formatDate(session.attempts[0].date)}
                      </button>
                    </th>
                    <td>{sessionTitle(session)}</td>
                    <td>{session.attempts.length}</td>
                    <td>{percent(solved.length, tests.length)}</td>
                    <td>{formatTime(meanOf(tests.length ? solved : session.attempts))}</td>
                    <td>{practiceTime(clockTime(session.attempts))}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      {all.length > shown && (
        <button type="button" onClick={() => setShown(shown + 50)}>
          Show more
        </button>
      )}
    </section>
  );
}
