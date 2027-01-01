import { computed, signal } from '@preact/signals';
import { closeWindows } from './windows';

/** The five sections, in the order of the navigation. */
export const SECTIONS = ['timer', 'train', 'review', 'games', 'progress'] as const;
export type Section = (typeof SECTIONS)[number];

export const SECTION_NAMES: Record<Section, string> = { timer: 'Timer', train: 'Train', review: 'Review', games: 'Games', progress: 'Progress' };

/** Every page with its name. The address of a page is its path behind a #, so the back button of the browser works everywhere. */
export const NAMES = {
  timer: 'Timer',
  train: 'Train',
  'train/algorithms': 'Algorithms',
  'train/last-layer': 'Last layer',
  'train/cross': 'Cross',
  'train/guided': 'Guided solve',
  'train/puzzles': 'Puzzles',
  /** Whatever is trained at the moment, and its report afterwards. */
  'train/now': 'Training',
  review: 'Review',
  'review/deck': 'Cases in your reviews',
  'review/now': 'Review',
  games: 'Games',
  'games/turn-tide': 'Turn Tide',
  'games/scramble-tunnel': 'Scramble Tunnel',
  'games/case-rush': 'Case Rush',
  'games/now': 'Game',
  'progress/goal': 'Goal',
  'progress/solves': 'Solves',
  'progress/solves/all': 'All solves',
  'progress/solves/cases': 'Last layer cases',
  'progress/algorithms': 'Algorithms',
  'progress/algorithms/all': 'All algorithms',
  'progress/algorithms/sessions': 'Sessions',
  'progress/algorithms/sessions/report': 'Report',
} as const;
export type Page = keyof typeof NAMES;

/** Addresses from before the sections. */
const MOVED: Record<string, Page> = { goal: 'progress/goal', statistics: 'progress/solves' };

export const sectionOf = (path: Page): Section => path.split('/')[0] as Section;
/** Something is under way there, such as a training or a game. */
export const isNow = (path: Page): boolean => path.endsWith('/now');

/** The page that was open last in each section. */
const latest: Partial<Record<Section, Page>> = {};

function read(): Page {
  const path = location.hash.slice(1);
  if (Object.hasOwn(NAMES, path)) return path as Page;
  if (Object.hasOwn(MOVED, path)) return MOVED[path];
  return path === 'progress' ? (latest.progress ?? 'progress/goal') : 'timer';
}

/** A report comes from a click on its session, so nobody can begin with one. */
const atStart = read();
export const page = signal<Page>(atStart.endsWith('/report') ? 'progress/algorithms/sessions' : atStart);
export const section = computed(() => sectionOf(page.value));
/** Where the user was when the training, the review or the game began. */
const origins: Partial<Record<Section, Page>> = {};

/** The page above this one. Null for the pages of the navigation, and the tabs of the progress are among them. */
export const parent = computed((): Page | null => {
  const path = page.value;
  if (isNow(path)) return origins[section.value] ?? (section.value as Page);
  const above = path.split('/').slice(0, -1).join('/');
  return Object.hasOwn(NAMES, above) ? (above as Page) : null;
});

/** Changes the page at once. The address follows. */
export function goTo(next: Page): void {
  const from = page.peek();
  // Only links lead back to what is under way already, so it ends where it began.
  if (next === shown) isOver = false;
  if (isNow(next) && next !== from) origins[sectionOf(next)] = isNow(from) ? parent.peek()! : from;
  page.value = next;
}

/** Where a link leads. Unlike `goTo`, nothing begins there. */
export const follow = (next: Page): void => void (page.value = next);

/** A click that means this tab, and not a new one. */
export const isPlain = ({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent): boolean => button === 0 && !(metaKey || ctrlKey || shiftKey || altKey);

/** What is on the screen is over, so nobody should come back to it. */
let isOver = false;

/**
 * What was under way in a section is over. The page where it began comes back, or another one. Nothing happens if the
 * user is somewhere else already.
 */
export function leaveNow(of: Section, next = origins[of] ?? (of as Page)): void {
  if (page.peek() !== `${of}/now`) return;
  isOver = true;
  page.value = next;
}

/**
 * Where a tap on a section leads: to what is under way there, to the page that was open there last, and from there to
 * the first one.
 */
export function pageOf(target: Section, isUnderWay: boolean): Page {
  if (isUnderWay) return `${target}/now` as Page;
  const isHere = section.value === target;
  if (target === 'progress') return isHere ? (parent.value ?? page.value) : (latest.progress ?? 'progress/goal');
  return (!isHere && target === 'train' && latest.train) || target;
}

/** To the page above. If the user came from there, it is as they left it. */
export function goUp(): void {
  const above = parent.peek();
  if (above && entry.before === above) history.back();
  else if (above) goTo(above);
}

/** What the browser keeps with an address. */
interface Entry {
  /** Counts up, which tells back from forward. */
  at: number;
  before: Page | null;
}

let entry: Entry = (history.state as Entry | null) ?? { at: 0, before: null };
// After a reload, a training still ends where it began.
if (isNow(atStart) && entry.before && !isNow(entry.before)) origins[sectionOf(atStart)] = entry.before;
/** How far each address was scrolled. */
const scrolled = new Map<number, number>();

export type Direction = 'in' | 'out' | 'left' | 'right';
export interface Move {
  from: Page;
  to: Page;
  direction: Direction;
  /** Where the new page is scrolled to. */
  top: number;
}

let onMove: (move: Move) => void = () => {};
/** Hears about every other page before it is drawn. */
export const whenMoving = (listener: typeof onMove): void => void (onMove = listener);

const TABS: Page[] = ['progress/goal', 'progress/solves', 'progress/algorithms'];
const depth = (path: Page) => (isNow(path) ? 4 : TABS.includes(path) ? 1 : path.split('/').length);

/** Pages lie next to each other like the sections in the navigation, and the others are behind them. */
function directionOf(from: Page, to: Page): Direction {
  const [a, b] = [SECTIONS.indexOf(sectionOf(from)), SECTIONS.indexOf(sectionOf(to))];
  if (a !== b) return b > a ? 'right' : 'left';
  if (depth(from) !== depth(to)) return depth(to) > depth(from) ? 'in' : 'out';
  return TABS.indexOf(to) >= TABS.indexOf(from) ? 'right' : 'left';
}

let shown = page.peek();
/** The browser is on its way back to an address, which takes it a moment. */
let isReturning = false;
const write = (method: 'pushState' | 'replaceState', next: Entry, path: Page) => {
  entry = next;
  history[method](next, '', `#${path}`);
};
write('replaceState', entry, shown);

page.subscribe((next) => {
  if (next === shown) return;
  const from = shown;
  // Games end when somebody leaves them. Everything else waits, and the back button leads to it again.
  const wasLast = isOver || (isNow(from) && sectionOf(from) === 'games');
  shown = next;
  isOver = false;
  scrolled.set(entry.at, window.scrollY);
  let top = 0;
  const state = history.state as Entry | null;
  if (isReturning) {
    // The address follows as soon as the browser is there.
  } else if (read() === next && state?.at !== entry.at) {
    // The user followed a link or went back, and the address is there already.
    if (state) {
      entry = state;
      top = scrolled.get(state.at) ?? 0;
    } else write('replaceState', { at: entry.at + 1, before: from }, next);
  } else if (wasLast) {
    if (entry.before === next) {
      top = scrolled.get(entry.at - 1) ?? 0;
      entry = { at: entry.at - 1, before: null };
      isReturning = true;
      history.back();
    } else write('replaceState', entry, next);
  } else write('pushState', { at: entry.at + 1, before: from }, next);

  if (!isNow(next)) latest[sectionOf(next)] = TABS.find((tab) => next.startsWith(`${tab}/`)) ?? next;
  onMove({ from, to: next, direction: directionOf(from, next), top });
});

window.addEventListener('hashchange', () => {
  const next = read();
  const state = history.state as Entry | null;
  if (isReturning) {
    isReturning = false;
    entry = state ?? entry;
    // The user didn't wait for it.
    if (next !== shown) write('pushState', { at: entry.at + 1, before: next }, shown);
    return;
  }
  // Another address of the same page, or the one that `history.back` has just brought back.
  if (next === shown) return state ? void (entry = state) : write('replaceState', { at: entry.at + 1, before: entry.before }, next);
  // The window that is open belongs to the page before.
  closeWindows();
  page.value = next;
});
