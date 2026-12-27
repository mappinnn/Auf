import { reviewCards, usualTime } from '../data/cases';
import { isInDeck } from '../data/deck';
import { changeSolve, removeSolve, solves } from '../data/store';
import { methodName, type Breakdown } from '../timer/breakdown';
import { formatSolve, formatTime, type Penalty, type Solve } from '../timer/stats';
import { describeDue } from '../train/review';
import { BreakdownTable, duration } from './breakdown';
import { clock } from './clock';
import { CoachNote } from './coach';
import { trainCases } from './drill';
import { analysisOf, factsOf } from './facts';
import { Dialog, Icon, tell } from './parts';
import { Replay } from './replay';
import { SlowCases } from './slowCases';
import { count, formatDate } from './text';
import { showSolve, shownSolve } from './windows';

export const turnsPerSecond = ({ turns, time }: Pick<Solve, 'turns' | 'time'>) =>
  (time ? turns / (time / 1000) : 0).toFixed(1);

export function SolveDialog() {
  const { id, at } = shownSolve.value;
  const solve = solves.value.find((item) => item.id === id);
  if (!solve) return null;
  const close = () => showSolve('');
  const facts = factsOf(solve);
  const toggle = (penalty: Penalty) =>
    void changeSolve(solve.id, { penalty: solve.penalty === penalty ? 'none' : penalty });

  const scramble = (
    <section>
      <h3>Scramble</h3>
      {solve.scramble ? <p class="scramble-text">{solve.scramble}</p> : <p class="muted">Scrambled by hand</p>}
    </section>
  );
  return (
    <Dialog
      key={solve.id}
      class="solve-dialog"
      title={formatSolve(solve)}
      about={
        <>
          {formatDate(solve.date)} · {count(solve.turns, 'turn')} · {turnsPerSecond(solve)} per second
          {solve.penalty !== 'none' && ` · ${formatTime(solve.time)} without penalty`}
          {facts && ` · ${methodName(facts.breakdown)}`}
        </>
      }
      onClose={close}
      footer={
        <>
          <button type="button" aria-pressed={solve.penalty === '+2'} onClick={() => toggle('+2')}>
            +2
          </button>
          <button type="button" aria-pressed={solve.penalty === 'dnf'} onClick={() => toggle('dnf')}>
            DNF
          </button>
          <button
            type="button"
            class="push"
            onClick={() => {
              close();
              tell('Solve deleted.', removeSolve(solve.id));
            }}
          >
            <Icon name="bin" /> Delete solve
          </button>
        </>
      }
    >
      {facts ? (
        <>
          <CoachNote solve={solve} onStart={({ kind }) => kind !== 'replay' && close()} />
          {/* Another moment to look at starts the replay anew. */}
          <Replay
            key={at ?? ''}
            recording={solve.recording!}
            breakdown={facts.breakdown}
            pauses={facts.pauses}
            analysis={analysisOf(solve)!}
            startAt={at}
            steps={
              <>
                <BreakdownTable breakdown={facts.breakdown} pauses={facts.pauses} bestCross={facts.bestCross} />
                <LastLayerCases solve={solve} breakdown={facts.breakdown} onTrain={close} />
                {scramble}
              </>
            }
          />
        </>
      ) : (
        <>
          <p class="muted">
            {solve.recording
              ? 'A turn got lost on the way from the cube, so this solve has no breakdown.'
              : 'This solve is from before the app recorded turns, so it has no breakdown.'}
          </p>
          {scramble}
        </>
      )}
    </Dialog>
  );
}

/** The cases of the last layer next to what training says about them. */
function LastLayerCases({ solve, breakdown, onTrain }: { solve: Solve; breakdown: Breakdown; onTrain: () => void }) {
  if (breakdown.cases.length === 0) return null;
  const ids = [...new Set(breakdown.cases.map(({ algCase }) => algCase.id))];
  const nextReview = (id: string) => {
    const card = isInDeck(id) && reviewCards.value.get(id);
    return card ? describeDue(card, clock.value) : '-';
  };
  return (
    <section class="last-layer">
      <h3>Last layer cases</h3>
      <div class="table-scroll">
        <table class="numbers">
          <thead>
            <tr>
              <th scope="col">Case</th>
              <th scope="col">Looking</th>
              <th scope="col">Turning</th>
              <th scope="col">In training</th>
              <th scope="col">Review</th>
            </tr>
          </thead>
          <tbody>
            {breakdown.cases.map((look) => (
              <tr key={look.from}>
                <th scope="row">{look.algCase.label}</th>
                <td>{formatTime(look.recognition)}</td>
                <td>{formatTime(duration(look) - look.recognition)}</td>
                <td>{formatTime(usualTime(look.algCase.id, solve.date))}</td>
                <td>{nextReview(look.algCase.id)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <SlowCases solve={solve} />
      <button
        type="button"
        onClick={() => {
          onTrain();
          trainCases(ids);
        }}
      >
        Train {ids.length === 1 ? 'this case' : `these ${ids.length}`}
      </button>
    </section>
  );
}
