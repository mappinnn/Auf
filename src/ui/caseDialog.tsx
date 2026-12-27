import { signal } from '@preact/signals';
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
import { nextReview, trainCases } from './drill';
import { learnCases } from './lesson';
import { Rank, TimeChart, Trend } from './insights';
import { Figures } from './pageParts';
import { Choice, Dialog, StepButton, Switch } from './parts';
import { changeReviews } from './reviews';
import { AttemptTable } from './sessionReport';
import { count, daysAgo, percent } from './text';
import { showCase, shownCase } from './windows';

type Tab = 'progress' | 'algorithm' | 'attempts';
/** Stays the same on the way from case to case. */
const tab = signal<Tab>('progress');

/** Everything about one algorithm: times, attempts, and which one to use. */
export function CaseDialog() {
  const item = caseById(shownCase.value);
  // The dialog stays open from case to case, so the focus stays on Next.
  useLayoutEffect(() => document.querySelector('.case-dialog .dialog-body')?.scrollTo(0, 0), [item, tab.value]);
  if (!item) return null;
  const { cases, name } = setById(item.set);
  const at = cases.indexOf(item);
  const next = nextReview(item);
  return (
    <Dialog
      class="wide case-dialog"
      title={item.label}
      picture={<CasePicture item={item} size={76} />}
      about={`${name}, ${groupName(item.group).toLowerCase()}. ${isInDeck(item.id) ? (next ? `Next review ${next}` : 'New in your reviews') : 'Not in your reviews'}`}
      onClose={() => showCase('')}
      footer={
        <>
          <StepButton to="before" label="Previous case" isEnd={at === 0} onClick={() => showCase(cases[at - 1].id)} />
          <StepButton to="after" label="Next case" isEnd={at === cases.length - 1} onClick={() => showCase(cases[at + 1].id)} />
          <button type="button" class="push" title="A few turns at a time, until the whole algorithm works from memory" onClick={() => learnCases([item.id])}>
            Learn in parts
          </button>
          <button type="button" class="primary" onClick={() => trainCases([item.id])}>
            Train
          </button>
        </>
      }
    >
      <Fragment key={item.id}>
        <CaseNumbers item={item} />
        <Choice
          label="About this case"
          value={tab.value}
          options={[['progress', 'Progress'], ['algorithm', 'Algorithm'], ['attempts', 'Attempts']]}
          onChange={(value) => void (tab.value = value)}
        />
        {tab.value === 'progress' ? <CaseProgress item={item} /> : tab.value === 'algorithm' ? <AlgChoice item={item} /> : <CaseHistory item={item} />}
      </Fragment>
    </Dialog>
  );
}

function CaseNumbers({ item }: { item: AlgCase }) {
  const list = attemptsByCase.value.get(item.id) ?? [];
  const solved = list.filter(isFromMemory);
  const recent = solved.slice(-RECENT);
  const tests = list.filter(isTest);
  const best = bestOf(list);
  return (
    <Figures
      list={[
        { name: 'Best', value: best ? formatTime(attemptTime(best)) : '-', note: best ? daysAgo(best.date) : undefined },
        { name: 'Average', value: formatTime(meanOf(recent)), note: <Trend attempts={list} /> },
        { name: 'From memory', value: percent(solved.length, tests.length), note: tests.length ? `${solved.length} of ${tests.length}` : undefined },
        { name: 'Turns/s', value: turnSpeed(recent)?.toFixed(1) ?? '-' },
      ]}
    />
  );
}

function CaseProgress({ item }: { item: AlgCase }) {
  const list = attemptsByCase.value.get(item.id) ?? [];
  const seen = casesInSolves.value.get(item.id)?.map(({ time }) => time);
  return (
    <section>
      {list.length === 0 ? (
        <p class="muted">Your curve starts here once you have trained this case.</p>
      ) : (
        <>
          <TimeChart attempts={list} height={200} showsBest />
          {!list.every(isFromMemory) && (
            <p class="legend">
              <span>
                <i class="key open" /> Not from memory, so it doesn't count for the curve
              </span>
            </p>
          )}
          <Rank item={item} />
          <p class="muted">
            Trained {count(list.length, 'time')}, last {daysAgo(list.at(-1)!.date)}.
          </p>
        </>
      )}
      {seen && (
        <p class="muted">
          {count(seen.length, 'time')} in your solves, turned in {formatTime(meanValue(seen))} on average and {formatTime(Math.min(...seen))} at best.
        </p>
      )}
    </section>
  );
}

function CaseHistory({ item }: { item: AlgCase }) {
  const list = attemptsByCase.value.get(item.id);
  return list ? <AttemptTable list={list} showsCase={false} /> : <p class="muted">Every attempt shows up here, and you can delete one that went wrong.</p>;
}

function AlgChoice({ item }: { item: AlgCase }) {
  const choice = choices.value.get(item.id);
  const own = choice?.own ?? [];
  const current = chosenAlg(item);
  return (
    <section>
      <ul class="algs" aria-label="Your algorithm">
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
      <Switch isOn={isInDeck(item.id)} onChange={() => changeReviews([item.id], !isInDeck(item.id))}>
        Ask in reviews
      </Switch>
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
    let alg = text.trim().replace(/\s+/g, ' ').replace(/[’‘`´′]/g, "'").replace(/[XYZ]/g, (name) => name.toLowerCase());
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
          autocapitalize="characters"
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
