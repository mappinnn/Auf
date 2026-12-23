import { signal } from '@preact/signals';
import { changeSolve, removeSolve, solves } from '../data/store';
import { methodName, type Breakdown } from '../timer/breakdown';
import { formatSolve, formatTime, type Penalty, type Solve } from '../timer/stats';
import { BreakdownTable, duration } from './breakdown';
import { CoachNote } from './coach';
import { trainCases } from './drill';
import { factsOf } from './facts';
import { Dialog, tell } from './parts';
import { Replay } from './replay';
import { count, formatDate } from './text';

const open = signal<{ id: string; at: number | null }>({ id: '', at: null });
/** Opens a solve, if wanted with the replay at a certain turn. */
export const showSolve = (id: string, at: number | null = null) => void (open.value = { id, at });

export const turnsPerSecond = ({ turns, time }: Pick<Solve, 'turns' | 'time'>) =>
  (time ? turns / (time / 1000) : 0).toFixed(1);

export function SolveDialog() {
  const { id, at } = open.value;
  const solve = solves.value.find((item) => item.id === id);
  if (!solve) return null;
  const close = () => showSolve('');
  const facts = factsOf(solve);
  const toggle = (penalty: Penalty) =>
    void changeSolve(solve.id, { penalty: solve.penalty === penalty ? 'none' : penalty });

  return (
    <Dialog key={solve.id} class="solve-dialog" title={formatSolve(solve)} onClose={close}>
      <p class="facts">
        {formatDate(solve.date)} · {count(solve.turns, 'turn')} · {turnsPerSecond(solve)} turns per second
        {solve.penalty !== 'none' && ` · ${formatTime(solve.time)} without penalty`}
        {facts && ` · ${methodName(facts.breakdown)}`}
      </p>
      {facts ? (
        <>
          <CoachNote solve={solve} onStart={({ kind }) => kind !== 'replay' && close()} />
          {/* Another moment to look at starts the replay anew. */}
          <Replay key={at ?? ''} recording={solve.recording!} breakdown={facts.breakdown} pauses={facts.pauses} startAt={at} />
          <BreakdownTable breakdown={facts.breakdown} pauses={facts.pauses} bestCross={facts.bestCross} />
          <LastLayerCases breakdown={facts.breakdown} onTrain={close} />
        </>
      ) : (
        <p class="muted">
          {solve.recording
            ? 'A turn got lost on the way from the cube, so this solve has no breakdown.'
            : 'This solve is from before the app recorded turns, so it has no breakdown.'}
        </p>
      )}
      <section>
        <h3>Scramble</h3>
        {solve.scramble ? <p class="scramble-text">{solve.scramble}</p> : <p class="muted">Scrambled by hand</p>}
      </section>
      <footer>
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
          Delete solve
        </button>
      </footer>
    </Dialog>
  );
}

function LastLayerCases({ breakdown, onTrain }: { breakdown: Breakdown; onTrain: () => void }) {
  if (breakdown.cases.length === 0) return null;
  const ids = [...new Set(breakdown.cases.map(({ algCase }) => algCase.id))];
  return (
    <section class="last-layer">
      <h3>Last layer cases</h3>
      <p>{breakdown.cases.map((look) => `${look.algCase.label} (${formatTime(duration(look))})`).join(', ')}</p>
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
