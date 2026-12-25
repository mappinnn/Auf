import { caseById } from '../algs/library';
import { broughtBack } from '../data/cases';
import { isInDeck } from '../data/deck';
import { describeDue } from '../train/review';
import type { Solve } from '../timer/stats';
import { clock } from './clock';
import { listOf } from './text';

/** Which cases come back sooner in reviews because they were slow in this solve. */
export function SlowCases({ solve }: { solve: Solve }) {
  const slow = [...broughtBack.value].filter(([id, { seen }]) => seen.date === solve.date && isInDeck(id));
  if (slow.length === 0) return null;
  // They all come back on the day after the solve.
  const due = describeDue(slow[0][1].card, clock.value);
  return (
    <p class="slow-cases">
      {listOf(slow.map(([id]) => caseById(id)!.label))} {slow.length === 1 ? 'was slow and comes' : 'were slow and come'} back in your reviews {due}.
    </p>
  );
}
