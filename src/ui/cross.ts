import { batch, computed, signal } from '@preact/signals';
import { isPassed, isGood, LEVELS, randomLength, recentTries } from '../cross/levels';
import { crossRoute, crossSetup } from '../cross/table';
import { CrossTrainer, type CrossResult } from '../cross/trainer';
import type { Face } from '../cube/geometry';
import { applyTurns, asMade, type Facelets, type Turn } from '../cube/model';
import type { CrossTry } from '../data/records';
import { addCross, changeSettings, crosses, place, settings } from '../data/store';
import type { Recording } from '../timer/recording';
import { AFTERWARDS, ALL_THE_WAY, HALF_WAY } from '../train/signs';
import { KEEP, isBusy, keepApart, register, replaceOthers } from './asides';
import { trainingHold } from '../train/hold';
import { confirmHold, cube, expectHold, facelets, isReceiving, learnPicture, learnTop, seenByUser, stopDemo, stopPretending, type TurnReceiver } from './cube';
import { tell } from './parts';
import { playTurns, stopPlaying } from './playback';
import { goTo, leaveNow, page } from './route';
import { SignListener } from './signs';
import { playAlways } from './sound';

/** A cross training that is going on. */
export interface CrossRun {
  /** Noted in all of its tries. */
  id: string;
  /** Oldest first. */
  tries: CrossTry[];
  /** Position of the current cross. Null as long as none is chosen. */
  start: Facelets | null;
  /** Its colour and level. The settings may change in another tab. */
  cross: Face;
  level: number;
  /** The user has tried this cross before, or its solution was on screen. */
  isRepeat: boolean;
  /** Tries at the current cross that were broken off, oldest first. */
  earlier: Recording[];
  /** The current cross is solved. Its result stays until the user asks for what comes next. */
  isDone: boolean;
}

export const crossRun = signal<CrossRun | null>(null);
/** The training that just ended, for its summary. */
export const endedCross = signal<CrossRun | null>(null);

export const crossTrainer = new CrossTrainer(trainingHold(settings.value.cross), finish, undefined, seenByUser);
/** Counts changes of the trainer. */
const updates = signal(0);
const update = () => void updates.value++;
/** The trainer for a component that has to redraw with every change of it. */
export function watchCross(): typeof crossTrainer {
  updates.value;
  return crossTrainer;
}

/** The user trains with closed eyes. These crosses have their own levels. */
export const isBlind = computed(() => settings.value.crossEyes === 'closed');
export const level = computed(() => (isBlind.value ? settings.value.blindLevel : settings.value.crossLevel));
const since = computed(() => (isBlind.value ? settings.value.blindSince : settings.value.crossSince));

/** The latest tries that count for the level. */
export const levelTries = computed(() => recentTries(crosses.value, level.value, since.value, isBlind.value));
/** The user is good enough for the next level, which comes with the next cross. */
export const isLevelDone = computed(() => level.value < LEVELS.length - 1 && isPassed(levelTries.value));

function changeLevel(next: number): void {
  const now = new Date().toISOString();
  changeSettings(isBlind.value ? { blindLevel: next, blindSince: now } : { crossLevel: next, crossSince: now });
}

export function setLevel(next: number): void {
  if (next === level.value) return;
  changeLevel(next);
  const now = crossRun.value;
  // The result on the screen can stay there.
  if (!now || now.isDone) return;
  choose();
}

const newRun = (): CrossRun => ({
  id: crypto.randomUUID(),
  tries: [],
  start: null,
  cross: settings.value.cross,
  level: level.value,
  isRepeat: false,
  earlier: [],
  isDone: false,
});

const training = register({
  isOpen: () => !!crossRun.value,
  name: () => 'Cross',
  parting: () => (crossRun.value!.tries.length ? `This replaces your cross training.${place.value === 'demo' ? '' : ' Its results are saved.'}` : ''),
  close() {
    halt();
    crossRun.value = null;
  },
});

export function startCross(eyes = settings.value.crossEyes): void {
  batch(() => {
    const parting = replaceOthers(training);
    if (parting) tell(parting);
    if (eyes !== settings.value.crossEyes) changeSettings({ crossEyes: eyes });
    endedCross.value = null;
    crossRun.value = newRun();
    goTo('train/now');
    choose();
  });
}

const ownRun = keepApart<CrossRun | null>({
  read: () => crossRun.value,
  stop() {
    if (crossRun.value && !crossRun.value.isDone) keepForLater();
    halt();
    endedCross.value = null;
  },
  write(next) {
    crossRun.value = next;
    update();
  },
  fresh: (kind, now) => (kind === 'demo' && now ? newRun() : null),
  back: (kept, latest, from) => kept ?? (from === 'demo' && latest ? newRun() : null),
});

const SAVED = 'cube-timer.cross';

/** Notes what is under way, so that it goes on after the page was loaded again. */
function save(): void {
  const now = ownRun();
  try {
    if (now) {
      const isRepeat = now.isRepeat || (place.value === 'own' && !now.isDone && crossTrainer.revealed);
      sessionStorage.setItem(SAVED, JSON.stringify({ ...now, isRepeat, tries: now.tries.map(({ id }) => id), at: Date.now() }));
    } else sessionStorage.removeItem(SAVED);
  } catch {
    // Then it starts over. The tries are stored anyway.
  }
}
globalThis.addEventListener?.('pagehide', save);

/** Goes on with what was under way before the page was loaded again. Needs the stored tries. */
export function resumeCross(): void {
  try {
    const { at, id, tries, start, cross, level, isRepeat, earlier, isDone } = JSON.parse(sessionStorage.getItem(SAVED) ?? '{}');
    if (!at || Date.now() - at > KEEP || isBusy()) return;
    const known = new Map(crosses.value.map((item) => [item.id, item]));
    crossRun.value = { id, start, cross, level, isRepeat, earlier: earlier ?? [], isDone, tries: tries.flatMap((one: string) => known.get(one) ?? []) };
  } catch {
    // Nothing to go on with, or it can't be read.
  }
}

// A summary is for the moment after the training.
page.subscribe((next) => void (next !== 'train/cross' && (endedCross.value = null)));

export function endCross(): void {
  const now = crossRun.value;
  if (!now) return;
  batch(() => {
    halt();
    endedCross.value = now.tries.length ? now : null;
    crossRun.value = null;
    update();
    leaveNow('train', 'train/cross');
  });
}

/** Stops whatever the trainer does or waits for. */
function halt(): void {
  signs.stop();
  clearTimeout(restTimer);
  stopPlaying();
  stopDemo();
  crossTrainer.stop();
}

/** Chooses another cross. */
function choose(): void {
  const now = crossRun.value!;
  crossRun.value = { ...now, start: null, isRepeat: false, earlier: [], isDone: false };
  prepare();
}

/** Leads the cube to the current cross. */
function prepare(): void {
  halt();
  if (!cube.value || !isReceiving(crossReceiver)) return update();
  stopPretending();
  const now = crossRun.value!;
  const { cross } = settings.value;
  // With another colour, the cross from before is a different one.
  if (now.cross !== cross) Object.assign(now, { start: null, isRepeat: false, earlier: [] });
  if (!now.start) Object.assign(now, { cross, level: level.value });
  const hold = trainingHold(cross);
  const from = facelets.value;
  const turns = now.start ? crossRoute(from, now.start, cross) : crossSetup(from, cross, randomLength(LEVELS[now.level]));
  // The rest of the cube doesn't matter, so the same cross may look a little different.
  now.start = applyTurns(from, turns);
  crossTrainer.begin(from, hold, turns, isBlind.value);
  expectHold(hold);
  update();
}

export function next(): void {
  if (!crossRun.value?.isDone) return;
  batch(() => {
    if (isLevelDone.value) changeLevel(level.value + 1);
    choose();
  });
}

/** The same cross once more. */
export function repeat(): void {
  const now = crossRun.value;
  if (!now?.isDone) return;
  batch(() => {
    crossRun.value = { ...now, isRepeat: true, isDone: false };
    prepare();
  });
}

export function skip(): void {
  if (crossRun.value && !crossRun.value.isDone) batch(choose);
}

/** Another try at the current cross. Whoever has begun or seen the way knows more about it than at the first look. */
export function startOver(): void {
  if (!crossRun.value || crossRun.value.isDone) return;
  batch(() => {
    if (crossTrainer.revealed || (crossTrainer.isRunning && crossTrainer.turns.length)) noteRepeat();
    keepUnfinished();
    prepare();
  });
}

const noteRepeat = () => void (crossRun.value = { ...crossRun.value!, isRepeat: true });

/** The turns of a try that is broken off are kept with the one that ends the cross. */
function keepUnfinished(): void {
  const { unfinished } = crossTrainer;
  if (unfinished) crossRun.value = { ...crossRun.value!, earlier: [...crossRun.value!.earlier, unfinished] };
}

/** Something comes in between. Whoever has seen the way knows it when the same cross is up again. */
function keepForLater(): void {
  if (crossTrainer.revealed) noteRepeat();
  keepUnfinished();
}

function goOn(): void {
  keepForLater();
  prepare();
}

export function reveal(): void {
  crossTrainer.reveal();
  update();
}

function finish(result: CrossResult): void {
  const now = crossRun.value!;
  const item: CrossTry = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    session: now.id,
    cross: now.cross,
    level: now.level,
    ...result,
    ...(now.isRepeat ? { isRepeat: true } : {}),
    ...(crossTrainer.isBlind ? { isBlind: true } : {}),
    ...(now.earlier.length ? { earlier: now.earlier } : {}),
  };
  if (crossTrainer.isBlind && result.outcome !== 'helped') void playAlways(result.outcome);
  void addCross(item);
  crossRun.value = { ...now, tries: [...now.tries, item], earlier: [], isDone: true };
  signs.start();
}

/** With closed eyes, hands that rest this long are done, or lost. */
export const REST = 5000;
let restTimer = 0;

/** Opens the eyes: the cross counts as missed. */
export function openEyes(): void {
  clearTimeout(restTimer);
  batch(() => {
    crossTrainer.giveUp();
    update();
  });
}

/** Between two crosses, turns of the cube tell what to do next. */
const signs = new SignListener(
  (turn) => crossTrainer.seen(turn, AFTERWARDS),
  (face, count) => {
    if (face === 'B' && count === ALL_THE_WAY) endCross();
    else if (count < HALF_WAY) return;
    else if (face === 'U') next();
    else if (face === 'D') repeat();
    else if (face === 'L') showWay();
  },
);

export const crossReceiver: TurnReceiver = {
  turn(turn, cubeTime, hostTime) {
    batch(() => {
      if (stopPlaying()) stopPretending();
      if (crossRun.value?.isDone) signs.turn(turn);
      const { phase } = crossTrainer;
      // The hand went on after the cross had started over, so the cube has to be brought back.
      if (signs.isEcho(turn) && phase === 'plan') return prepare();
      if (phase === 'plan' || phase === 'solve') learnTop(turn, crossTrainer.hold);
      else if (phase === 'setup') learnPicture(turn, crossTrainer.hold);
      clearTimeout(restTimer);
      crossTrainer.turn(turn, cubeTime, hostTime);
      if (crossTrainer.isInTheDark) restTimer = window.setTimeout(openEyes, REST);
      if (crossTrainer.wish === 'skip') return skip();
      if (crossTrainer.wish === 'again') {
        signs.follow(turn);
        return startOver();
      }
      if (crossTrainer.isUntimed) {
        tell('The connection was gone during this cross, so its time is unknown. Try it once more.');
        crossTrainer.isUntimed = false;
        return goOn();
      }
      if (phase === 'setup' && crossTrainer.isLost) return prepare();
      if (phase === 'setup' && crossTrainer.phase === 'plan') confirmHold(crossTrainer.hold);
      update();
    });
  },
  moved() {
    const now = crossRun.value;
    if (!now) return;
    batch(() => {
      if (now.isDone) {
        halt();
        signs.start();
        expectHold(trainingHold(settings.value.cross));
        return update();
      }
      goOn();
    });
  },
  handOver: () => crossReceiver.moved(),
};

/** Called when another page takes over. The training goes on with the same cross when the user comes back. */
export function leaveCross(): void {
  if (crossRun.value && !crossRun.value.isDone) keepForLater();
  halt();
  stopPretending();
}

/** The shortest way that the result shows: the user's own turns if no way is shorter. */
export function shortestWay(): { turns: Turn[]; isOwn: boolean } {
  const { turns, best, revealed } = crossTrainer;
  const last = lastTry.value;
  const own = asMade(turns);
  const isOwn = last?.outcome === 'solved' && last.turns <= last.best && !revealed && own.length > 0;
  return { turns: isOwn ? own : best, isOwn };
}

/** Plays the shortest way on the screen. The cube in the hands stays as it is. */
export function showWay(): void {
  const { start, hold } = crossTrainer;
  const { turns } = shortestWay();
  if (crossRun.value?.isDone && turns.length) playTurns(start, turns, hold, stopPretending);
}

/** The latest result, unless it was a guest's. */
export const lastTry = computed(() => {
  const last = crossRun.value?.tries.at(-1);
  return last && crosses.value.some(({ id }) => id === last.id) ? last : null;
});
export const isLastGood = computed(() => !!lastTry.value && isGood(lastTry.value));
