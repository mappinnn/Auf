import { Fragment } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import { caseById, setById, solves, type AlgCase } from '../algs/library';
import { formatAlg, NotationError, parseAlg, turnCount } from '../cube/notation';
import { algsOf, attemptsByCase, casesInSolves, chosenAlg } from '../data/cases';
import { isInDeck } from '../data/deck';
import { changeChoice, choices } from '../data/store';
import { meanValue } from '../timer/progress';
import { formatTime } from '../timer/stats';
import { attemptTime, bestOf, isFromMemory, isTest, meanOf, RECENT, turnSpeed } from '../train/insights';
import { CasePicture, groupName } from './casePicture';
import { Tile } from './charts';
import { nextReview, trainCases } from './drill';
import { learnCases } from './lesson';
import { Rank, TimeChart, Trend } from './insights';
import { Dialog, StepButton } from './parts';
import { changeReviews } from './reviews';
import { AttemptTable } from './sessionReport';
import { count, daysAgo, percent } from './text';
import { showCase, shownCase } from './windows';

/** Everything about one algorithm: times, history, and which one to use. */
export function CaseDialog() {
  const item = caseById(shownCase.value);
  // The dialog stays open from case to case, so the focus stays on Next.
  useLayoutEffect(() => document.querySelector('.case-dialog')?.scrollTo(0, 0), [item]);
  if (!item) return null;
  const { cases } = setById(item.set);
  const at = cases.indexOf(item);
  return (
    <Dialog class="wide case-dialog" title={item.label} onClose={() => showCase('')}>
      <Fragment key={item.id}>
        <CaseNumbers item={item} />
        <AlgChoice item={item} />
        <CaseHistory item={item} />
      </Fragment>
      <footer>
        <StepButton isEnd={at === 0} onClick={() => showCase(cases[at - 1].id)}>
          Previous
        </StepButton>
        <StepButton isEnd={at === cases.length - 1} onClick={() => showCase(cases[at + 1].id)}>
          Next
        </StepButton>
        <button
          type="button"
          class="push"
          title="A few turns at a time, until the whole algorithm works from memory"
          onClick={() => learnCases([item.id])}
        >
          Learn in parts
        </button>
        <button type="button" class="primary" onClick={() => trainCases([item.id])}>
          Train this case
        </button>
      </footer>
    </Dialog>
  );
}

function CaseNumbers({ item }: { item: AlgCase }) {
  const list = attemptsByCase.value.get(item.id) ?? [];
  const solved = list.filter(isFromMemory);
  const recent = solved.slice(-RECENT);
  const tests = list.filter(isTest);
  const best = bestOf(list);
  const seen = casesInSolves.value.get(item.id);
  const speed = turnSpeed(recent);
  const next = nextReview(item);
  const facts: [string, string][] = [
    ['Set', `${setById(item.set).name}, ${groupName(item.group).toLowerCase()}`],
    ['Trained', list.length ? `${count(list.length, 'time')}, last ${daysAgo(list.at(-1)!.date)}` : 'Not yet'],
  ];
  if (seen) {
    const times = seen.map(({ time }) => time);
    facts.push(['In your solves', `${count(seen.length, 'time')}, turned in ${formatTime(meanValue(times))} on average, ${formatTime(Math.min(...times))} at best`]);
  }
  if (next) facts.push(['Next review', next]);

  return (
    <>
      <div class="case-head">
        <CasePicture item={item} size={112} />
        <dl class="facts-list">
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {list.length > 0 && (
        <>
          <div class="tiles inset">
            <Tile label="Best" value={best ? formatTime(attemptTime(best)) : '-'} note={best ? daysAgo(best.date) : 'Not from memory yet'} />
            <Tile label="Average" value={formatTime(meanOf(recent))} note={<Trend attempts={list} />} />
            <Tile label="From memory" value={percent(solved.length, tests.length)} note={tests.length ? `${solved.length} of ${count(tests.length, 'try')}` : 'Always with the algorithm'} />
            <Tile label="Turns per second" value={speed === null ? '-' : speed.toFixed(1)} />
          </div>
          <section>
            <h3>Progress</h3>
            <TimeChart attempts={list} height={200} showsBest />
            {solved.length < list.length && (
              <p class="legend">
                <span>
                  <i class="key open" /> Not from memory, so it doesn't count for the curve
                </span>
              </p>
            )}
          </section>
          <Rank item={item} />
        </>
      )}
    </>
  );
}

function CaseHistory({ item }: { item: AlgCase }) {
  const list = attemptsByCase.value.get(item.id);
  return list ? <AttemptTable list={list} showsCase={false} /> : null;
}

function AlgChoice({ item }: { item: AlgCase }) {
  const choice = choices.value.get(item.id);
  const own = choice?.own ?? [];
  const current = chosenAlg(item);
  return (
    <section>
      <h3>Your algorithm</h3>
      <ul class="algs">
        {algsOf(item).map((alg) => (
          <li key={alg}>
            <label>
              <input type="radio" name="alg" checked={alg === current} onChange={() => void changeChoice(item.id, { alg })} />
              <span class="alg">{alg}</span>
              <small>{count(turnCount(parseAlg(alg)), 'turn')}</small>
            </label>
            {own.includes(alg) && (
              <button
                type="button"
                class="link"
                onClick={() =>
                  void changeChoice(item.id, {
                    own: own.filter((other) => other !== alg),
                    alg: alg === current ? undefined : choice?.alg,
                  })
                }
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <OwnAlgorithm item={item} />
      <label class="check">
        <input type="checkbox" checked={isInDeck(item.id)} onChange={() => changeReviews([item.id], !isInDeck(item.id))} />
        Ask in reviews
      </label>
    </section>
  );
}

/** Brackets only group turns, and spaces only help to read them. */
const bare = (alg: string) => alg.replace(/[()\s]/g, '');

/** Lining up the top comes after the case, so it isn't a part of the algorithm. */
function withoutEnd(alg: string, item: AlgCase): string {
  const moves = parseAlg(alg);
  let { length } = moves;
  while (length > 1 && solves(formatAlg(moves.slice(0, length - 1)), item)) length--;
  return length < moves.length ? formatAlg(moves.slice(0, length)) : alg;
}

function OwnAlgorithm({ item }: { item: AlgCase }) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');

  const add = (event: Event) => {
    event.preventDefault();
    let alg = text.trim().replace(/\s+/g, ' ').replace(/[’‘`´′]/g, "'");
    if (!alg) return;
    try {
      if (!solves(alg, item)) return setProblem("This algorithm doesn't solve the case. Check it turn by turn.");
      alg = withoutEnd(alg, item);
    } catch (error) {
      return setProblem(error instanceof NotationError ? error.message : "This algorithm can't be read.");
    }
    const known = algsOf(item).find((other) => bare(other) === bare(alg));
    if (known) void changeChoice(item.id, { alg: known });
    else void changeChoice(item.id, { alg, own: [...(choices.value.get(item.id)?.own ?? []), alg] });
    setText('');
    setProblem('');
  };

  return (
    <form class="own-alg" onSubmit={add}>
      <label for="own-alg">Add your own</label>
      <div>
        <input
          id="own-alg"
          value={text}
          autocomplete="off"
          spellcheck={false}
          placeholder="R U R' U'"
          aria-describedby="own-alg-problem"
          onInput={(event) => {
            setText(event.currentTarget.value);
            setProblem('');
          }}
        />
        <button type="submit" disabled={!text.trim()}>
          Add
        </button>
      </div>
      <p id="own-alg-problem" class="problem" role="alert">
        {problem}
      </p>
    </form>
  );
}
