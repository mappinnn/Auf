import { setById, type AlgCase } from '../algs/library';
import { attemptsByCase, casesInSolves } from '../data/cases';
import type { Attempt } from '../data/records';
import type { Outcome } from '../train/drill';
import { attemptTime, bestOf, bestsIn, isFromMemory, isTest, meanOf, RECENT, recentTime, trendOf, turnSpeed } from '../train/insights';
import { shortTime } from '../timer/curve';
import { meanName, rollingMean, windowFor } from '../timer/progress';
import { formatTime } from '../timer/stats';
import { CasePicture } from './casePicture';
import { LineChart } from './charts';
import { nextReview } from './drill';
import { count, daysAgo, describeChange, formatDate, shortDate } from './text';

export const OUTCOMES: Record<Outcome, string> = {
  solved: 'From memory',
  detour: 'With a detour',
  helped: 'Not from memory',
  guided: 'Practised',
};

/** Every attempt at a case around the mean. Attempts that weren't from memory are hollow and don't count for it. */
export function TimeChart({ attempts, height, showsBest = false }: { attempts: Attempt[]; height: number; showsBest?: boolean }) {
  const dots = attempts.map((attempt) => (isFromMemory(attempt) ? attemptTime(attempt) : null));
  const known = dots.filter((value) => value !== null).length;
  const size = windowFor(known);
  const line = rollingMean(dots, size);
  const best = bestsIn(attempts).at(-1);
  return (
    <LineChart
      label={`${count(attempts.length, 'attempt')} over time`}
      height={height}
      line={line}
      dots={dots}
      hollow={attempts.map((attempt) => (isFromMemory(attempt) ? null : attemptTime(attempt)))}
      best={showsBest && best !== undefined ? { index: best, text: `Best ${formatTime(dots[best])}` } : undefined}
      end={shortTime}
      axisLabel={(i) => shortDate(attempts[i].date)}
      read={(i, isPointed) => {
        const attempt = attempts[i];
        const time = formatTime(attemptTime(attempt));
        const outcome = OUTCOMES[attempt.outcome].toLowerCase();
        const mark = isFromMemory(attempt) ? 'dot' : 'open';
        const date = isPointed ? formatDate(attempt.date) : '';
        if (line[i] === null) return { value: time, name: outcome, mark, detail: date };
        const name = mark === 'open' ? outcome : isPointed ? 'this try' : 'last try';
        return { value: formatTime(line[i]), name: meanName(known, size), mark: 'line', detail: `${name} ${time}${date && `, ${date}`}`, detailMark: mark };
      }}
    />
  );
}

/** Where a case stands among the others of its set. Null until there are a few to compare with. */
export function rankOf(item: AlgCase): { faster: number; others: number; times: number[]; own: number } | null {
  const own = recentTime(attemptsByCase.value.get(item.id));
  if (own === null) return null;
  const times = setById(item.set).cases.flatMap((other) => {
    const time = other === item ? null : recentTime(attemptsByCase.value.get(other.id));
    return time === null ? [] : [time];
  });
  return times.length >= 3 ? { faster: times.filter((time) => time > own).length, others: times.length, times, own } : null;
}

/** All cases of the set on one line from fast to slow, with this one standing out. */
export function Rank({ item }: { item: AlgCase }) {
  const rank = rankOf(item);
  if (!rank) return null;
  const { faster, others, times, own } = rank;
  const all = [...times, own];
  const low = Math.min(...all);
  const span = Math.max(...all) - low || 1;
  const at = (time: number) => `${((time - low) / span) * 100}%`;
  return (
    <div class="rank">
      <div class="rank-line" aria-hidden="true">
        {times.map((time, i) => (
          <i key={i} style={{ left: at(time) }} />
        ))}
        <b style={{ left: at(own) }} />
      </div>
      <p class="rank-ends" aria-hidden="true">
        <span>{formatTime(low)}</span>
        <span>{formatTime(low + span)}</span>
      </p>
      <p>
        Faster than {faster} of your {others} other {setById(item.set).name} cases
      </p>
    </div>
  );
}

export function Trend({ attempts }: { attempts: Attempt[] }) {
  const trend = trendOf(attempts);
  if (trend === null) return null;
  const text = describeChange(trend);
  if (!text) return <span class="difference">steady</span>;
  return (
    <span class={`difference ${trend < 0 ? 'good' : 'bad'}`}>
      {trend < 0 ? '▼' : '▲'} {text}
    </span>
  );
}

/** What the app knows about a case, next to the cube while training. */
export function CaseInsights({ item, title, isSecret }: { item: AlgCase; title: string; isSecret: boolean }) {
  const attempts = attemptsByCase.value.get(item.id) ?? [];
  const solved = attempts.filter(isFromMemory);
  const best = bestOf(attempts);
  const recent = solved.slice(-RECENT);
  const tests = attempts.filter(isTest).slice(-RECENT);
  const last = attempts.at(-1);
  const seen = casesInSolves.value.get(item.id);
  const next = nextReview(item);
  const speed = turnSpeed(recent);
  const facts: [string, string][] = [];
  if (tests.length) facts.push(['From memory', `${tests.filter(isFromMemory).length} of ${tests.length === RECENT ? `last ${RECENT}` : tests.length}`]);
  if (speed !== null) facts.push(['Turns per second', speed.toFixed(1)]);
  if (seen) facts.push(['Turning in solves', `${formatTime(seen.reduce((sum, { time }) => sum + time, 0) / seen.length)} (${count(seen.length, 'time')})`]);
  if (next) facts.push(['Next review', next]);

  return (
    <section class="insights" aria-label="Your numbers for this case">
      <header>
        {isSecret ? <span class="secret" aria-hidden="true">?</span> : <CasePicture item={item} size={48} />}
        <div>
          <p class="muted">{title}</p>
          <h2>{isSecret ? 'Your numbers for it' : item.label}</h2>
        </div>
      </header>
      {attempts.length === 0 ? (
        <p class="muted">First time. Your best time and your progress show up here.</p>
      ) : (
        <>
          <div class="figures">
            <div>
              <span>Best</span>
              <b>{best ? formatTime(attemptTime(best)) : '-'}</b>
              <small>{best ? daysAgo(best.date) : 'not from memory yet'}</small>
            </div>
            <div>
              <span>Average</span>
              <b>{formatTime(meanOf(recent))}</b>
              <small>{solved.length >= 6 ? <Trend attempts={attempts} /> : recent.length ? `of ${recent.length}` : ''}</small>
            </div>
            <div>
              <span>Last</span>
              <b>{formatTime(attemptTime(last!))}</b>
              <small>{daysAgo(last!.date)}</small>
            </div>
          </div>
          {attempts.length > 1 && <TimeChart attempts={attempts} height={128} />}
          <Rank item={item} />
          {facts.length > 0 && (
            <table class="numbers">
              <tbody>
                {facts.map(([name, value]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
