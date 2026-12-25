import { expect, it, vi } from 'vitest';
import { setById, type SetId } from '../src/algs/library';
import type { Card } from '../src/train/review';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);
vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);

const idsOf = (set: SetId) => setById(set).cases.map((item) => item.id);
const THREE = ['pll-t', 'pll-y', 'pll-h'];

async function open(name: string, sets: SetId[] = [], storage?: Map<string, string>) {
  const app = await openTraining(`deck-${name}`, storage);
  const reviews = await import('../src/data/deck');
  if (!storage) app.store.changeSettings({ deck: sets });
  /** What is in the deck, without looking at the order. */
  const deck = () => reviews.deck.value.map((item) => item.id).sort();
  return { ...app, ...reviews, deck };
}
const sorted = (...ids: string[]) => ids.sort();

it('asks only for the chosen cases of a set, also after loading the page again', async () => {
  const { askInReviews, deck, storage, training } = await open('few', ['oll2']);
  askInReviews(THREE, true);
  expect(deck()).toEqual(sorted(...idsOf('oll2'), ...THREE));
  expect(training.queue.value.fresh.filter((id) => id.startsWith('pll-')).sort()).toEqual(sorted(...THREE));
  await sleep(50); // until it is saved

  const again = await open('few', [], storage);
  expect(again.deck()).toEqual(sorted(...idsOf('oll2'), ...THREE));
});

it('adds to what is there already and takes single cases out', async () => {
  const { askInReviews, deck, isInDeck } = await open('more');
  askInReviews(THREE.slice(0, 2), true);
  askInReviews([THREE[2], 'oll2-sune'], true);
  expect(deck()).toEqual(sorted('oll2-sune', ...THREE));
  askInReviews([THREE[0]], false);
  expect(isInDeck(THREE[0])).toBe(false);
  expect(deck()).toEqual(sorted('oll2-sune', THREE[1], THREE[2]));
});

it('takes a set out of the deck with its last case, and starts over with the next one', async () => {
  const { askInReviews, deck, store } = await open('last', ['pll']);
  askInReviews(idsOf('pll').slice(1), false);
  expect(deck()).toEqual([idsOf('pll')[0]]);
  askInReviews(idsOf('pll').slice(0, 1), false);
  expect(deck()).toEqual([]);
  expect(store.settings.value.deck).toEqual([]);
  askInReviews(['pll-t'], true);
  expect(deck()).toEqual(['pll-t']);
});

it('takes the whole set after single cases', async () => {
  const { askInReviews, deck } = await open('all');
  askInReviews(THREE, true);
  askInReviews(idsOf('pll'), true);
  expect(deck()).toEqual(sorted(...idsOf('pll')));
});

it('keeps the card of a case that is taken out', async () => {
  const { askInReviews, store, training } = await open('card', ['pll']);
  const card: Card = { caseId: 'pll-t', state: 'review', due: Date.now() - 1000, interval: 8, ease: 2.5, step: 0, reviews: 4, lapses: 0, firstDay: 1 };
  await store.importData({ solves: [], attempts: [], cards: [card], choices: [], crosses: [], guided: [], tactics: [], games: [] });
  expect(training.queue.value.due).toEqual([card]);
  askInReviews(['pll-t'], false);
  expect(training.queue.value.due).toEqual([]);
  expect(training.nextReview(setById('pll').cases.find(({ id }) => id === 'pll-t')!)).toBe('Not in your reviews');
  askInReviews(['pll-t'], true);
  expect(training.queue.value.due).toEqual([card]);
});

it('takes a change back without touching later ones', async () => {
  const { askInReviews, deck } = await open('undo');
  askInReviews(THREE, true);
  const undo = askInReviews(idsOf('pll'), true);
  askInReviews(['oll2-sune'], true);
  undo();
  expect(deck()).toEqual(sorted('oll2-sune', ...THREE));
});

it("takes the user's change back while a guest is there", async () => {
  const { askInReviews, deck, store, storage } = await open('guest', ['oll2']);
  const undo = askInReviews(THREE, true);
  store.enterGuest('Tim');
  const theirs = store.settings.value.deck;
  undo();
  expect(store.settings.value.deck).toEqual(theirs);
  expect(JSON.parse(storage.get('cube-timer.settings')!).deck).toEqual(['oll2']);
  await store.leaveGuest();
  expect(deck()).toEqual(sorted(...idsOf('oll2')));
});

it('gets the chosen cases back from a backup only on a new computer', async () => {
  const first = await open('backup');
  first.askInReviews(THREE, true);
  const data = first.store.ownData();

  const fresh = await open('backup-new', ['pll']);
  await fresh.store.importData(data);
  expect(fresh.deck()).toEqual(sorted(...THREE));

  const used = await open('backup-used', ['pll', 'oll2']);
  await used.store.changeChoice('pll-t', { alg: setById('pll').cases.find(({ id }) => id === 'pll-t')!.algs[0] });
  await used.store.importData(data);
  expect(used.deck()).toEqual(sorted(...idsOf('pll'), ...idsOf('oll2')));
});
