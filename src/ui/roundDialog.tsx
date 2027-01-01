import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import { caseById } from '../algs/library';
import type { GameRound, RushSet, RushTry } from '../data/records';
import { games } from '../data/store';
import { bestScore, rushRounds } from '../game/pace';
import { averagesOf, hardest, isRow, partsOf, sharesOf, streaksOf, timeOf, timePerCase, usualTimes, type Averages, type Share } from '../game/report';
import { BONUS } from '../game/rush';
import { Difference } from './breakdown';
import { CasePicture } from './casePicture';
import { trainCases } from './drill';
import { Choice, Dialog, StepButton } from './parts';
import { count, formatDate, inSeconds, percent } from './text';
import { showCase, shownRound } from './windows';

const SET_NAMES: Record<RushSet, string> = {
  two: '2-look OLL and PLL',
  'two-oll': '2-look OLL',
  'two-pll': '2-look PLL',
  full: 'full OLL and PLL',
  'full-oll': 'full OLL',
  'full-pll': 'full PLL',
  f2l: 'F2L',
};

const TRAIN = 3;

/** Everything about one round of Case Rush. */
export function RoundDialog() {
  const all = games.value;
  const round = all.find(({ id, rush }) => rush && id === shownRound.value);
  // The dialog stays open from round to round, so the focus stays on the button.
  useLayoutEffect(() => document.querySelector('.round-dialog .dialog-body')?.scrollTo(0, 0), [round]);
  if (!round) return null;
  const { set, known, tries } = round.rush!;
  const rounds = rushRounds(all, set, !!known);
  const at = rounds.indexOf(round);
  const others = rounds.filter((other) => other !== round);
  const best = bestScore(others);
  const ids = tries ? hardest(tries, TRAIN) : [];
  // The last case may have gone on for a moment after the time was up.
  const seconds = tries ? tries.reduce((sum, item) => sum + timeOf(item), 0) : round.time;
  return (
    <Dialog
      class="wide round-dialog"
      title={count(round.score, 'case')}
      about={
        <>
          {formatDate(round.date)} · {SET_NAMES[set]}
          {known && ', only cases you know'} · {Math.round(seconds / 1000)} seconds
          {best !== null && round.score > best && ' · Your best round'}
        </>
      }
      onClose={() => void (shownRound.value = '')}
      footer={
        <>
          <StepButton to="before" label="Previous round" isEnd={at === 0} onClick={() => void (shownRound.value = rounds[at - 1].id)} />
          <StepButton to="after" label="Next round" isEnd={at === rounds.length - 1} onClick={() => void (shownRound.value = rounds[at + 1].id)} />
          {ids.length > 0 && (
            <button type="button" class="primary push" onClick={() => trainCases(ids, 'Slowest in Case Rush')}>
              {ids.length === 1 ? 'Train this case' : `Train the slowest ${ids.length}`}
            </button>
          )}
        </>
      }
    >
      <Figures round={round} others={others} averages={tries ? averagesOf(tries) : null} />
      {tries ? (
        <>
          <Shares tries={tries} />
          <Tries key={round.id} tries={tries} usual={usualTimes(others)} />
        </>
      ) : (
        <p class="muted">Older round: only averages were saved.</p>
      )}
    </Dialog>
  );
}

function Figure({ name, value, children }: { name: string; value: string | number; children?: ComponentChildren }) {
  return (
    <div>
      <span>{name}</span>
      <b>{value}</b>
      {children}
    </div>
  );
}

function Figures({ round, others, averages }: { round: GameRound; others: GameRound[]; averages: Averages | null }) {
  const { streak, mistakes, rush } = round;
  const time = timePerCase(round);
  const solved = others.reduce((sum, { score }) => sum + score, 0);
  const missed = rush!.missed.length;
  return (
    <div class="figures round-figures">
      <Figure name="Time per case" value={inSeconds(time)}>
        {solved > 0 && (
          <span title="Compared with your other rounds">
            <Difference time={time} usual={others.reduce((sum, other) => sum + timePerCase(other) * other.score, 0) / solved} />
          </span>
        )}
      </Figure>
      {averages && (
        <>
          <Figure name="To find it" value={inSeconds(averages.recognition)} />
          <Figure name="To turn it" value={inSeconds(averages.execution)}>
            <small>{averages.turnsPerSecond.toFixed(1)} turns per second</small>
          </Figure>
        </>
      )}
      <Figure name="Longest streak" value={streak} />
      <Figure name="Wrong tries" value={mistakes} />
      <Figure name="Skipped or helped" value={missed} />
    </div>
  );
}

const SHARE_NAMES: Record<Share, string> = {
  recognition: 'Finding the case',
  execution: 'Turning',
  mistakes: 'Wrong tries',
  missed: 'Skipped or helped',
  open: 'Last case, not finished',
};

function Shares({ tries }: { tries: RushTry[] }) {
  const shares = sharesOf(tries);
  const total = shares.reduce((sum, [, time]) => sum + time, 0);
  const solved = tries.filter(({ outcome }) => outcome === 'solved');
  const slowest = (part: 'recognition' | 'execution') => {
    const item = solved.reduce((a, b) => (b[part] > a[part] ? b : a));
    return `${caseById(item.caseId)!.label} (${inSeconds(item[part])})`;
  };
  return (
    <section>
      <h3>Where the time went</h3>
      <div class="step-bar share-bar" aria-hidden="true">
        {shares.map(([share, time]) => (
          <span key={share} data-share={share} style={{ flexGrow: time }} />
        ))}
      </div>
      <ul class="shares">
        {shares.map(([share, time]) => (
          <li key={share} data-share={share}>
            <i class="swatch" />
            {SHARE_NAMES[share]}
            <b>{inSeconds(time)}</b>
            <small>{percent(time, total)}</small>
          </li>
        ))}
      </ul>
      {solved.length > 1 && (
        <p class="muted">
          Hardest to find: {slowest('recognition')}. Hardest to turn: {slowest('execution')}.
        </p>
      )}
    </section>
  );
}

const ORDERS = { time: 'In order', slowest: 'Slowest first' };
type Order = keyof typeof ORDERS;

/** What else there is to say about a case than how long it took. */
function noteOf({ outcome, mistakes }: RushTry): string {
  const notes = [
    ...(mistakes ? [count(mistakes, 'wrong try')] : []),
    ...(outcome === 'helped' ? ['solved with help'] : outcome === 'skipped' ? ['skipped'] : outcome === 'open' ? ['not finished in time'] : []),
  ];
  return notes.join(', ');
}

function Tries({ tries, usual }: { tries: RushTry[]; usual: Map<string, number> }) {
  const [order, setOrder] = useState<Order>('time');
  const streaks = streaksOf(tries);
  const longest = Math.max(...tries.map(timeOf));
  const usuallyOf = ({ caseId, outcome }: RushTry) => (outcome === 'solved' ? usual.get(caseId) : undefined);
  const rows = tries.map((item, i) => ({ item, number: i + 1, streak: streaks[i] }));
  if (order === 'slowest') rows.sort((a, b) => timeOf(b.item) - timeOf(a.item));
  return (
    <section>
      <header class="tries-head">
        <h3>Every case</h3>
        <Choice label="Order" value={order} options={Object.entries(ORDERS) as [Order, string][]} onChange={setOrder} />
      </header>
      {tries.some((item) => usuallyOf(item) !== undefined) && <p class="muted">Faster and slower compare a case with your other rounds.</p>}
      <ol class="tries">
        {rows.map(({ item, number, streak }) => {
          const { caseId, outcome } = item;
          const algCase = caseById(caseId)!;
          const note = noteOf(item);
          const usually = usuallyOf(item);
          return (
            <li key={number}>
              <button type="button" onClick={() => showCase(caseId)} title={`Details of ${algCase.label}`}>
                <small class="try-number">{number}</small>
                <CasePicture item={algCase} size={40} />
                <span class="try-name">
                  <b>{algCase.label}</b>
                  {note && <small class={outcome === 'open' ? undefined : 'bad'}>{note}</small>}
                  {isRow(streak) && (
                    <small class="good">
                      {streak} in a row, +{BONUS / 1000}s
                    </small>
                  )}
                </span>
                <span class="step-bar" aria-hidden="true" style={{ width: `${(timeOf(item) / longest) * 100}%` }}>
                  {partsOf(item).map(([share, time]) => time > 0 && <span key={share} data-share={share} style={{ flexGrow: time }} />)}
                </span>
                <span class="try-time">
                  <b>{inSeconds(timeOf(item))}</b>
                  {usually !== undefined && <Difference time={timeOf(item)} usual={usually} />}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
