import { batch, computed, signal } from '@preact/signals';
import { applyTurn } from '../cube/model';
import type { TacticTry } from '../data/records';
import { addTactic, changeSettings, settings, tactics } from '../data/store';
import type { Puzzle } from '../tactics/puzzle';
import { DAILY, FIRST_RATING, nextWish, ratingsOf, streakOf, triesOn } from '../tactics/rating';
import type { Theme } from '../tactics/themes';
import { TacticTrainer } from '../tactics/trainer';
import { trainingHold } from '../train/hold';
import { AFTERWARDS, ALL_THE_WAY, HALF_WAY } from '../train/signs';
import { KEEP, isTraining, keepApart, register, replaceOthers } from './asides';
import { practiceDay } from './clock';
import { cube, highlight, isReceiving, learnTop, pretend, pretendTurn, seenByUser, stopDemo, stopPretending, type TurnReceiver } from './cube';
import { tell } from './parts';
import { playTurns, stopPlaying } from './playback';
import { goTo, trainArea } from './route';
import { SignListener } from './signs';
import { scrambler } from './timer';

/** Puzzles, one after the other. */
export interface TacticRun {
  id: string;
  /** Null while the next one is on its way. */
  puzzle: Puzzle | null;
  /** The try whose puzzle is on its way, if it isn't a new one. */
  wanted: TacticTry | null;
  /** The puzzle was up before, so it doesn't change the rating. */
  isReplay: boolean;
  /** The first try is still open. */
  isFirst: boolean;
  /** The puzzle is solved, and nothing happens until the user asks for what comes next. */
  isDone: boolean;
  /** How the first try went. */
  result: TacticTry | null;
  /** The rating before and after it. */
  before: number;
  after: number;
  /** Noted tries of this session, oldest first. */
  tries: string[];
}

export const tacticRun = signal<TacticRun | null>(null);

export const trainer = new TacticTrainer(answer, seenByUser);
const updates = signal(0);
/** The trainer for a component that has to redraw with every change of it. */
export function watchTactic(): TacticTrainer {
  updates.value;
  return trainer;
}
function update(): void {
  updates.value++;
  if (tacticRun.value && cube.value) highlight(trainer.lit);
}

/** After every puzzle, oldest first. */
export const ratings = computed(() => ratingsOf(tactics.value));
export const rating = computed(() => ratings.value.at(-1) ?? FIRST_RATING);
export const triesToday = computed(() => triesOn(tactics.value, practiceDay.value));
export const leftToday = computed(() => Math.max(0, DAILY - triesToday.value.length));
export const streak = computed(() => streakOf(tactics.value, practiceDay.value));

const newRun = (): TacticRun => ({
  id: crypto.randomUUID(),
  puzzle: null,
  wanted: null,
  isReplay: false,
  isFirst: true,
  isDone: false,
  result: null,
  before: rating.value,
  after: rating.value,
  tries: [],
});

const training = register({
  isOpen: () => !!tacticRun.value,
  parting: () => '',
  close: endTactics,
});

export function startTactics(replay?: TacticTry): void {
  batch(() => {
    const parting = replaceOthers(training);
    if (parting) tell(parting);
    trainArea.value = 'tactics';
    goTo('train');
    if (!tacticRun.value) tacticRun.value = newRun();
    void choose(replay);
  });
}

export function endTactics(): void {
  batch(() => {
    halt();
    tacticRun.value = null;
    stopPretending();
    highlight(null);
    update();
  });
}

let request = 0;
let restTimer = 0;

function halt(): void {
  request++;
  clearTimeout(restTimer);
  signs.stop();
  stopPlaying();
  stopDemo();
  trainer.stop();
}

/** Brings up another puzzle, or one from before. */
async function choose(replay?: TacticTry): Promise<void> {
  halt();
  const mine = request;
  tacticRun.value = { ...tacticRun.value!, puzzle: null, wanted: replay ?? null, isReplay: !!replay, isFirst: true, isDone: false, result: null, before: rating.value, after: rating.value };
  update();
  if (!isReceiving(tacticReceiver)) return;
  const puzzle = replay
    ? await scrambler.puzzleFrom(replay)
    : await scrambler.puzzle({ ...nextWish(tactics.value, settings.value.tactics), cross: settings.value.cross });
  if (mine !== request || !tacticRun.value) return;
  batch(() => {
    if (!puzzle) {
      tell("This puzzle can't be read any more. Here is a new one.");
      return void choose();
    }
    tacticRun.value = { ...tacticRun.value!, puzzle, wanted: null };
    show();
  });
}

/** Puts the puzzle on the screen. The cube in the hands stays as it is. */
function show(): void {
  const { puzzle, isFirst, isDone, isReplay } = tacticRun.value!;
  if (!cube.value || !puzzle || isDone) return update();
  trainer.begin(puzzle, trainingHold(puzzle.cross), isFirst && !isReplay);
  pretend(trainer.position, trainer.hold);
  update();
}

/** The first try is over. */
function answer(solved: boolean): void {
  const now = tacticRun.value!;
  const { theme, turns, level, start, cross, slot } = now.puzzle!;
  const item: TacticTry = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    theme,
    turns,
    level,
    solved,
    start,
    cross,
    ...(slot ? { slot } : {}),
  };
  void addTactic(item);
  tacticRun.value = { ...now, isFirst: false, result: item, after: rating.value, tries: [...now.tries, item.id] };
}

export const nextTactic = (): void => void (tacticRun.value?.puzzle && batch(() => void choose()));

/** The same puzzle once more, only for practice. */
export function again(): void {
  const now = tacticRun.value;
  if (!now?.puzzle || !now.isDone) return;
  batch(() => {
    signs.stop();
    stopPlaying();
    tacticRun.value = { ...now, isDone: false, isFirst: false };
    show();
  });
}

export function startOver(): void {
  if (trainer.phase !== 'try') return;
  batch(() => {
    clearTimeout(restTimer);
    trainer.startOver();
    pretend(trainer.position, trainer.hold);
    update();
  });
}

export function showSolution(): void {
  // Without a cube, nobody could see it.
  if (!cube.value || trainer.phase !== 'try') return;
  batch(() => {
    clearTimeout(restTimer);
    trainer.show();
    pretend(trainer.position, trainer.hold);
    update();
  });
}

/** Plays the solution once the puzzle is done. */
export function playSolution(): void {
  const { puzzle, isDone } = tacticRun.value ?? {};
  if (puzzle && isDone) playTurns(puzzle.start, trainer.best, trainer.hold, () => pretend(trainer.position, trainer.hold));
}

export function changeTheme(theme: Theme | 'mix'): void {
  batch(() => {
    changeSettings({ tactics: theme });
    const now = tacticRun.value;
    if (!now || now.isReplay) return;
    // Also if a puzzle of the kind before is still on its way.
    if (now.puzzle ? now.isFirst && !trainer.turns.length : !now.isDone) void choose();
  });
}

const signs = new SignListener(
  (turn) => trainer.seen(turn, AFTERWARDS),
  (face, count) => {
    if (face === 'B' && count === ALL_THE_WAY) endTactics();
    else if (count < HALF_WAY) return;
    else if (face === 'U') nextTactic();
    else if (face === 'D') again();
    else if (face === 'L') playSolution();
  },
);

/** So long, the last turn can still be taken back. */
export const REST = 2500;

export const tacticReceiver: TurnReceiver = {
  turn(turn) {
    batch(() => {
      const now = tacticRun.value;
      if (now?.isDone) {
        if (stopPlaying()) pretend(trainer.position, trainer.hold);
        return signs.turn(turn);
      }
      if (trainer.phase !== 'try') return;
      clearTimeout(restTimer);
      const { position: before, miss } = trainer;
      learnTop(turn, trainer.hold);
      trainer.turn(turn);
      if (trainer.wish === 'skip') return void choose();
      if (trainer.miss !== miss && trainer.miss) return missed();
      if (trainer.position === before) return;
      // A full turn may have changed more than this turn does, such as going back to the start.
      if (trainer.position === applyTurn(before, turn)) pretendTurn(turn, trainer.position);
      else pretend(trainer.position, trainer.hold);
      if (trainer.isSolved) {
        tacticRun.value = { ...tacticRun.value!, isDone: true, isFirst: false };
        signs.start();
      } else if (trainer.isOver) {
        restTimer = window.setTimeout(() => {
          batch(() => {
            trainer.rest();
            missed();
          });
        }, REST);
      }
      update();
    });
  },
  moved() {
    const now = tacticRun.value;
    if (!now) return;
    // The puzzle starts over, so the turns from before don't count as a try.
    clearTimeout(restTimer);
    batch(() => {
      if (now.isDone) {
        signs.start();
        if (trainer.phase === 'done' && cube.value) pretend(trainer.position, trainer.hold);
        return update();
      }
      if (!now.puzzle) void choose(now.wanted ?? undefined);
      else show();
    });
  },
  handOver: () => tacticReceiver.moved(),
};

/** The cube on the screen goes back to where the puzzle began. */
function missed(): void {
  pretend(trainer.position, trainer.hold);
  update();
}

/** Called when another page takes over. The puzzle is there again when the user comes back. */
export function leaveTactics(): void {
  // A puzzle that is still on its way must not appear on another page.
  request++;
  clearTimeout(restTimer);
  signs.stop();
  stopPlaying();
  stopDemo();
  stopPretending();
  highlight(null);
}

const fresh = () => newRun();
const own = keepApart<TacticRun | null>({
  read: () => tacticRun.value,
  stop: halt,
  write(next) {
    // A result that was on the screen is gone, but its try is noted.
    tacticRun.value = next?.isDone ? { ...next, puzzle: null, isDone: false } : next;
    update();
  },
  fresh: (kind, now) => (kind === 'demo' && now ? fresh() : null),
  back: (kept, latest, from) => kept ?? (from === 'demo' && latest ? fresh() : null),
});

const SAVED = 'cube-timer.tactics';

globalThis.addEventListener?.('pagehide', () => {
  try {
    const run = own();
    if (run) sessionStorage.setItem(SAVED, JSON.stringify({ run, at: Date.now() }));
    else sessionStorage.removeItem(SAVED);
  } catch {
    // Then the next visit begins with another puzzle.
  }
});

/** Goes on with the puzzle from before the page was loaded again. */
export function resumeTactics(): void {
  try {
    const { at, run } = JSON.parse(sessionStorage.getItem(SAVED) ?? '{}');
    if (!at || Date.now() - at > KEEP || isTraining()) return;
    tacticRun.value = run.isDone ? { ...run, puzzle: null, isDone: false } : run;
    trainArea.value = 'tactics';
  } catch {
    tacticRun.value = null;
  }
}
