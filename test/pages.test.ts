import { h, render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOLDS } from '../src/cube/geometry';
import { applyTurns, invert, parseTurns, SOLVED } from '../src/cube/model';
import type { Penalty, Solve } from '../src/timer/stats';
import type { Card } from '../src/train/review';
import type { Page } from '../src/ui/route';
import { stubPage, type FakeElement } from './fakePage';
import { CROSS, F_SUNE, PAIRS, solveWith, T_PERM } from './solveWith';
import { openTraining } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

let body: FakeElement;

/** Until everything that has changed is on the page. */
const settle = () => vi.advanceTimersByTimeAsync(300);

/** Every turn of a whole solve, so that the statistics know its steps. */
const { recording: RECORDING } = solveWith([CROSS, ...PAIRS, F_SUNE, T_PERM], HOLDS[0]);

/** The whole app as in the browser, with solves that took so long. The last one is from now. */
async function open(times: (number | Penalty)[] = [], isRecorded = false) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'], shouldAdvanceTime: true });
  const app = await openTraining(`pages-${Math.random()}`, undefined, () => (body = stubPage()));
  // All of them from the same day, also right after midnight.
  const now = Date.now();
  for (const [i, one] of times.entries()) {
    const [time, penalty] = typeof one === 'number' ? [one, 'none' as const] : [9000, one];
    await app.store.addSolve({ id: `solve-${i}`, date: new Date(now + i).toISOString(), time, penalty, scramble: '', turns: 50, ...(isRecorded && { recording: RECORDING }) } as Solve);
  }
  const { App } = await import('../src/ui/app');
  const route = await import('../src/ui/route');
  render(h(App, {}), body as unknown as Element);
  await settle();
  return {
    ...app,
    go: async (page: Page) => {
      route.page.value = page;
      await settle();
    },
  };
}

afterEach(async () => {
  render(null, body as unknown as Element);
  await settle();
  vi.useRealTimers();
});

const hasClass = (element: FakeElement, name: string) => (element.getAttribute('class') ?? '').split(' ').includes(name);
const all = (name: string) => body.all.filter((element) => element.localName === name || hasClass(element, name));

/** What stands behind a name, such as "Average of 5". */
function figure(name: string): string {
  const term = all('dt').find((element) => element.text === name);
  if (!term) throw new Error(`There is no "${name}" in: ${body.text}`);
  return term.parentNode!.children.filter((element) => element !== term).map(({ text }) => text).join(' ');
}

async function click(text: string): Promise<void> {
  const found = body.all.find((element) => element.localName === 'button' && [element.text, element.getAttribute('aria-label')].some((one) => one?.startsWith(text)));
  if (!found) throw new Error(`There is no button "${text}" in: ${body.text}`);
  found.click();
  await settle();
}

/** The last five are 20 to 24 seconds, everything before took longer. */
const FALLING = [40, 39, 38, 37, 36, 35, 34, 20, 22, 21, 24, 23].map((seconds) => seconds * 1000);

describe('the timer', () => {
  it('shows the best time, the average of the last five and the one of today', async () => {
    await open(FALLING);
    expect(figure('Best')).toBe('20.00s');
    // Without the best and the worst of the five.
    expect(figure('Average of 5')).toBe('22.00s');
    expect(figure('Average today')).toBe('30.75s');
  });

  it('has no average before the fifth solve', async () => {
    await open([10_000, 11_000, 12_000, 13_000]);
    expect([figure('Best'), figure('Average of 5'), figure('Average today')]).toEqual(['10.00s', '-', '11.50s']);
  });

  it('counts a solve without a time as the worst of the five, and two of them as no average', async () => {
    const { store } = await open([10_000, 11_000, 'dnf', 12_000, 13_000]);
    expect(figure('Average of 5')).toBe('12.00s');
    await store.addSolve({ id: 'later', date: new Date().toISOString(), time: 5000, penalty: 'dnf', scramble: '', turns: 50 } as Solve);
    await settle();
    expect(figure('Average of 5')).toBe('DNF');
  });

  it('lists the ten latest solves, and the newest first', async () => {
    await open(FALLING);
    const list = all('ol').at(-1)!.children.map(({ text }) => text);
    expect(list).toHaveLength(10);
    expect(list[0]).toContain('23.00s');
    expect(list[9]).toContain('38.00s');
  });

  it('says how to start, then shows the scramble, and after the solve its time', async () => {
    const app = await open();
    expect(body.text).toContain('Connect your cube to start');
    await click('Connect cube');
    const { session } = await import('../src/ui/timer');
    await vi.waitFor(() => expect(session.phase).toBe('scrambling'), 8000);
    await settle();
    expect(body.text).not.toContain('Connect your cube to start');
    const { remaining } = session.tracker!;
    app.turn(remaining);
    await vi.advanceTimersByTimeAsync(200 * remaining.length + 1500);
    app.turn(invert(remaining), 100);
    await settle();
    const [solve] = app.store.solves.value;
    expect(solve.time).toBeGreaterThan(1000);
    const shown = `${(Math.floor(solve.time / 10) / 100).toFixed(2)}s`;
    expect(figure('Best')).toBe(shown);
    expect(all('ol').at(-1)!.text).toContain(shown);
  });
});

describe('the scramble', () => {
  it('fits as it is after somebody has repeated an algorithm until the cube was solved', async () => {
    const app = await open();
    await click('Connect cube');
    const { session } = await import('../src/ui/timer');
    await vi.waitFor(() => expect(session.phase).toBe('scrambling'), 8000);
    const scramble = session.tracker!.remaining;
    // Six times until the cube is solved again. On the way, the app shows new ways to the scramble.
    const turns = Array.from({ length: 6 }, () => parseTurns("R U R' U'")).flat();
    for (const turn of turns.slice(0, -1)) {
      app.turn([turn]);
      await vi.advanceTimersByTimeAsync(120);
    }
    // Depending on the scramble, there is something to undo or already a new way.
    expect([...session.tracker!.fix, ...session.tracker!.remaining]).not.toEqual(scramble);
    app.turn(turns.slice(-1));
    await settle();
    expect(session.phase).toBe('scrambling');
    expect(session.tracker!.fix).toEqual([]);
    // It may be another way, but to the same scramble.
    expect(applyTurns(SOLVED, session.tracker!.remaining)).toBe(applyTurns(SOLVED, scramble));
  });
});

describe('the note above the page', () => {
  it('stays while somebody is on the way to its button', async () => {
    await open();
    const { tell } = await import('../src/ui/parts');
    const undo = vi.fn();
    tell('Solve deleted.', undo);
    await settle();
    const [note] = all('toast');
    expect(note.text).toBe('Solve deleted. Undo');
    note.fire('pointerenter');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(note.text).toBe('Solve deleted. Undo');
    note.fire('pointerleave');
    await vi.advanceTimersByTimeAsync(19_000);
    expect(note.text).toBe('Solve deleted. Undo');
    await vi.advanceTimersByTimeAsync(2000);
    expect(note.text).toBe('');
    expect(undo).not.toHaveBeenCalled();
  });
});

describe('the statistics', () => {
  it('shows the same average of five as the timer, and the best one below', async () => {
    const { go } = await open([...FALLING, 30_000, 31_000]);
    const besideTimer = figure('Average of 5');
    expect(besideTimer).toBe('25.67s');
    await go('progress/solves');
    expect(figure('Average of 5')).toBe('25.67s best 22.00s');
    expect(figure('Best time')).toContain('20.00s');
  });

  it.each([
    ['faster', [30, 30, 30, 30, 30, 28, 28, 28, 28, 28], '2.0s faster lately'],
    ['slower', [28, 28, 28, 28, 28, 30, 30, 30, 30, 30], '2.0s slower lately'],
    ['the same', [28, 28, 28, 28, 28, 28, 28, 28, 28, 28], 'as fast as before'],
  ])('says when somebody got %s', async (_, seconds, note) => {
    const { go, store } = await open(seconds.map((one) => one * 1000));
    store.changeSettings({ extended: true });
    await go('progress/solves');
    expect(figure('Average of all')).toContain(note);
  });
});

describe('the reviews', () => {
  it('count the same cases on the page and next to its name', async () => {
    const { go, store } = await open();
    const labels = () => body.all.flatMap((element) => element.getAttribute('aria-label') ?? []);
    await go('review');
    const [, total, fresh, repeated] = /(\d+) cases for today (\d+) new (\d+) to repeat/.exec(body.text)!.map(Number);
    expect([total, fresh, repeated]).toEqual([10, 10, 0]);
    // Somebody who never trained isn't reminded of anything.
    expect(labels().some((label) => label.startsWith('Review, '))).toBe(false);
    expect(all('badge')).toEqual([]);

    // One case is known, and comes back in three days.
    const { dayOf } = await import('../src/train/review');
    const { deck } = await import('../src/data/deck');
    const { id: caseId } = deck.value[0];
    const due = Date.now() + 3 * 86_400_000;
    await store.addAttempt(
      { id: 'one', date: new Date().toISOString(), caseId, mode: 'review', outcome: 'solved', recognition: 900, execution: 2000, turns: 14, grade: 'good', before: null },
      { caseId, state: 'review', due, interval: 3, ease: 2.5, step: 0, reviews: 1, lapses: 0, firstDay: dayOf(Date.now()) } as Card,
    );
    await settle();
    const left = Number(/(\d+) cases for today/.exec(body.text)![1]);
    expect(left).toBeGreaterThan(5);
    expect(labels()).toContain(`Review, ${left} for today`);
    expect(new Set(all('badge').map(({ text }) => text))).toEqual(new Set([String(left)]));
    // The ones of today are in the forecast, and so is the known one.
    expect(labels()).toContain(`Reviews in the next 14 days: ${left + 1}`);
  });
});

describe('the settings', () => {
  it('follow the computer until the user chooses light or dark', async () => {
    let tell = (_: { matches: boolean }) => {};
    const { store } = await open();
    Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener: (_: string, listener: typeof tell) => (tell = listener) }) });
    await (await import('../src/start')).start();
    const mode = () => document.documentElement.getAttribute('data-mode');
    const choose = async (name: string) => {
      all('choice').find((group) => group.getAttribute('aria-label') === 'Appearance')!.children.find(({ text }) => text === name)!.fire('click');
      await settle();
    };
    expect([store.settings.value.appearance, mode()]).toEqual(['auto', 'light']);
    tell({ matches: true });
    expect(mode()).toBe('dark');

    await click('Settings');
    await choose('Light');
    expect([store.settings.value.appearance, mode()]).toEqual(['light', 'light']);
    await choose('Dark');
    tell({ matches: false });
    expect([store.settings.value.appearance, mode()]).toEqual(['dark', 'dark']);
    await choose('Automatic');
    expect(mode()).toBe('light');
  });

  it('switch the colour blind mode on for everything that shows a cube', async () => {
    const { store } = await open();
    await (await import('../src/start')).start();
    const { faceColors, USUAL_COLORS, CLEAR_COLORS } = await import('../src/view/colors');
    const seen = () => [store.settings.value.colorBlind, faceColors.value, document.documentElement.hasAttribute('data-color-blind')];
    expect(seen()).toEqual([false, USUAL_COLORS, false]);
    await click('Settings');
    await click('Cube');
    all('switch').find(({ text }) => text.startsWith('Colour blind mode'))!.children.at(-1)!.fire('change');
    await settle();
    expect(seen()).toEqual([true, CLEAR_COLORS, true]);
  });
});

describe('every page', () => {
  it.each([
    ['nothing', [], false],
    ['a few times', [10_000, 11_000], false],
    ['times alone', FALLING, false],
    ['every turn of every solve', [...FALLING, ...FALLING, 'dnf' as const], true],
  ])('can be drawn with %s', async (_, times, isRecorded) => {
    const { go, store } = await open(times, isRecorded);
    store.changeSettings({ extended: isRecorded });
    const { NAMES, isNow } = await import('../src/ui/route');
    for (const page of Object.keys(NAMES) as Page[]) {
      // Nothing is under way.
      if (isNow(page)) continue;
      await go(page);
      const [content] = all('content');
      expect(content.text.length, page).toBeGreaterThan(20);
      expect(content.text, page).not.toMatch(/undefined|NaN|\[object|Infinity|null/);
    }
  });
});
