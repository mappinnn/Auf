import { batch } from '@preact/signals';
import { describe, expect, it, vi } from 'vitest';
import { sleep } from './trainingApp';

/** The addresses of a tab: links, the back button and what the app writes itself. */
class FakeTab {
  entries: { hash: string; state: unknown }[];
  at = 0;
  scrollY = 0;
  private readonly listeners: (() => void)[] = [];

  constructor(hash: string) {
    this.entries = [{ hash, state: null }];
  }

  get now() {
    return this.entries[this.at];
  }

  /** The user follows a link or writes an address. */
  open(hash: string) {
    if (hash === this.now.hash) return;
    this.entries = [...this.entries.slice(0, this.at + 1), { hash, state: null }];
    this.at++;
    this.listeners.forEach((listener) => listener());
  }

  go(by: number) {
    const before = this.now.hash;
    this.at = Math.max(0, Math.min(this.entries.length - 1, this.at + by));
    if (this.now.hash !== before) this.listeners.forEach((listener) => listener());
  }

  stub() {
    const tab = this;
    vi.stubGlobal('location', {
      get hash() {
        return tab.now.hash;
      },
    });
    vi.stubGlobal('history', {
      get state() {
        return tab.now.state;
      },
      pushState(state: unknown, _: string, hash: string) {
        tab.entries = [...tab.entries.slice(0, tab.at + 1), { hash, state }];
        tab.at++;
      },
      replaceState(state: unknown, _: string, hash: string) {
        tab.entries[tab.at] = { hash, state };
      },
      // Like in a browser, this takes a moment.
      back: () => void setTimeout(() => tab.go(-1)),
    });
    vi.stubGlobal('window', {
      get scrollY() {
        return tab.scrollY;
      },
      addEventListener: (type: string, listener: () => void) => type === 'hashchange' && tab.listeners.push(listener),
    });
  }
}

async function open(hash = '') {
  const tab = new FakeTab(hash);
  tab.stub();
  vi.resetModules();
  const route = await import('../src/ui/route');
  const moves: string[] = [];
  route.whenMoving(({ from, to, direction, top }) => moves.push(`${from} > ${to} ${direction} ${top}`));
  return { tab, route, moves, page: () => route.page.value };
}

describe('the addresses of the pages', () => {
  it('begin with the timer and know the ones from before', async () => {
    expect((await open()).page()).toBe('timer');
    expect((await open('#no-such-page')).page()).toBe('timer');
    expect((await open('#constructor')).page()).toBe('timer');
    expect((await open('#train/cross')).page()).toBe('train/cross');
    expect((await open('#goal')).page()).toBe('progress/goal');
    const { page, tab } = await open('#statistics');
    expect(page()).toBe('progress/solves');
    expect(tab.now.hash).toBe('#progress/solves');
  });

  it('show the list of sessions where a report has nothing to show', async () => {
    expect((await open('#progress/algorithms/sessions/report')).page()).toBe('progress/algorithms/sessions');
  });

  it('follow links and the back button, and pages are as far down as they were', async () => {
    const { tab, page, moves } = await open('#train');
    tab.scrollY = 120;
    tab.open('#train/algorithms');
    expect(page()).toBe('train/algorithms');
    tab.scrollY = 900;
    tab.open('#games');
    tab.go(-1);
    expect(page()).toBe('train/algorithms');
    tab.go(-1);
    expect(page()).toBe('train');
    expect(moves).toEqual(['train > train/algorithms in 0', 'train/algorithms > games right 0', 'games > train/algorithms left 900', 'train/algorithms > train out 120']);
  });

  it('close the window of the page before', async () => {
    const { tab } = await open('#train');
    const windows = await import('../src/ui/windows');
    tab.open('#progress/algorithms');
    windows.showCase('oll2-line');
    windows.showSolve('a');
    tab.go(-1);
    expect([windows.shownCase.value, windows.shownSolve.value.id]).toEqual(['', '']);
  });

  it('go up without a detour if the user came from there', async () => {
    const { tab, route, page } = await open('#games');
    tab.open('#games/case-rush');
    route.goUp();
    await sleep();
    expect(page()).toBe('games');
    expect(tab.at).toBe(0);
  });

  it('go up from an address that was opened directly', async () => {
    const { route, page } = await open('#progress/solves/all');
    route.goUp();
    expect(page()).toBe('progress/solves');
    expect(route.parent.value).toBeNull();
  });
});

describe('the sections', () => {
  it('open where they were left, and a second tap leads to their start', async () => {
    const { route } = await open('#train');
    const tap = (section: Parameters<typeof route.pageOf>[0]) => route.goTo(route.pageOf(section, false));
    route.goTo('train/cross');
    tap('timer');
    tap('train');
    expect(route.page.value).toBe('train/cross');
    tap('train');
    expect(route.page.value).toBe('train');

    route.goTo('progress/algorithms/all');
    tap('review');
    tap('progress');
    expect(route.page.value).toBe('progress/algorithms');

    // The games and the review always begin with their first page.
    route.goTo('games/turn-tide');
    tap('review');
    tap('games');
    expect(route.page.value).toBe('games');
  });

  it('lead back to what is under way', async () => {
    const { route } = await open('#train/algorithms');
    route.goTo('train/now');
    route.goTo('timer');
    expect(route.pageOf('train', true)).toBe('train/now');
  });
});

describe('what is under way', () => {
  it('leaves no address behind', async () => {
    const { tab, route, page } = await open('#train');
    tab.open('#train/algorithms');
    route.goTo('train/now');
    expect(route.parent.value).toBe('train/algorithms');
    route.leaveNow('train');
    await sleep();
    expect(page()).toBe('train/algorithms');
    expect([tab.at, tab.now.hash]).toEqual([1, '#train/algorithms']);
    tab.go(-1);
    expect(page()).toBe('train');
  });

  it('comes back to the page where it began, from wherever it is ended', async () => {
    const { tab, route, page } = await open('#progress/goal');
    route.goTo('train/now');
    route.leaveNow('train');
    await sleep();
    expect(page()).toBe('progress/goal');
    expect(tab.at).toBe(0);
  });

  it('ends where it began, even if the user was somewhere else in between', async () => {
    const { tab, route, page } = await open('#train/algorithms');
    route.goTo('train/now');
    tab.open('#timer');
    tab.open('#train/now');
    expect(route.parent.value).toBe('train/algorithms');
    route.leaveNow('train');
    expect(page()).toBe('train/algorithms');
  });

  it('keeps apart where a training and a review began', async () => {
    const { tab, route } = await open('#progress/goal');
    route.goTo('train/now');
    tab.open('#review');
    route.goTo('review/now');
    expect(route.parent.value).toBe('review');
    tab.open('#train/now');
    expect(route.parent.value).toBe('progress/goal');
  });

  it('never takes the user away from another page', async () => {
    const { route, page } = await open('#train/algorithms');
    route.goTo('train/now');
    route.goTo('timer');
    route.leaveNow('train');
    expect(page()).toBe('timer');
    // Another training or review is on the screen there, and that one isn't over.
    route.goTo('review/now');
    route.leaveNow('games', 'games/turn-tide');
    route.leaveNow('train');
    expect(page()).toBe('review/now');
  });

  it('is there again with the back button as long as it waits', async () => {
    const { tab, route, page } = await open('#train/algorithms');
    route.goTo('train/now');
    route.follow('progress/goal');
    tab.go(-1);
    expect(page()).toBe('train/now');
    route.leaveNow('train');
    await sleep();
    expect([page(), tab.at]).toEqual(['train/algorithms', 0]);
  });

  it('leaves no address of a game that somebody has left', async () => {
    const { tab, route, page } = await open('#games/case-rush');
    route.goTo('games/now');
    route.follow('timer');
    expect(tab.entries.map(({ hash }) => hash)).toEqual(['#games/case-rush', '#timer']);
    tab.go(-1);
    expect(page()).toBe('games/case-rush');
  });

  it('makes room for another one, which ends where the first one began', async () => {
    const { tab, route, page } = await open('#games/case-rush');
    route.goTo('games/now');
    batch(() => {
      route.leaveNow('games', 'games/case-rush');
      route.goTo('train/now');
    });
    expect(tab.entries.map(({ hash }) => hash)).toEqual(['#games/case-rush', '#train/now']);
    route.leaveNow('train');
    await sleep();
    expect([page(), tab.at]).toEqual(['games/case-rush', 0]);
  });

  it('ends without a mix-up if the user is faster than the browser', async () => {
    const { tab, route, page } = await open('#train');
    tab.open('#train/cross');
    route.goTo('train/now');
    route.leaveNow('train');
    route.follow('timer');
    route.goTo('review/now');
    await sleep();
    expect([page(), tab.now.hash]).toEqual(['review/now', '#review/now']);
    tab.go(-1);
    expect(page()).toBe('train/cross');
    tab.go(-1);
    expect(page()).toBe('train');
  });

  it('shows the report of a session on top of the list', async () => {
    const { route } = await open('#progress/algorithms/sessions');
    route.goTo('progress/algorithms/sessions/report');
    expect(route.parent.value).toBe('progress/algorithms/sessions');
  });
});
