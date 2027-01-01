import { computed, signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { caseById, setById, SETS, type AlgCase, type SetId } from '../algs/library';
import { reviewCards } from '../data/cases';
import type { Attempt } from '../data/records';
import { attempts, settings } from '../data/store';
import { shortTime } from '../timer/curve';
import { byPeriod, meanName, rollingMean, streak, windowFor } from '../timer/progress';
import { formatTime } from '../timer/stats';
import { attemptTime, bestOf, byCase, clockTime, isFromMemory, isTest, meanOf, RECENT, trendOf, turnSpeed } from '../train/insights';
import { kindOf, layersOf, type Layer, type LayerKind } from '../train/layer';
import { sessionsOf, type Session } from '../train/sessions';
import { CaseLink } from './casePicture';
import { BarChart, ChartCard, ChartTabs, LineChart, Sparkline } from './charts';
import { clock } from './clock';
import { LAYER_NAMES, nextReview, trainCases, trainLayers } from './drill';
import { inRange, latestPeriod, Nothing, periodInText, periodName, range, RangePicker, WhoseResults } from './filters';
import { Trend } from './insights';
import { cleanTimes } from './layers';
import { Figures, GoLink, PageHead } from './pageParts';
import { Choice, Icon, Picker } from './parts';
import { goTo, NAMES } from './route';
import { LayerChart, SessionReport, sessionTitle } from './sessionReport';
import { capital, count, daysAgo, formatDate, percent, practiceTime, shortDate } from './text';

/** Everything about the training: a page with the most important things, and one each for all algorithms and sessions. */

const chosenSet = signal<SetId | 'all'>('all');

/** Sets with training data. The three basic ones always show. */
const usedSets = computed(() => {
  const used = new Set(attempts.value.map(({ caseId }) => caseById(caseId)!.set));
  return SETS.filter((set) => used.has(set.id) || ['f2l', 'oll2', 'pll2'].includes(set.id));
});
const ofSet = computed(() => {
  const set = chosenSet.value;
  return set === 'all' ? attempts.value : attempts.value.filter(({ caseId }) => caseById(caseId)!.set === set);
});
const shown = computed(() => inRange(ofSet.value));

function Filters() {
  return (
    <>
      <Picker
        label="Set"
        value={chosenSet.value}
        options={[['all', 'All sets'], ...usedSets.value.map((set): [SetId, string] => [set.id, set.name])]}
        onChange={(value) => void (chosenSet.value = value)}
      />
      <RangePicker />
    </>
  );
}

function NoTraining() {
  return (
    <Nothing to="train/algorithms" action="Train algorithms">
      {attempts.value.length === 0
        ? 'Your training progress shows up here after your first case.'
        : `No ${chosenSet.value === 'all' ? '' : `${setById(chosenSet.value).name} `}training ${range.value === 'all' ? 'yet' : 'in this period'}.`}
    </Nothing>
  );
}

const fromMemory = (list: Attempt[]) => list.filter(isFromMemory);

export function AlgorithmsTab() {
  const list = shown.value;
  const sets = chosenSet.value === 'all' ? usedSets.value : [setById(chosenSet.value)];
  const all = sets.reduce((sum, set) => sum + set.cases.length, 0);
  return (
    <>
      <section class="panel">
        <header>
          <h2>
            {new Set(list.map(({ caseId }) => caseId)).size} of {all} cases trained
          </h2>
          <div class="tools">
            <Filters />
          </div>
        </header>
        {list.length > 0 && <TrainingFigures list={list} />}
      </section>
      {list.length === 0 ? (
        <NoTraining />
      ) : (
        <>
          <Slowest list={list} />
          <OverTime list={list} />
          <GoLink to="progress/algorithms/sessions" title="Sessions">
            {count(sessionsOf(list).length, 'session')}, the last one {daysAgo(list.at(-1)!.date)}
          </GoLink>
        </>
      )}
    </>
  );
}

function TrainingFigures({ list }: { list: Attempt[] }) {
  const solved = fromMemory(list);
  const tests = list.filter(isTest).length;
  return (
    <Figures
      list={[
        { name: 'From memory', value: percent(solved.length, tests), note: tests ? `${solved.length} of ${count(tests, 'attempt')}` : 'the algorithms were on screen' },
        { name: 'Average time', value: formatTime(meanOf(solved)) },
        { name: 'Turns/s', value: turnSpeed(solved)?.toFixed(1) ?? '-' },
        { name: 'Attempts', value: list.length },
        { name: 'Solving time', value: practiceTime(clockTime(list)) },
        { name: 'Training streak', value: count(streak(ofSet.value.map(({ date }) => date), new Date(clock.value)), 'day') },
      ]}
    />
  );
}

// Algorithms

type Column = 'case' | 'attempts' | 'memory' | 'speed' | 'total' | 'best' | 'trend' | 'due';
const COLUMNS: [Column, string][] = [
  ['case', 'Case'],
  ['total', 'Average'],
  ['trend', 'Trend'],
  ['best', 'Best'],
  ['speed', 'Turns/s'],
  ['memory', 'From memory'],
  ['attempts', 'Attempts'],
  ['due', 'Next review'],
];
/** These start with the smallest value, all others with the largest. */
const RISING: Column[] = ['case', 'due', 'memory', 'best', 'speed'];

interface Sorting {
  by: Column;
  down: boolean;
}

const sorting = signal<Sorting>({ by: 'total', down: true });
const sortBy = (by: Column) => void (sorting.value = { by, down: sorting.value.by === by ? !sorting.value.down : !RISING.includes(by) });

interface CaseRow {
  item: AlgCase;
  attempts: Attempt[];
  next: string | null;
  values: Record<Column, number | null>;
}

const ORDER = new Map(SETS.flatMap((set) => set.cases).map((item, i) => [item.id, i]));

function rowsOf(list: Attempt[], { by, down }: Sorting): CaseRow[] {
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
  return rows.sort((a, b) => (value(a) === value(b) ? a.values.case! - b.values.case! : (value(a) < value(b) ? -1 : 1) * (down ? -1 : 1)));
}

const SORTS: [string, Column, boolean][] = [
  ['Slowest first', 'total', true],
  ['Fastest first', 'total', false],
  ['Most improved', 'trend', false],
  ['Most missed', 'memory', false],
  ['Most trained', 'attempts', true],
  ['Order of the set', 'case', false],
];

function SortPicker() {
  const { by, down } = sorting.value;
  const now = SORTS.find(([, column, isDown]) => column === by && isDown === down)?.[0] ?? COLUMNS.find(([id]) => id === by)![1];
  const names = SORTS.map(([name]) => name);
  return (
    <Picker
      label="Order"
      value={now}
      options={(names.includes(now) ? names : [...names, now]).map((name) => [name, name])}
      onChange={(name) => {
        const [, column, isDown] = SORTS.find(([other]) => other === name)!;
        sorting.value = { by: column, down: isDown };
      }}
    />
  );
}

const SHOWN = 6;
const FIRST = 5;

function TrainFirst({ rows, class: className }: { rows: CaseRow[]; class?: string }) {
  if (rows.length <= FIRST) return null;
  return (
    <button type="button" class={className} onClick={() => trainCases(rows.slice(0, FIRST).map(({ item }) => item.id), `First ${FIRST} of your list`)}>
      Train the first {FIRST}
    </button>
  );
}

const AboutNumbers = () => <p class="muted">Averages are of the last {RECENT} attempts from memory. The trend compares newer with older ones.</p>;

/** The algorithms that need practice the most, or whatever comes first in the chosen order. */
function Slowest({ list }: { list: Attempt[] }) {
  const rows = rowsOf(list, sorting.value);
  return (
    <section class="panel">
      <header>
        <h2>Your algorithms</h2>
        <div class="tools">
          <SortPicker />
          <TrainFirst rows={rows} />
        </div>
      </header>
      <div class="table-scroll">
        <table class="numbers case-table">
          <thead>
            <tr>
              <th scope="col">Case</th>
              <th scope="col">Average</th>
              <th scope="col">Trend</th>
              <th scope="col" class="on-wide">
                Best
              </th>
              <th scope="col" class="on-wide">
                Attempts
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, SHOWN).map(({ item, attempts: tries, values }) => (
              <tr key={item.id}>
                <th scope="row">
                  <CaseLink item={item} />
                </th>
                <td>
                  <b>{formatTime(values.total)}</b>
                </td>
                <td>{values.trend === null ? '-' : <Trend attempts={tries} />}</td>
                <td class="on-wide">{formatTime(values.best)}</td>
                <td class="on-wide">{values.attempts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > SHOWN && (
        <a class="show-all" href="#progress/algorithms/all">
          All {rows.length} cases
          <Icon name="open" />
        </a>
      )}
      <AboutNumbers />
    </section>
  );
}

/** Every trained algorithm with all its numbers and a small curve. */
export function AllAlgorithmsPage() {
  const list = shown.value;
  const rows = rowsOf(list, sorting.value);
  const { by, down } = sorting.value;
  return (
    <main class="page">
      <PageHead
        end={
          <div class="tools">
            <Filters />
            <TrainFirst rows={rows} class="primary" />
          </div>
        }
      />
      <WhoseResults />
      {rows.length === 0 ? (
        <NoTraining />
      ) : (
        <section class="panel">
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
                  <th scope="col">Curve</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ item, attempts: tries, next, values }) => {
                  const times = fromMemory(tries).slice(-24).map(attemptTime);
                  return (
                    <tr key={item.id}>
                      <th scope="row">
                        <CaseLink item={item} />
                      </th>
                      <td>
                        <b>{formatTime(values.total)}</b>
                      </td>
                      <td>{values.trend === null ? '-' : <Trend attempts={tries} />}</td>
                      <td>{formatTime(values.best)}</td>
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
          <AboutNumbers />
        </section>
      )}
    </main>
  );
}

// Charts

type ChartId = 'time' | 'speed' | 'memory' | 'layers';
const chosenChart = signal<ChartId>('time');

const speedOf = ({ turns, execution }: Attempt) => (execution ? turns / (execution / 1000) : 0);
const showSpeed = (value: number | null) => value?.toFixed(1) ?? '-';

/** What the training brings, one number at a time. */
function OverTime({ list }: { list: Attempt[] }) {
  const solved = fromMemory(list);
  const size = windowFor(solved.length);
  const tests = list.filter(isTest);
  const latest = tests.slice(-RECENT);
  // A set can't filter single cases here, or a whole last layer would lose its OLL or PLL.
  const set = chosenSet.value;
  const layers = layersOf(inRange(attempts.value)).filter((layer) => set === 'all' || layer.attempts.some(({ caseId }) => caseById(caseId)!.set === set));
  const lately = (read: (attempt: Attempt) => number) => rollingMean(solved.map(read), size).at(-1) ?? null;
  const options: { id: ChartId; name: string; now: string }[] = [
    ...(solved.length > 1
      ? ([
          { id: 'time', name: 'Time per case', now: formatTime(lately(attemptTime)) },
          { id: 'speed', name: 'Turns per second', now: showSpeed(lately(speedOf)) },
        ] as const)
      : []),
    ...(tests.length ? ([{ id: 'memory', name: 'From memory', now: percent(fromMemory(latest).length, latest.length) }] as const) : []),
    ...(layers.length ? ([{ id: 'layers', name: 'Whole last layers', now: formatTime(cleanTimes(layers).lately) }] as const) : []),
  ];
  if (options.length === 0) return null;
  const id = options.some((option) => option.id === chosenChart.value) ? chosenChart.value : options[0].id;
  const tabs = <ChartTabs label="What to show" value={id} options={options} onChange={(value) => void (chosenChart.value = value)} />;
  if (id === 'layers') return <LastLayers layers={layers} tabs={tabs} />;
  if (id === 'memory') return <FromMemory list={tests} tabs={tabs} />;
  const [title, read, show, end] = id === 'time' ? (['Time per case', attemptTime, formatTime, shortTime] as const) : (['Turns per second', speedOf, showSpeed, showSpeed] as const);
  const line = rollingMean(solved.map(read), size);
  const name = meanName(solved.length, size);
  return (
    <ChartCard
      key={id}
      title={title}
      tabs={tabs}
      note="Cases solved from memory"
      table={() => ({
        head: ['Date', 'Case', title, capital(name)],
        rows: solved.map((attempt, i) => [formatDate(attempt.date), caseById(attempt.caseId)!.label, show(read(attempt)), show(line[i])]).reverse(),
      })}
    >
      <LineChart
        label={`${title} over ${solved.length} attempts`}
        height={240}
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
}

type Tabs = { tabs: ComponentChildren };

function FromMemory({ list, tabs }: { list: Attempt[] } & Tabs) {
  const periods = byPeriod(list, new Date(clock.value)).map((period) => ({ ...period, solved: fromMemory(period.items).length }));
  const { isWeek } = periods[0];
  return (
    <ChartCard
      key="memory"
      title="Solved from memory"
      tabs={tabs}
      note={`Per ${isWeek ? 'week' : 'day'}`}
      table={() => ({
        head: [isWeek ? 'Week' : 'Day', 'Attempts', 'From memory', 'Share'],
        rows: periods.map((period) => [periodName(period), period.items.length, period.solved, percent(period.solved, period.items.length)]).reverse(),
      })}
    >
      <BarChart
        label="Share of cases solved from memory"
        start={latestPeriod(periods)}
        height={240}
        max={100}
        format={(value) => `${Math.round(value)}%`}
        bars={periods.map((period) => ({
          label: shortDate(period.start),
          value: period.items.length ? (period.solved / period.items.length) * 100 : 0,
          reading: period.items.length
            ? { value: percent(period.solved, period.items.length), name: `from memory, ${periodInText(period)}`, detail: `${period.solved} of ${count(period.items.length, 'attempt')}` }
            : { value: '0', name: `attempts, ${periodInText(period)}` },
        }))}
      />
    </ChartCard>
  );
}

const chosenKind = signal<LayerKind | null>(null);

/** Whole last layers, OLL and PLL in one go. */
function LastLayers({ layers, tabs }: { layers: Layer[] } & Tabs) {
  const kinds = (['two', 'full'] as const).filter((kind) => layers.some((layer) => kindOf(layer.attempts) === kind));
  const wanted = chosenKind.value ?? settings.value.layer;
  const kind = kinds.includes(wanted) ? wanted : kinds[0];
  const list = layers.filter((layer) => kindOf(layer.attempts) === kind);
  const { best, lately, count: clean } = cleanTimes(list);
  return (
    <>
      <LayerChart
        key="layers"
        layers={list.slice(-200)}
        title={`Whole last layers, ${LAYER_NAMES[kind]}`}
        tabs={tabs}
        end={kinds.length > 1 && <Choice label="Algorithms" value={kind} options={[['two', '2-look'], ['full', 'Full']]} onChange={(value) => void (chosenKind.value = value)} />}
      />
      <section class="panel">
        <Figures
          list={[
            { name: 'Best last layer', value: formatTime(best) },
            { name: 'Lately', value: formatTime(lately), note: clean > 1 ? `average of ${Math.min(RECENT, clean)} from memory` : undefined },
            { name: 'Last layers solved', value: list.length, note: `${clean} fully from memory` },
          ]}
        />
      </section>
    </>
  );
}

// Sessions

const SESSIONS = 30;
/** The attempts of the session whose report is open */
const reported = signal<Set<string>>(new Set());

function openReport(session: Session): void {
  reported.value = new Set(session.attempts.map(({ id }) => id));
  goTo('progress/algorithms/sessions/report');
}

/** Past trainings and reviews. Each opens with the same report as right after it. */
export function SessionsPage() {
  const list = shown.value;
  const [most, setMost] = useState(SESSIONS);
  const all = useMemo(() => sessionsOf(list), [list]);
  return (
    <main class="page">
      <PageHead
        title={NAMES['progress/algorithms/sessions']}
        end={
          <div class="tools">
            <Filters />
          </div>
        }
      />
      <WhoseResults />
      {all.length === 0 ? (
        <NoTraining />
      ) : (
        <section class="panel">
          <div class="table-scroll">
            <table class="numbers sessions-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Session</th>
                  <th scope="col">Average</th>
                  <th scope="col">Attempts</th>
                  <th scope="col">From memory</th>
                  <th scope="col">Solving time</th>
                </tr>
              </thead>
              <tbody>
                {all
                  .slice(-most)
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
                        <td>
                          <b>{formatTime(meanOf(tests.length ? solved : session.attempts))}</b>
                        </td>
                        <td>{session.attempts.length}</td>
                        <td>{percent(solved.length, tests.length)}</td>
                        <td>{practiceTime(clockTime(session.attempts))}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          {all.length > most && (
            <button type="button" onClick={() => setMost(most + 50)}>
              Show more
            </button>
          )}
        </section>
      )}
    </main>
  );
}

export function SessionReportPage() {
  const open = reported.value;
  const session = open.size > 0 && sessionsOf(attempts.value).find((item) => item.attempts.some(({ id }) => open.has(id)));
  // All of its attempts are gone, or somebody typed the address.
  if (!session) return <SessionsPage />;
  const ids = [...new Set(session.attempts.map(({ caseId }) => caseId))];
  const isLayers = session.attempts.some(({ layer }) => layer);
  const title = ids.length === 1 || session.mode === 'review' ? undefined : sessionTitle(session);
  return (
    <SessionReport
      session={session}
      title={sessionTitle(session)}
      actions={
        <button type="button" class="primary" onClick={() => (isLayers ? trainLayers(kindOf(session.attempts)) : trainCases(ids, title))}>
          Train {isLayers ? 'last layers again' : ids.length === 1 ? 'this case' : `these ${ids.length} cases`}
        </button>
      }
    />
  );
}
