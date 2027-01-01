import { batch, signal } from '@preact/signals';
import { caseById } from '../algs/library';
import { applyTurns, type Facelets } from '../cube/model';
import { sameHold, type Hold } from '../cube/geometry';
import { resolve } from '../cube/notation';
import { chosenAlg } from '../data/cases';
import { settings } from '../data/store';
import type { DrillResult } from '../train/drill';
import { trainingHold } from '../train/hold';
import { Lesson, type LessonState } from '../train/lesson';
import { randomTarget } from '../train/setup';
import { AFTERWARDS, ALL_THE_WAY, HALF_WAY } from '../train/signs';
import { KEEP, isBusy, keepApart, register, replaceOthers } from './asides';
import { cube, highlight, isReceiving, lookAt, stopDemo, stopPretending, type TurnReceiver } from './cube';
import { trainCases } from './drill';
import { Hands } from './hands';
import { tell } from './parts';
import { goTo, leaveNow } from './route';
import { SignListener } from './signs';

export interface LessonRun {
  /** What to learn, one case after the other. */
  cases: string[];
  /** Which of them is on. */
  at: number;
  /** How that case looks. It stays the same for the whole lesson. */
  start: Facelets;
  lesson: Lesson;
  /** What the last run was like. */
  last: 'right' | 'helped' | 'wrong' | null;
  /** After the last run, the cube wasn't held like at its start any more. */
  isTipped: boolean;
}

export const lessonRun = signal<LessonRun | null>(null);
/** Counts changes of the lesson. */
const updates = signal(0);
/** The lesson for a component that has to redraw with every change of it. */
export function watchLesson(): LessonRun {
  updates.value;
  return lessonRun.value!;
}
function update(): void {
  updates.value++;
  if (lessonRun.value && isReceiving(lessonReceiver)) lookAt(currentCase(), hold());
}

const hands = new Hands({ onDone: (result) => finishRun(result) });
export const { drill } = hands;

/** For whatever happens after a short while. */
let timer = 0;
/** The run is over, and the cube on the screen goes back to the start in a moment. */
let isBetween = false;

const training = register({
  isOpen: () => !!lessonRun.value,
  name: () => `${currentCase().label}, in parts`,
  parting() {
    const { lesson } = lessonRun.value!;
    return lesson.part > 0 || !lesson.isShown ? `This replaces your lesson for ${currentCase().label}.` : '';
  },
  close: endLessons,
});

/** Learns the algorithms of these cases, one after the other. */
export function learnCases(ids: string[]): void {
  if (!ids.length) return;
  batch(() => {
    const parting = replaceOthers(training);
    if (parting) tell(parting);
    goTo('train/now');
    begin(ids, 0);
  });
}

export function endLessons(): void {
  batch(() => {
    halt();
    lessonRun.value = null;
    leaveNow('train');
  });
}

/** Called when another page takes over. The lesson goes on with the same part when the user comes back. */
export function leaveLesson(): void {
  halt();
  highlight(null);
  stopPretending();
}

function halt(): void {
  clearTimeout(timer);
  isBetween = false;
  signs.stop();
  stopDemo();
  drill.stop();
}

export const currentCase = () => caseById(lessonRun.value!.cases[lessonRun.value!.at])!;

const hold = (): Hold => trainingHold(settings.value.cross);

function startOf(cases: string[], at: number): LessonRun {
  const item = caseById(cases[at])!;
  const alg = chosenAlg(item);
  return { cases, at, start: randomTarget(item, alg, hold(), 0), lesson: new Lesson(alg), last: null, isTipped: false };
}

function begin(cases: string[], at: number): void {
  halt();
  lessonRun.value = startOf(cases, at);
  showRun();
}

/** From the start of the case, with the parts so far. */
function showRun(): void {
  clearTimeout(timer);
  isBetween = false;
  const { lesson, start } = lessonRun.value!;
  if (!cube.value || !isReceiving(lessonReceiver)) return update();
  const { run: alg } = lesson;
  const goal = { facelets: applyTurns(start, resolve(lesson.moves, hold()).turns) };
  hands.show({ item: currentCase(), alg, known: [alg], showAlg: false, isRetry: false, goal }, start);
  update();
}

/** So long, the end of a run stays on the screen. */
const PAUSE = 650;

function finishRun({ outcome }: DrillResult): void {
  const { lesson } = lessonRun.value!;
  const isRight = outcome === 'solved';
  const isTipped = !sameHold(resolve(lesson.moves, hold()).hold, hold());
  lesson.complete(isRight);
  lessonRun.value = { ...lessonRun.value!, last: isRight ? 'right' : 'helped', isTipped };
  if (lesson.isKnown) return signs.start();
  isBetween = true;
  timer = window.setTimeout(showRun, PAUSE);
}

/** The parts so far work. Nothing happens until the user says what comes next. */
export const isWaiting = (): boolean => !!lessonRun.value?.lesson.isKnown;

/** The next part, the next case, or training what was learned. */
export function next(): void {
  const { cases, at, lesson } = lessonRun.value!;
  batch(() => {
    signs.stop();
    if (lesson.next()) {
      lessonRun.value = { ...lessonRun.value!, last: null };
      showRun();
    } else if (at + 1 < cases.length) begin(cases, at + 1);
    else {
      endLessons();
      trainCases(cases);
    }
  });
}

/** Once more from memory. */
export function repeat(): void {
  batch(() => {
    signs.stop();
    lessonRun.value!.lesson.repeat();
    lessonRun.value = { ...lessonRun.value!, last: null };
    showRun();
  });
}

export function reveal(): void {
  drill.reveal();
  update();
}

/** Back to the start of the case, because this run went wrong. */
export function restart(): void {
  if (drill.phase !== 'case') return;
  batch(() => {
    lessonRun.value!.lesson.fail();
    lessonRun.value = { ...lessonRun.value!, last: 'wrong' };
    showRun();
  });
}

/** After a wrong turn, whoever doesn't notice it that long gets help. */
const HESITATION = 900;

function helpOut(): void {
  if (drill.phase !== 'case' || !drill.guide!.fix.length) return;
  if (drill.isLost) restart();
  else if (!drill.revealed) reveal();
}

const signs = new SignListener(
  (turn) => drill.seen(turn, AFTERWARDS).face,
  (face, count) => {
    if (face === 'B' && count === ALL_THE_WAY) endLessons();
    else if (face === 'U' && count >= HALF_WAY) next();
    else if (face === 'D' && count >= HALF_WAY) repeat();
  },
);

export const lessonReceiver: TurnReceiver = {
  turn(turn, cubeTime, hostTime) {
    if (!lessonRun.value) return;
    batch(() => {
      if (signs.isEcho(turn)) return;
      if (isWaiting()) return void signs.turn(turn);
      // Whoever is quick begins the next run before the cube on the screen has gone back.
      if (isBetween) showRun();
      clearTimeout(timer);
      const { hold } = drill;
      hands.turn(turn, cubeTime, hostTime);
      const { wantsSkip, wantsAgain } = drill;
      if (wantsSkip || wantsAgain) {
        if (wantsSkip) next();
        else restart();
        signs.follow(turn);
      } else {
        hands.turnPicture(hold);
        if (drill.phase === 'case' && drill.guide!.fix.length) {
          // A layer that goes all the way round looks like a wrong turn at first.
          timer = window.setTimeout(helpOut, drill.asking ? 2 * HESITATION : HESITATION);
        }
      }
      update();
    });
  },
  rotated(rotation, at) {
    if (hands.rotated(rotation, at)) update();
  },
  moved() {
    if (!lessonRun.value) return;
    batch(() => {
      if (isWaiting()) signs.start();
      else showRun();
      update();
    });
  },
  handOver: () => lessonReceiver.moved(),
};

const own = keepApart<LessonRun | null>({
  read: () => lessonRun.value,
  stop: halt,
  write(next) {
    lessonRun.value = next;
    update();
  },
  // Whoever tries it without a cube learns the same algorithm.
  fresh: (kind, now) => (kind === 'demo' && now ? startOf(now.cases, now.at) : null),
  back: (kept, latest, from) => kept ?? (from === 'demo' && latest ? startOf(latest.cases, latest.at) : null),
});

const SAVED = 'cube-timer.lesson';

interface SavedLesson extends Pick<LessonRun, 'cases' | 'at' | 'start'> {
  lesson: LessonState;
  /** When the page was closed. */
  time: number;
}

globalThis.addEventListener?.('pagehide', () => {
  try {
    const now = own();
    if (!now) return sessionStorage.removeItem(SAVED);
    const { cases, at, start, lesson } = now;
    sessionStorage.setItem(SAVED, JSON.stringify({ cases, at, start, lesson: lesson.save(), time: Date.now() } satisfies SavedLesson));
  } catch {
    // Then it starts over.
  }
});

/** Goes on with the lesson from before the page was loaded again. */
export function resumeLesson(): void {
  try {
    const { cases, at, start, lesson, time } = JSON.parse(sessionStorage.getItem(SAVED) ?? '{}') as Partial<SavedLesson>;
    if (!cases || at === undefined || !start || !lesson || !time || Date.now() - time > KEEP || isBusy()) return;
    // A newer version of the app may not know all of the cases, or have another algorithm for this one.
    if (!cases.every((id) => caseById(id)) || chosenAlg(caseById(cases[at])!) !== lesson.alg) return;
    lessonRun.value = { cases, at, start, lesson: Lesson.resume(lesson), last: null, isTipped: false };
  } catch {
    lessonRun.value = null;
  }
}
