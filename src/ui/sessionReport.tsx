import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { caseById, setById } from '../algs/library';
import { attemptsByCase } from '../data/cases';
import type { Attempt } from '../data/records';
import { attempts } from '../data/store';
import { meanValue } from '../timer/progress';
import { formatTime } from '../timer/stats';
import { attemptTime, bestOf, bestsIn, clockTime, isFromMemory, isMissed, isTest, turnSpeed } from '../train/insights';
import { groupsOf, kindOf, layersOf, type Layer } from '../train/layer';
import { nextToTrain, reportOn, type CaseResult, type Session, type SessionReport as Report } from '../train/sessions';
import { LayerList } from './attemptList';
import { Difference } from './breakdown';
import { CaseLink, CasePicture } from './casePicture';
import { ChartCard, Sparkline, StackChart } from './charts';
import { bestLayers, LAYER_NAMES, trainCases } from './drill';
import { OUTCOMES } from './insights';
import { usualBefore } from './layers';
import { Figures, PageHead } from './pageParts';
import { axisTime, count, describeChange, formatDate, isSameDay, percent, period, practiceTime, shortDate, timeOfDay } from './text';
import { showCase } from './windows';

/** What a session was about. Sessions have no name of their own, so their cases tell. */
export function sessionTitle({ mode, attempts: list }: Session): string {
  if (mode === 'review') return 'Review';
  const items = [...new Set(list.map(({ caseId }) => caseId))].map((id) => caseById(id)!);
  const sets = [...new Set(items.map((item) => item.set))];
  if (list.some(({ layer }) => layer)) return LAYER_NAMES[kindOf(list)];
  if (items.length === 1) return items[0].label;
  return sets.length === 1 ? `${setById(sets[0]).name}, ${items.length} cases` : `${items.length} cases`;
}

/** Everything about a training or review that is over. */
export function SessionReport({ session, title, actions }: { session: Session; title: string; actions: ComponentChildren }) {
  const all = attempts.value;
  const report = useMemo(() => reportOn(session, all), [session.attempts.length, all]);
  const { attempts: list } = session;
  const layers = layersOf(list);
  const isLayers = list.some(({ layer }) => layer);
  const [first, last] = [list[0], list.at(-1)!];
  return (
    <main class="page summary">
      <PageHead title={title}>
        {period(first.date, last.date)}, {isLayers ? count(groupsOf(list).length, 'last layer') : `${count(list.length, 'attempt')} at ${count(report.cases.length, 'case')}`}
        {list.some((attempt) => attempt.onScreen) && (list.every((attempt) => attempt.onScreen) ? ', on screen only' : ', partly on screen only')}
      </PageHead>
      <div class="actions start">{actions}</div>
      <SessionFigures report={report} list={list} layers={layers} />
      {isLayers ? (
        <section class="panel">
          <h2>Each last layer</h2>
          <LayerList list={list} isOpen={layers.length === 1} />
        </section>
      ) : (
        <AttemptChart list={list} report={report} />
      )}
      {layers.length > 1 && <LayerChart layers={layers} />}
      <div class="columns">
        <NewBests cases={report.cases} />
        <NextSteps report={report} />
      </div>
      <CaseResults cases={report.cases} />
      {!isLayers && <AttemptTable list={list} />}
    </main>
  );
}

function SessionFigures({ report, list, layers }: { report: Report; list: Attempt[]; layers: Layer[] }) {
  const { tests, solved, time, change, practice, cases } = report;
  // With the algorithms on screen, nothing is from memory, but the times still tell something.
  const timed = tests.length ? solved : list;
  const bests = cases.filter((result) => result.isNewBest).length;
  const speed = turnSpeed(timed);
  return (
    <section class="panel">
      <Figures
        list={[
          ...(layers.length ? layerFigures(layers) : []),
          { name: 'From memory', value: percent(solved.length, tests.length), note: tests.length ? `${solved.length} of ${count(tests.length, 'attempt')}` : 'the algorithms were on screen' },
          ...(layers.length ? [] : [averageFigure(time, change)]),
          {
            name: 'Turns/s',
            value: speed === null ? '-' : speed.toFixed(1),
            note: timed.length ? `${Number((timed.reduce((sum, { turns }) => sum + turns, 0) / timed.length).toFixed(1))} turns on average` : undefined,
          },
          ...(layers.length ? [] : [{ name: 'New best times', value: bests, note: bests ? `in ${count(bests, 'case')}` : undefined }]),
          {
            name: 'Solving time',
            value: practiceTime(practice),
            note: list.length > cases.length ? `${(list.length / cases.length).toFixed(1).replace('.0', '')} attempts per case` : undefined,
          },
        ]}
      />
    </section>
  );
}

/** @param change by how many milliseconds it was slower than usual. Null if nothing is known about that. */
function averageFigure(time: number | null, change: number | null) {
  const text = change === null ? null : describeChange(change);
  return {
    name: 'Average time',
    value: formatTime(time),
    tone: text ? (change! < 0 ? ('good' as const) : ('bad' as const)) : undefined,
    note: change === null ? 'nothing to compare with yet' : text ? `${change < 0 ? '▼' : '▲'} ${text} than usual` : 'as fast as usual',
  };
}

/** What counts are whole last layers, not their cases. */
function layerFigures(layers: Layer[]) {
  const clean = layers.filter(({ isClean }) => isClean);
  // Without one from memory, the others still tell something.
  const times = (clean.length ? clean : layers).map(({ time }) => time);
  const [average, usual] = [meanValue(times), clean.length ? usualBefore(layers[0]) : null];
  return [
    { name: 'Last layers', value: layers.length, note: clean.length === layers.length ? 'all from memory' : `${clean.length || 'none'} from memory` },
    { name: 'Best', value: formatTime(Math.min(...times)) },
    averageFigure(average, usual === null ? null : average - usual),
  ];
}

/** Which attempts beat every time from before the session, and each other. */
function newBests(cases: CaseResult[]): Set<string> {
  return new Set(
    cases.flatMap(({ attempts: own, bestBefore }) => {
      if (!bestBefore) return [];
      const timeline = [bestBefore, ...own];
      return bestsIn(timeline)
        .slice(1) // the best from before
        .map((i) => timeline[i].id);
    }),
  );
}

function AttemptChart({ list, report }: { list: Attempt[]; report: Report }) {
  const bests = newBests(report.cases);
  const hasMissed = list.some(isMissed);
  return (
    <ChartCard
      title="Every attempt"
      note={list.length > 1 ? 'From the first to the last, one column each' : undefined}
      table={() => ({
        head: ['Attempt', 'Case', 'Time', 'Turns', 'Result'],
        rows: list.map((attempt, i) => [
          i + 1,
          caseById(attempt.caseId)!.label,
          formatTime(attemptTime(attempt)),
          attempt.turns,
          bests.has(attempt.id) ? 'New best' : OUTCOMES[attempt.outcome],
        ]),
      })}
      legend={
        <>
          {bests.size > 0 && (
            <span>
              <Mark name="best" /> New best
            </span>
          )}
          {hasMissed && (
            <span>
              <Mark name="missed" /> Missed
            </span>
          )}
        </>
      }
    >
      <StackChart
        label={`Times of ${count(list.length, 'attempt')}`}
        parts={['time']}
        format={axisTime}
        axisLabel={(i) => timeOfDay(list[i].date)}
        stacks={list.map((attempt) => ({
          values: [attemptTime(attempt)],
          mark: bests.has(attempt.id) ? 'best' : isMissed(attempt) ? 'missed' : undefined,
          tooltip: {
            title: caseById(attempt.caseId)!.label,
            rows: [
              { name: bests.has(attempt.id) ? 'new best' : OUTCOMES[attempt.outcome].toLowerCase(), value: formatTime(attemptTime(attempt)) },
              { name: 'turns', value: String(attempt.turns) },
            ],
          },
        }))}
      />
    </ChartCard>
  );
}

/** The signs of the chart for its legend. */
function Mark({ name }: { name: 'best' | 'missed' }) {
  return (
    <svg class={`mark ${name}`} viewBox="-6 -6 12 12" width="12" height="12" aria-hidden="true">
      <path d={name === 'best' ? 'M0 -5L1.5 -1.7 5 -1.5 2.3 .8 3.2 4.4 0 2.4 -3.2 4.4 -2.3 .8 -5 -1.5 -1.5 -1.7z' : 'M-3 -3L3 3M3 -3L-3 3'} />
    </svg>
  );
}

const isOll = ({ caseId }: Attempt) => caseById(caseId)!.set.startsWith('oll');

/** OLL and PLL of whole last layers, one column each. */
export function LayerChart({ layers, title = 'Whole last layers', tabs, end }: { layers: Layer[]; title?: string; tabs?: ComponentChildren; end?: ComponentChildren }) {
  const times = layers.map((layer) => {
    const oll = clockTime(layer.attempts.filter(isOll));
    return { oll, pll: layer.time - oll };
  });
  const bests = layers.map(({ id }) => bestLayers.value.has(id));
  const isOneDay = isSameDay(layers[0].date, layers.at(-1)!.date);
  return (
    <ChartCard
      title={title}
      tabs={tabs}
      end={end}
      note="From the first turn to the solved cube"
      table={() => ({
        head: ['Date', 'OLL', 'PLL', 'Together', 'Cases'],
        rows: layers
          .map((layer, i) => [formatDate(layer.date), formatTime(times[i].oll), formatTime(times[i].pll), formatTime(layer.time), layer.attempts.map(({ caseId }) => caseById(caseId)!.label).join(', ')])
          .reverse(),
      })}
      legend={
        <>
          <span>
            <i class="key oll" /> OLL
          </span>
          <span>
            <i class="key pll" /> PLL and the last turn
          </span>
          {bests.includes(true) && (
            <span>
              <Mark name="best" /> New best
            </span>
          )}
          {layers.some(({ isClean }) => !isClean) && (
            <span>
              <Mark name="missed" /> Not all from memory
            </span>
          )}
        </>
      }
    >
      <StackChart
        label={`Times of ${count(layers.length, 'last layer')}`}
        parts={['oll', 'pll']}
        format={axisTime}
        axisLabel={(i) => (isOneDay ? timeOfDay : shortDate)(layers[i].date)}
        stacks={layers.map((layer, i) => ({
          values: [times[i].oll, times[i].pll],
          mark: bests[i] ? 'best' : layer.isClean ? undefined : 'missed',
          tooltip: {
            title: layer.attempts.map(({ caseId }) => caseById(caseId)!.name).join(', '),
            rows: [
              { name: bests[i] ? 'new best' : 'together', value: formatTime(layer.time) },
              { name: 'OLL', value: formatTime(times[i].oll), mark: 'oll' },
              { name: 'PLL', value: formatTime(times[i].pll), mark: 'pll' },
            ],
          },
        }))}
      />
    </ChartCard>
  );
}

function NewBests({ cases }: { cases: CaseResult[] }) {
  const gain = ({ best, bestBefore }: CaseResult) => attemptTime(bestBefore!) - attemptTime(best!);
  const bests = cases.filter((result) => result.isNewBest).sort((a, b) => gain(b) - gain(a));
  const firsts = cases.filter((result) => result.best && !result.bestBefore);
  const [shown, setShown] = useState(6);
  return (
    <section class="panel">
      <h2>New best times</h2>
      {bests.length === 0 && (
        <p class="muted">
          {firsts.length ? `First times from memory for ${count(firsts.length, 'case')}. Next time you can beat them.` : 'None this time.'}
        </p>
      )}
      <ul class="bests">
        {bests.slice(0, shown).map((result) => (
          <li key={result.caseId}>
            <CaseLink item={caseById(result.caseId)!} />
            <span>
              <s>{formatTime(attemptTime(result.bestBefore!))}</s>
              <b>{formatTime(attemptTime(result.best!))}</b>
            </span>
          </li>
        ))}
      </ul>
      {bests.length > shown && (
        <button type="button" onClick={() => setShown(bests.length)}>
          Show all {bests.length}
        </button>
      )}
    </section>
  );
}

function NextSteps({ report }: { report: Report }) {
  const { missed, slower, slowest } = nextToTrain(report);
  const steps: [string, string, string[]][] = [
    ['Missed', 'Missed cases', missed],
    ['Slower than usual', 'Slower than usual', slower],
    ['Longest times', 'Slowest cases', slowest],
  ];
  const useful = steps.filter(([, , ids]) => ids.length > 0);
  return (
    <section class="panel">
      <h2>Train next</h2>
      {useful.length === 0 && <p class="muted">Nothing stands out. Go on with other cases.</p>}
      <ul class="next-steps">
        {useful.map(([name, title, ids]) => (
          <li key={name}>
            <span>
              <b>{name}</b>
              <span class="case-row">
                {ids.slice(0, 5).map((id) => (
                  <button type="button" key={id} class="picture-button" aria-label={caseById(id)!.label} title={caseById(id)!.label} onClick={() => showCase(id)}>
                    <CasePicture item={caseById(id)!} size={40} />
                  </button>
                ))}
                {ids.length > 5 && <small class="muted">and {ids.length - 5} more</small>}
              </span>
            </span>
            <button type="button" onClick={() => trainCases(ids, ids.length === 1 ? undefined : title)}>
              Train {ids.length === 1 ? 'it' : `these ${ids.length}`}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CaseResults({ cases }: { cases: CaseResult[] }) {
  const sorted = [...cases].sort((a, b) => b.missed - a.missed || (b.time ?? 0) - (a.time ?? 0));
  return (
    <section class="panel">
      <h2>Case by case</h2>
      <div class="table-scroll">
        <table class="numbers case-table">
          <thead>
            <tr>
              <th scope="col">Case</th>
              <th scope="col">
                <span class="on-wide">From memory</span>
                <span class="on-narrow">Memory</span>
              </th>
              <th scope="col">Average</th>
              <th scope="col">
                <span class="on-wide">Before</span>
                <span class="on-narrow">Change</span>
              </th>
              <th scope="col" class="on-wide">
                Best now
              </th>
              <th scope="col" class="on-wide">
                Best ever
              </th>
              <th scope="col" class="on-wide">
                All times
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((result) => {
              const { caseId, attempts: own, missed, time, usual, best, isNewBest } = result;
              const tests = own.filter(isTest).length;
              const ever = bestOf(attemptsByCase.value.get(caseId) ?? []);
              const isStillBest = isNewBest && ever?.id === best?.id;
              const times = (attemptsByCase.value.get(caseId) ?? []).filter(isFromMemory).slice(-24).map(attemptTime);
              return (
                <tr key={caseId}>
                  <th scope="row">
                    <CaseLink item={caseById(caseId)!} />
                  </th>
                  <td class={missed ? 'bad' : ''}>{tests ? `${tests - missed} of ${tests}` : '-'}</td>
                  <td>
                    <b>{formatTime(time)}</b>
                  </td>
                  <td>
                    <span class={usual === null ? '' : 'on-wide'}>{usual === null ? '-' : formatTime(usual)}</span>
                    {usual !== null && time !== null && <Difference time={time} usual={usual} />}
                  </td>
                  <td class="on-wide">{best ? formatTime(attemptTime(best)) : '-'}</td>
                  <td class={`on-wide ${isStillBest ? 'good' : ''}`}>
                    {ever ? formatTime(attemptTime(ever)) : '-'}
                    {isStillBest && <span class="difference good">new</span>}
                  </td>
                  <td class="on-wide">
                    <Sparkline values={times} best={times.indexOf(Math.min(...times))} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const PAGE = 20;

/** Every attempt in numbers. */
export function AttemptTable({ list, showsCase = true }: { list: Attempt[]; showsCase?: boolean }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <section class={showsCase ? 'panel' : ''}>
      {showsCase && <h2>All attempts</h2>}
      <div class="table-scroll">
        <table class="numbers attempts-table">
          <thead>
            <tr>
              <th scope="col">{showsCase ? 'Case' : 'Date'}</th>
              <th scope="col">Time</th>
              <th scope="col" class="on-wide">
                Turns
              </th>
              <th scope="col">Result</th>
              {showsCase && <th scope="col">When</th>}
            </tr>
          </thead>
          <tbody>
            {list
              .slice(-shown)
              .reverse()
              .map((attempt) => (
                <tr key={attempt.id}>
                  <th scope="row">{showsCase ? caseById(attempt.caseId)!.label : formatDate(attempt.date)}</th>
                  <td>
                    <b>{formatTime(attemptTime(attempt))}</b>
                  </td>
                  <td class="on-wide">{attempt.turns}</td>
                  <td class={isMissed(attempt) ? 'bad' : ''}>{OUTCOMES[attempt.outcome]}</td>
                  {showsCase && <td>{timeOfDay(attempt.date)}</td>}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {list.length > shown && (
        <button type="button" onClick={() => setShown(shown + 100)}>
          Show more
        </button>
      )}
    </section>
  );
}
