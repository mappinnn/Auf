import { computed } from '@preact/signals';
import { SETS, type AlgCase, type SetId } from '../algs/library';
import { changeDeck, choices, settings } from './store';

const isPaused = (id: string): boolean => !!choices.value.get(id)?.paused;

/** The cases that come up in reviews, set by set. */
export const deckSets = computed((): AlgCase[][] =>
  SETS.filter((set) => settings.value.deck.includes(set.id)).map((set) => set.cases.filter((item) => !isPaused(item.id))),
);
export const deck = computed(() => deckSets.value.flat());

const inDeck = computed(() => new Set(deck.value.map((item) => item.id)));
export const isInDeck = (id: string): boolean => inDeck.value.has(id);

/**
 * Adds cases to the reviews or takes them out. Cards stay, so a case goes on where it was when it comes back.
 *
 * @returns a function that takes the change back
 */
export function askInReviews(ids: Iterable<string>, isWanted: boolean): () => void {
  const changed = new Set(ids);
  const isAsked = (id: string) => (changed.has(id) ? isWanted : isInDeck(id));
  const sets = new Map<SetId, boolean>();
  const paused = new Map<string, boolean>();
  for (const { id: set, cases } of SETS) {
    if (!cases.some(({ id }) => changed.has(id))) continue;
    const isNeeded = cases.some(({ id }) => isAsked(id));
    sets.set(set, isNeeded);
    if (!isNeeded) continue;
    for (const { id } of cases) if (isAsked(id) === isPaused(id)) paused.set(id, !isAsked(id));
  }
  return changeDeck(sets, paused);
}
