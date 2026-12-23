import type { Attempt } from '../data/records';
import { attemptTime, bestOf, byCase, clockTime, isFromMemory, isMissed, isTest, meanOf, recentTime } from './insights';

/** Everything that was trained in one go. */
export interface Session {
  id: string;
  mode: Attempt['mode'];
  /** Oldest first. */
  attempts: Attempt[];
}

/** Attempts from before the app noted sessions belong together unless there is a longer break between them. */
const BREAK = 30 * 60_000;

/** Puts attempts into sessions, oldest first. */
export function sessionsOf(attempts: Attempt[]): Session[] {
  const sessions = new Map<string, Session>();
  const open: Partial<Record<Attempt['mode'], { session: Session; until: number }>> = {};
  for (const attempt of attempts) {
    const { mode, session: noted, date } = attempt;
    const time = Date.parse(date);
    const earlier = open[mode];
    const id = noted ?? (earlier && time <= earlier.until ? earlier.session.id : attempt.id);
    let session = sessions.get(id);
    if (!session) sessions.set(id, (session = { id, mode, attempts: [] }));
    session.attempts.push(attempt);
    if (!noted) open[mode] = { session, until: time + BREAK };
  }
  return [...sessions.values()];
}

/** What a session did for one case. */
export interface CaseResult {
  caseId: string;
  attempts: Attempt[];
  missed: number;
  /** Mean time in this session, from memory if there were tests. */
  time: number | null;
  /** Mean time of the latest attempts before the session. Null if either side has no times from memory. */
  usual: number | null;
  /** Best time in this session. */
  best: Attempt | null;
  /** Best time of all before the session. */
  bestBefore: Attempt | null;
  isNewBest: boolean;
}

export interface SessionReport {
  tests: Attempt[];
  solved: Attempt[];
  /** Mean time from memory, or of all attempts if the algorithms were on screen. */
  time: number | null;
  /** How much slower than usual these cases were solved, like for like. Null without earlier times. */
  change: number | null;
  /** Milliseconds on the clock. */
  practice: number;
  /** In the order they first came up. */
  cases: CaseResult[];
}

/** @param all every attempt there is, to compare with the ones before the session */
export function reportOn({ attempts }: Session, all: Attempt[]): SessionReport {
  const start = attempts[0]?.date ?? '';
  const inSession = new Set(attempts.map(({ id }) => id));
  const earlier = byCase(all.filter(({ id, date }) => date < start && !inSession.has(id)));
  const tests = attempts.filter(isTest);
  const solved = tests.filter(isFromMemory);

  const cases = [...byCase(attempts)].map(([caseId, list]): CaseResult => {
    const before = earlier.get(caseId) ?? [];
    const best = bestOf(list);
    const isTested = list.some(isTest);
    const bestBefore = bestOf(before);
    return {
      caseId,
      attempts: list,
      missed: list.filter(isMissed).length,
      time: meanOf(isTested ? list.filter(isFromMemory) : list),
      // With the algorithm on screen, times from memory are no fair comparison.
      usual: isTested ? recentTime(before) : null,
      best,
      bestBefore,
      isNewBest: !!best && !!bestBefore && attemptTime(best) < attemptTime(bestBefore),
    };
  });

  const usual = new Map(cases.map((result) => [result.caseId, result.usual]));
  const changes = solved.flatMap((attempt) => {
    const before = usual.get(attempt.caseId);
    return before == null ? [] : [attemptTime(attempt) - before];
  });
  return {
    tests,
    solved,
    time: meanOf(tests.length ? solved : attempts),
    change: changes.length ? changes.reduce((a, b) => a + b, 0) / changes.length : null,
    practice: clockTime(attempts),
    cases,
  };
}

const MOST = 5;

/** Which cases need practice most, and why. */
export function nextToTrain({ cases }: SessionReport): { missed: string[]; slower: string[]; slowest: string[] } {
  const ids = (list: CaseResult[]) => list.map(({ caseId }) => caseId);
  const timed = cases.filter((result) => result.time !== null);
  return {
    missed: ids(cases.filter((result) => result.missed > 0)),
    slower: ids(
      timed
        .filter(({ time, usual }) => usual !== null && time! > usual * 1.1)
        .sort((a, b) => b.time! / b.usual! - a.time! / a.usual!)
        .slice(0, MOST),
    ),
    // Half of the cases at most, or it would be the same training again.
    slowest: ids([...timed].sort((a, b) => b.time! - a.time!).slice(0, Math.min(MOST, Math.floor(timed.length / 2)))),
  };
}
