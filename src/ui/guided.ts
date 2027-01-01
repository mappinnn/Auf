import { batch, computed, signal } from '@preact/signals';
import type { AlgCase } from '../algs/library';
import { sameHold, type Hold } from '../cube/geometry';
import { SOLVED, type Facelets, type Turn } from '../cube/model';
import { chosenAlg } from '../data/cases';
import type { GuidedSolve, GuidedStep } from '../data/records';
import { addGuided, changeSettings, choices, guided, settings } from '../data/store';
import { GuidedCourse, type Help, type SavedCourse } from '../guide/course';
import { easyAlg } from '../guide/pairs';
import type { Recording } from '../timer/recording';
import { trainingHold } from '../train/hold';
import { AFTERWARDS, ALL_THE_WAY, HALF_WAY } from '../train/signs';
import { KEEP, isBusy, keepApart, register, replaceOthers } from './asides';
import { cube, expectHold, facelets, highlight, isReceiving, learnPicture, learnTop, seenByUser, stopDemo, stopPretending, type TurnReceiver } from './cube';
import { tell } from './parts';
import { goTo, leaveNow } from './route';
import { SignListener } from './signs';
import { SCRAMBLE_HOLD, scrambler } from './timer';

/** A guided solve that is going on, or its result. */
export interface GuidedRun {
  id: string;
  /** Starts with the cube as it is instead of a scramble. */
  isAsIs: boolean;
  /** The solve is over, and its result stays until the user asks for what comes next. */
  result: GuidedSolve | null;
}

export const guidedRun = signal<GuidedRun | null>(null);

const HELP: Record<string, Help> = { ask: 0, look: 1, turns: 2 };

/** The algorithm the app shows for a case, and the trainer as well unless it has slices. */
const algOf = (item: AlgCase): string => (item.set === 'f2l' ? easyAlg(item, chosenAlg(item), !!choices.value.get(item.id)?.alg) : chosenAlg(item));

export const course = new GuidedCourse({ algOf, seenByUser, startsWith: () => HELP[settings.value.guide], onDone: finish });

const updates = signal(0);
/** The course for a component that has to redraw with every change of it. */
export function watchCourse(): GuidedCourse {
  updates.value;
  return course;
}

/** Shows what the course knows now. */
function update(): void {
  updates.value++;
  if (!guidedRun.value || !cube.value) return;
  const { phase, lit, currentHold } = course;
  highlight(lit);
  const hold = phase === 'scramble' ? SCRAMBLE_HOLD : currentHold;
  // Whoever has turned the picture with the mouse keeps it that way until something changes.
  if (phase === 'idle' || (shownHold && sameHold(hold, shownHold))) return;
  shownHold = hold;
  expectHold(hold);
}
let shownHold: Hold | null = null;

const newRun = (): GuidedRun => ({ id: crypto.randomUUID(), isAsIs: false, result: null });

const training = register({
  isOpen: () => !!guidedRun.value,
  name: () => 'Guided solve',
  parting: () => (guidedRun.value!.result || !course.steps.length ? '' : 'This replaces your guided solve.'),
  close: endGuided,
});

/**
 * @param isAsIs starts with the cube as it is instead of a scramble
 * @param isNew somebody who has just begun, so every step shows its turns unless they have chosen something else before
 */
export function startGuided({ isAsIs = false, isNew = false } = {}): void {
  batch(() => {
    const parting = replaceOthers(training);
    if (parting) tell(parting);
    goTo('train/now');
    course.stop();
    if (isNew && !guided.value.length && settings.value.guide === 'look') changeSettings({ guide: 'turns' });
    guidedRun.value = { ...newRun(), isAsIs };
    void prepare();
  });
}

export function endGuided(): void {
  batch(() => {
    halt();
    course.stop();
    guidedRun.value = null;
    highlight(null);
    update();
    leaveNow('train', 'train/guided');
  });
}

function halt(): void {
  request++;
  shownHold = null;
  signs.stop();
  stopDemo();
}

/** Counts searches, so that a late answer to an old one doesn't matter. */
let request = 0;

/** Leads the cube to a scramble, or begins right away. */
async function prepare(target: Facelets | null = null): Promise<void> {
  halt();
  const mine = request;
  const now = guidedRun.value!;
  if (!cube.value || !isReceiving(guidedReceiver)) return update();
  stopPretending();
  const hold = trainingHold(settings.value.cross);
  const { layer } = settings.value;
  if (now.isAsIs && facelets.value !== SOLVED) {
    course.begin(facelets.value, hold, layer, []);
    return update();
  }
  update();
  while (true) {
    const from = facelets.value;
    let turns: Turn[];
    if (target) turns = await scrambler.route(from, target);
    else {
      const scramble = await scrambler.next();
      target = scramble.target;
      turns = from === SOLVED ? scramble.turns : await scrambler.route(from, target);
    }
    // Meanwhile the user may have reached the scramble after all.
    if (mine !== request || course.phase === 'solve') return;
    if (from !== facelets.value) continue;
    course.begin(from, hold, layer, turns);
    return batch(update);
  }
}

/** The user has scrambled the cube themselves. */
export function solveAsIs(): void {
  if (!guidedRun.value || facelets.value === SOLVED) return;
  batch(() => {
    guidedRun.value = { ...guidedRun.value!, isAsIs: true };
    void prepare();
  });
}

function finish(steps: GuidedStep[], recording: Recording | null): void {
  const result: GuidedSolve = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    cross: course.cross,
    steps: [...steps],
    ...(recording ? { recording } : {}),
  };
  void addGuided(result);
  guidedRun.value = { ...guidedRun.value!, result };
  signs.start();
}

export function nextGuided(): void {
  if (!guidedRun.value?.result) return;
  batch(() => {
    course.stop();
    guidedRun.value = newRun();
    void prepare();
  });
}

export function showMore(): void {
  batch(() => {
    course.showMore();
    afterTurn();
  });
}

export function goBack(): void {
  batch(() => {
    course.goBack();
    afterTurn();
  });
}

/** How much every step shows by itself from now on. The current one gets as much, but keeps what was asked for. */
export function setHelp(guide: 'ask' | 'look' | 'turns'): void {
  batch(() => {
    changeSettings({ guide });
    while (course.phase === 'solve' && course.level < HELP[guide]) course.showMore();
    afterTurn();
  });
}

function afterTurn(): void {
  if (course.wanted) void findWay(course.facelets, course.wanted);
  update();
}

async function findWay(from: Facelets, to: Facelets): Promise<void> {
  const turns = await scrambler.route(from, to);
  batch(() => {
    course.foundWay(from, turns);
    update();
  });
}

const signs = new SignListener(
  (turn) => course.seen(turn, AFTERWARDS),
  (face, count) => {
    if (face === 'U' && count >= HALF_WAY) nextGuided();
    else if (face === 'B' && count === ALL_THE_WAY) endGuided();
  },
);

/** The turns on the screen still lead to a solve as it was set. After the page was loaded again, there are none. */
const isScrambleKnown = () => course.scramble !== null && course.cross === settings.value.cross && course.kind === settings.value.layer;

export const guidedReceiver: TurnReceiver = {
  turn(turn, cubeTime, hostTime) {
    batch(() => {
      if (guidedRun.value?.result) return signs.turn(turn);
      if (course.phase === 'solve') learnTop(turn, course.hold);
      else if (course.phase === 'scramble') learnPicture(turn, SCRAMBLE_HOLD);
      course.turn(turn, cubeTime, hostTime);
      if (course.isLost) return void prepare(course.scrambled);
      afterTurn();
    });
  },
  moved() {
    const now = guidedRun.value;
    if (!now) return;
    batch(() => {
      if (now.result) {
        signs.start();
        return update();
      }
      if (!cube.value) return update();
      const isSame = course.facelets === facelets.value;
      if (course.phase === 'idle' || (course.phase === 'scramble' && !(isSame && isScrambleKnown()))) return void prepare(course.scrambled);
      if (course.phase === 'solve' && facelets.value === SOLVED && !isSame) {
        tell("Your cube is solved now, but the app hasn't seen how. So this guided solve isn't saved, and here is a new scramble.");
        course.stop();
        guidedRun.value = newRun();
        return void prepare();
      }
      course.place(facelets.value);
      afterTurn();
    });
  },
  handOver: () => guidedReceiver.moved(),
};

/** Called when another page takes over. The solve goes on when the user comes back. */
export function leaveGuided(): void {
  halt();
  highlight(null);
}

interface Kept {
  run: GuidedRun;
  course: SavedCourse;
}

const read = (): Kept | null => (guidedRun.value ? { run: guidedRun.value, course: course.save() } : null);
function write(kept: Kept | null): void {
  guidedRun.value = kept?.run ?? null;
  if (kept) course.restore(kept.course);
  else course.stop();
  update();
}

const fresh = (): Kept => {
  course.stop();
  return { run: newRun(), course: course.save() };
};
const own = keepApart<Kept | null>({
  read,
  stop: halt,
  write,
  fresh: (kind, now) => (kind === 'demo' && now ? fresh() : null),
  back: (kept, latest, from) => kept ?? (from === 'demo' && latest ? fresh() : null),
});

const SAVED = 'cube-timer.guided';

globalThis.addEventListener?.('pagehide', () => {
  try {
    const now = own();
    if (now) sessionStorage.setItem(SAVED, JSON.stringify({ ...now, at: Date.now() }));
    else sessionStorage.removeItem(SAVED);
  } catch {
    // Then the solve starts over.
  }
});

/** Goes on with the solve from before the page was loaded again. */
export function resumeGuided(): void {
  try {
    const { at, ...kept } = JSON.parse(sessionStorage.getItem(SAVED) ?? '{}');
    if (!at || Date.now() - at > KEEP || isBusy()) return;
    write(kept);
  } catch {
    course.stop();
    guidedRun.value = null;
  }
}

const isAlone = ({ help }: GuidedStep) => help === 0;
/** Steps somebody had to do, so without those that were done by luck. */
export const realSteps = ({ steps }: GuidedSolve): GuidedStep[] => steps.filter(({ turns }) => turns > 0);
export const aloneIn = (solve: GuidedSolve): number => realSteps(solve).filter(isAlone).length;

const LATEST = 5;
/** Cases that needed the turns or a look in the latest guided solves, those that needed it most often first. */
export const helpedCases = computed(() => {
  const needed = new Map<string, number>();
  for (const { steps } of guided.value.slice(-LATEST)) {
    for (const { caseId, help } of steps) if (caseId && help === 2) needed.set(caseId, (needed.get(caseId) ?? 0) + 1);
  }
  return [...needed].sort(([, a], [, b]) => b - a).map(([id]) => id);
});
