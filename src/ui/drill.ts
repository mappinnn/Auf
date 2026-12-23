import { batch, computed, signal } from '@preact/signals';
import { caseById, crossOf, SETS, type AlgCase } from '../algs/library';
import { sameHold, type Face, type Hold } from '../cube/geometry';
import { applyTurn, applyTurns, SOLVED, type Facelets, type Turn } from '../cube/model';
import { rather } from '../cube/holdSensor';
import { isApart, type Quaternion } from '../cube/rotation';
import { addAttempt, attempts, cards, changeAttempt, changeSettings, choices, place, settings } from '../data/store';
import type { Attempt, Settings } from '../data/records';
import type { Recording } from '../timer/recording';
import { Drill, type DrillResult, type DrillTask } from '../train/drill';
import { byCase } from '../train/insights';
import { layerAlgs, layerSetup, layersOf, newBestLayers, nextInLayer, randomLayer, type LayerKind } from '../train/layer';
import { buildQueue, describeDue, mix, pickNext, schedule, type Card, type Grade } from '../train/review';
import { Rounds, type RoundsState } from '../train/rounds';
import { asSeenBy, caseSetup, hiddenRoute, randomTarget, solverSetup, startWith, wayBack, type SetupPlan, type TopTurns } from '../train/setup';
import { AFTERWARDS, ALL_THE_WAY, GRADING, HALF_WAY } from '../train/signs';
import { keepApart, register, replaceOthers } from './asides';
import { trainingHold } from '../train/hold';
import { confirmHold, cube, expectHold, facelets, heldAt, heldDuring, heldNow, isReceiving, learnPicture, learnTurn, lastMoment, pretend, pretendTurn, rotationBefore, rotationsWithin, seenNow, settleHold, stopDemo, stopPretending, type TurnReceiver } from './cube';
import { clock, updateClock } from './clock';
import { tell } from './parts';
import { goTo, page } from './route';
import { SignListener } from './signs';
import { scrambler } from './timer';

/** A training or review that is going on. */
export interface Run {
  /** Noted in all of its attempts. */
  id: string;
  mode: 'train' | 'review';
  title: string;
  cases: string[];
  rounds: Rounds | null;
  /** Whole last layers instead of single cases. One that was interrupted has no time as a whole. */
  layer: { kind: LayerKind; id: string; isBroken?: boolean } | null;
  /** Oldest first. */
  attempts: Attempt[];
  skipped: Set<string>;
  current: string | null;
  last: string | null;
  /** The current case is set up another time after a failed try. */
  isRetry: boolean;
  /** Tries at the current case that were broken off, oldest first. */
  earlier: Recording[];
  /** How the cube looked when the current case came up, to go on from there. */
  start: Facelets | null;
  /** How the cube looked at the start of the last case, or of the last layer as a whole, to repeat it. */
  first: Facelets | null;
  /** The current case is solved. Its result stays until the user asks for what comes next. */
  isDone: boolean;
}

/** A training and a review can both be under way. Each waits while the other page is open. */
export const runs = signal<Record<Run['mode'], Run | null>>({ train: null, review: null });
/** The run of the current page. */
export const run = computed(() => (page.value === 'train' || page.value === 'review' ? runs.value[page.value] : null));
const changeRun = (mode: Run['mode'], next: Run | null) => void (runs.value = { ...runs.value, [mode]: next });
const isOpen = (now: Run | null): now is Run => !!now && (now.current !== null || now.layer !== null);
/** The run that just ended, for its summary. */
export const finished = signal<Run | null>(null);
/** What was solved in the current run, oldest first, without what the user has deleted since. */
export const solvedNow = computed(() => {
  const id = run.value?.id;
  return id ? attempts.value.filter(({ session }) => session === id) : [];
});
/** The last answer of a review, which the user may still grade differently. Null if it was deleted or reviewed again since. */
export const lastAnswer = computed((): { attempt: Attempt; before: Card | null; card: Card } | null => {
  const now = runs.value.review ?? (finished.value?.mode === 'review' ? finished.value : null);
  const last = now?.attempts.at(-1);
  const attempt = last && attempts.value.findLast(({ id }) => id === last.id);
  const card = attempt && cards.value.get(attempt.caseId);
  if (!attempt?.grade || !card) return null;
  const before = attempt.before ?? null;
  return card.reviews === (before?.reviews ?? 0) + 1 ? { attempt, before, card } : null;
});
/** The demo cube isn't in anybody's hands. It turns along with the picture. */
function basicGrip(): Hold | null {
  const { basicGrip: isOn, cross } = settings.value;
  return isOn && !cube.value?.isDemo ? trainingHold(cross) : null;
}

export const drill = new Drill(trainingHold(settings.value.cross), {
  onDone: finishCase,
  onFinished: finishLayer,
  basicGrip,
  heldNow,
  seenNow,
  heldAtRest: (likely) => heldDuring(resting, likely),
  wasHeld: (hold, now) =>
    looking.some((_, i) => {
      const moment = looking.slice(i, i + STEADY);
      if (i % 2 || moment.length < STEADY) return false;
      const [held] = heldDuring(moment, rather([hold, now]))!;
      return held.certainty >= SURE && sameHold(held.hold, hold);
    }),
  settle: (ways, likely) => settleHold(ways, startedFrom(), likely),
});
/** Counts changes of the drill. */
const updates = signal(0);
const update = () => void updates.value++;

/** The drill for a component that has to redraw with every change of it. */
export function watchDrill(): typeof drill {
  updates.value;
  return drill;
}

/** Which run the drill works for. */
let serving: Run['mode'] = 'train';
/** Counts requests, so that an outdated answer from the solver can be ignored. */
let request = 0;

export const algsOf = (item: AlgCase): string[] => [...item.algs, ...(choices.value.get(item.id)?.own ?? [])];
/** The algorithm the user wants to learn for a case. */
export const chosenAlg = (item: AlgCase): string => choices.value.get(item.id)?.alg ?? item.algs[0];

/** The cases in the review deck, set by set. */
const deckSets = computed(() =>
  SETS.filter((set) => settings.value.deck.includes(set.id)).map((set) => set.cases.filter((item) => !choices.value.get(item.id)?.paused)),
);
/** All cases in the review deck. */
export const deck = computed(() => deckSets.value.flat());
export const queue = computed(() => {
  const ids = mix(deckSets.value.map((cases) => cases.map((item) => item.id)));
  return buildQueue(ids, cards.value as Map<string, Card>, settings.value.newPerDay, clock.value);
});
export const openReviews = computed(() => queue.value.learning.length + queue.value.due.length + queue.value.fresh.length);

const training = register({
  isOpen: () => !!runs.value.train,
  parting: () => (runs.value.train!.attempts.length ? `This replaces your training "${runs.value.train!.title}". Its results are saved.` : ''),
  close() {
    if (serving === 'train') halt();
    changeRun('train', null);
  },
});

function replaceTraining(): void {
  const parting = [training.isOpen() && training.parting(), replaceOthers(training)].filter(Boolean).join(' ');
  if (parting) tell(parting);
  goTo('train');
}

export function trainCases(ids: string[], title?: string): void {
  if (ids.length === 0) return;
  replaceTraining();
  start(newRun('train', title ?? (ids.length === 1 ? caseById(ids[0])!.label : `${ids.length} cases`), ids));
}

export const LAYER_NAMES: Record<LayerKind, string> = { two: '2-look OLL and PLL', full: 'Full OLL and PLL' };

/** Trains whole last layers: OLL and then PLL on the same cube. */
export function trainLayers(kind: LayerKind): void {
  replaceTraining();
  start(newRun('train', LAYER_NAMES[kind], [], kind));
}

export function startReview(): void {
  start(newRun('review', 'Review', []));
}

const newRun = (mode: Run['mode'], title: string, cases: string[], layer?: LayerKind): Run => ({
  id: crypto.randomUUID(),
  mode,
  title,
  cases,
  rounds: mode === 'train' && !layer ? new Rounds(cases) : null,
  layer: layer ? { kind: layer, id: '' } : null,
  attempts: [],
  skipped: new Set(),
  current: null,
  last: null,
  isRetry: false,
  earlier: [],
  start: null,
  first: null,
  isDone: false,
});

/** The same training from the beginning. */
export const trainAgain = ({ cases, title, layer }: Run) => (layer ? trainLayers(layer.kind) : trainCases(cases, title));

function start(next: Run): void {
  batch(() => {
    changeRun(next.mode, next);
    finished.value = null;
    drill.hold = trainingHold(settings.value.cross);
    // The cube may have been put down since the last case.
    drill.grip = null;
    showNext();
  });
}

const startOver = (now: Run | null) => now && newRun(now.mode, now.title, now.cases, now.layer?.kind);
const ownRuns = keepApart({
  read: () => runs.value,
  stop() {
    halt();
    finished.value = null;
  },
  write(next) {
    runs.value = next;
    // The demo or a guest may have had another cross.
    drill.hold = trainingHold(settings.value.cross);
    if (run.value && !isOpen(run.value)) showNext();
    update();
  },
  // The demo cube starts over with the same cases, a guest with nothing.
  fresh: (kind, { train, review }) => (kind === 'demo' ? { train: startOver(train), review: startOver(review) } : { train: null, review: null }),
  // What was only started in the demo starts over with the real cube.
  back: (kept, { train, review }, from) => (from === 'demo' ? { train: kept.train ?? startOver(train), review: kept.review ?? startOver(review) } : kept),
});

const SAVED_RUNS = 'cube-timer.runs';
/** Somebody who comes back later starts something new. */
const KEEP_RUNS = 12 * 60 * 60 * 1000;

interface SavedRun extends Pick<Run, 'id' | 'mode' | 'title' | 'cases' | 'current' | 'last' | 'isRetry' | 'earlier' | 'first' | 'isDone'> {
  rounds: RoundsState | null;
  layer: LayerKind | null;
  attempts: string[];
  skipped: string[];
}

/** Notes what is under way, so that it goes on after the page was loaded again. */
function saveRuns(): void {
  const save = (now: Run | null): SavedRun | null => {
    if (!now) return null;
    const { id, mode, title, cases, current, last, earlier, first, isDone, rounds, layer, attempts: done, skipped } = now;
    const hasSeenAlg = place.value === 'own' && serving === mode && drill.phase === 'case' && drill.revealed;
    return {
      id, mode, title, cases, current, last, earlier, first, isDone,
      isRetry: now.isRetry || hasSeenAlg,
      rounds: rounds?.save() ?? null,
      layer: layer?.kind ?? null,
      attempts: done.map((attempt) => attempt.id),
      skipped: [...skipped],
    };
  };
  const { train, review } = ownRuns();
  try {
    if (train || review) sessionStorage.setItem(SAVED_RUNS, JSON.stringify({ at: Date.now(), runs: [save(train), save(review)] }));
    else sessionStorage.removeItem(SAVED_RUNS);
  } catch {
    // Then it starts over. The attempts are stored anyway.
  }
}
globalThis.addEventListener?.('pagehide', saveRuns);

/** Goes on with what was under way before the page was loaded again. Needs the stored attempts. */
export function resumeRuns(): void {
  try {
    const { at, runs: saved } = JSON.parse(sessionStorage.getItem(SAVED_RUNS) ?? '{}') as { at?: number; runs?: (SavedRun | null)[] };
    if (!at || !saved || Date.now() - at > KEEP_RUNS) return;
    const known = new Map(attempts.value.map((attempt) => [attempt.id, attempt]));
    for (const now of saved) {
      // A newer version of the app may not know all of the cases.
      if (!now || ![...now.cases, now.current].every((id) => id === null || caseById(id))) continue;
      changeRun(now.mode, {
        ...newRun(now.mode, now.title, now.cases, now.layer ?? undefined),
        id: now.id,
        ...(now.rounds ? { rounds: Rounds.resume(now.cases, now.rounds) } : {}),
        attempts: now.attempts.flatMap((id) => known.get(id) ?? []),
        skipped: new Set(now.skipped),
        current: now.current,
        last: now.last,
        isRetry: now.isRetry,
        earlier: now.earlier ?? [],
        first: now.first ?? null,
        isDone: now.isDone ?? false,
      });
    }
  } catch {
    // Nothing to go on with, or it can't be read.
  }
}

// A summary is for the moment after the training. Later, the page starts with the cases again.
page.subscribe(() => void (finished.value = null));

export function endRun(): void {
  const ended = run.value;
  if (!ended) return;
  batch(() => {
    halt();
    finished.value = ended.attempts.length ? ended : null;
    changeRun(ended.mode, null);
    update();
  });
}

/** The case that a review asks for next. Null if everything is done for now. */
function nextReviewed({ skipped, last }: Run): string | null {
  const { learning, due, fresh } = queue.value;
  const open = {
    learning: learning.filter((card) => !skipped.has(card.caseId)),
    due: due.filter((card) => !skipped.has(card.caseId)),
    fresh: fresh.filter((id) => !skipped.has(id)),
  };
  return pickNext(open, last, clock.value);
}

/** Goes on with the next case of the run, or ends it. */
function showNext(): void {
  const now = run.value!;
  now.isRetry = false;
  now.earlier = [];
  now.isDone = false;
  now.start = null;
  if (now.mode === 'review') {
    updateClock();
    now.current = nextReviewed(now);
  } else if (!now.layer) {
    now.current = now.rounds!.next(now.last);
  }
  if (isOpen(now)) void prepare();
  else endRun();
}

/** The last case is solved, and the user hasn't asked for the next one yet. */
export const isWaiting = (): boolean => !!run.value?.isDone;
/** Whether anything comes after the case that was just solved. */
export const hasNext = (): boolean => run.value?.mode !== 'review' || nextReviewed(run.value) !== null;

export function next(): void {
  if (isWaiting()) batch(showNext);
}

/** The same case, or the same last layer, once more. */
export function repeat(): void {
  const now = run.value;
  if (!now?.isDone || now.mode === 'review') return;
  now.isDone = false;
  now.start = now.first;
  // A last layer that is repeated counts as a new one.
  if (now.layer) now.layer.id = '';
  void prepare();
}

export const GRADE_SIGNS: Partial<Record<Face, Grade>> = { D: 'again', L: 'hard', F: 'good', R: 'easy' };

/** A grade or the end needs to be this certain. */
const SURE_OF_SIGN = 0.5;
let isSureOfSign = true;

/** Between two cases, turns of the cube tell what to do next. */
const signs = new SignListener(
  (turn) => {
    if (isTipped(turn)) drill.tip();
    const { face, certainty } = drill.seen(turn, run.value?.mode === 'review' ? GRADING : AFTERWARDS);
    isSureOfSign = certainty >= SURE_OF_SIGN;
    return face;
  },
  (face, count) => {
    const grade = run.value?.mode === 'review' && GRADE_SIGNS[face];
    if (!isSureOfSign && (face === 'B' || (grade && face !== 'D'))) return;
    if (face === 'B' && count === ALL_THE_WAY) return endRun();
    if (count < HALF_WAY) return;
    if (face === 'U') next();
    else if (face === 'D' && !grade) repeat();
    // All the way round means something else during a case.
    else if (grade && count === HALF_WAY) regrade(grade);
    // The other sides mean nothing in a training. Most likely, the cube was picked up in another way.
    else if (!grade && face !== 'B' && count === HALF_WAY) next();
  },
  // A case on the screen doesn't care about turns that are left over. One that is set up on the real cube does.
  (face, count) => !!drill.grip && count === HALF_WAY && (face === 'U' || (face === 'D' && run.value?.mode === 'train')),
);

/** How the cube was turned as a whole during the moment before the current case began. */
let resting: Quaternion[] = [];
/** The same at every moment since the case came up, but not longer ago than `LOOKING`. */
let looking: Quaternion[] = [];
const LOOKING = 3000;
const STEP = 100;
/** So many steps are longer than a movement of the hand. */
const STEADY = 6;
/** After a last wide turn, the sensor needs a moment until it tells how the cube is held. */
const SETTLED = 350;
/** So long after the first turn, the sensor may still tell how the cube was held before it. */
const LATE = 300;
/** Turned by so many degrees, the cube wasn't still. */
const STILL = 60;
/** The sensor tells so much later how the cube was held at the first turn. */
const DELAY = 200;
/** So sure has it to be that the user turned the cube back. */
const SURE = 0.7;
/** When the first turn of the current case was noticed. */
let begunAt = -Infinity;

/** How the cube was turned as a whole at the first turn. Null if somebody turned it right before that or right then. */
function startedFrom(): Quaternion | null {
  const before = resting.at(-1);
  const then = rotationBefore(Math.max(0, performance.now() - begunAt - DELAY));
  return before && then && [...resting, then].every((one) => !isApart(before, one, STILL)) ? before : null;
}

function noteRest(): void {
  const { waited, follows } = drill;
  begunAt = performance.now();
  // Only within a last layer, the turn before was one that can tip the cube over.
  resting = lastMoment(follows ? waited - SETTLED : undefined);
  looking = rotationsWithin(Math.min(LOOKING, waited - SETTLED), STEP);
}

/** Without a sensor, the last wide turn may have left the cube in the hands in another way than the algorithm says. */
function isTipped(turn: Turn): boolean {
  const { heldAfter, heldIfTipped } = drill;
  if (!heldAfter || !heldIfTipped || rotationBefore(0)) return false;
  // That way is more likely in which the turn means something.
  const isSign = (hold: Hold) => 'UD'.includes(asSeenBy(hold, turn).face);
  return !isSign(heldAfter) && isSign(heldIfTipped);
}

/** All turns of the real cube since the last case was solved. */
let extra: Turn[] = [];

function startWaiting(): void {
  extra = [];
  const { facelets: position, hold, grip } = drill;
  // A cube on the screen doesn't turn along anymore, so nobody lines up its top.
  signs.start(grip ? 0 : [1, 2, 3].find((amount) => applyTurn(position, { face: hold.up, amount } as Turn) === SOLVED));
}

/** Stops whatever the drill does or waits for. */
function halt(): void {
  request++;
  signs.stop();
  stopDemo();
  drill.stop();
}

/** How many ways the solver looks for at once, and how often if all of them give the algorithm away. */
const WAYS = 8;
const TRIES = 5;

/** Finds a way to the current case and starts it. */
async function prepare(): Promise<void> {
  halt();
  update();
  if (!cube.value || !isReceiving(receiver)) return;
  const now = run.value!;
  const { mode, layer } = now;
  const mine = request;
  serving = mode;
  if (layer && (!now.start || !layer.id)) {
    layer.id = crypto.randomUUID();
    layer.isBroken = false;
  } else if (layer && now.attempts.some((attempt) => attempt.layer === layer.id)) {
    layer.isBroken = true;
  }
  if (settings.value.setup === 'screen') return showOnScreen(now);

  if (stopPretending()) {
    drill.setFacelets(facelets.value);
    drill.hold = trainingHold(settings.value.cross);
  }
  drill.hold = basicGrip() ?? drill.hold;
  const { hold } = drill;
  const item = layer ? null : caseById(now.current!)!;
  const topTurns = randomTop(mode);
  const back = wayBack(drill.facelets, extra, item?.stage ?? 'pll', hold);
  extra = [];
  const settled = applyTurns(drill.facelets, back);
  let plans: SetupPlan[] | null = item
    ? caseSetup(settled, item, hold, topTurns, algsOf(item))
    : now.start
      ? null
      : layerSetup(settled, hold, layer!.kind, algsOf);
  if (plans && back.length) plans = startWith(back, plans);
  const known = item ? algsOf(item) : layerAlgs(layer!.kind, algsOf);
  for (let i = 1; !plans; i++) {
    const from = drill.facelets;
    const targets = now.layer && now.start ? [now.start] : Array.from({ length: WAYS }, () => (item ? randomTarget(item, chosenAlg(item), hold, topTurns) : randomLayer(hold)));
    const routes = await scrambler.routes(from, [...new Set(targets)]);
    if (mine !== request) return;
    if (from !== drill.facelets) continue;
    const turns = hiddenRoute(routes, hold, known) ?? (i >= TRIES ? routes[0] : null);
    if (turns) plans = solverSetup(from, item?.stage ?? 'pll', hold, turns);
  }
  const task = item ? taskFor(item, now) : layerTask(applyTurns(drill.facelets, plans[0].turns), now, now.isRetry)!;
  drill.begin(task, plans);
  expectHold(drill.hold);
  update();
}

/** Shows the current case without setting it up. The user pretends that the cube in their hands looks like it. */
function showOnScreen(now: Run): void {
  const hold = trainingHold(settings.value.cross);
  const item = now.layer ? null : caseById(now.current!)!;
  const position = now.start ?? (item ? randomTarget(item, chosenAlg(item), hold, randomTop(now.mode)) : randomLayer(hold));
  drill.show(item ? taskFor(item, now) : layerTask(position, now, now.isRetry)!, position, hold, cube.value!.isDemo || settings.value.basicGrip);
  pretend(position, hold);
  update();
}

function randomTop(mode: Run['mode']): TopTurns {
  const { trainAnyAngle, reviewAnyAngle } = settings.value;
  return ((mode === 'review' ? reviewAnyAngle : trainAnyAngle) ? Math.floor(Math.random() * 4) : 0) as TopTurns;
}

const taskFor = (item: AlgCase, { mode, isRetry }: Pick<Run, 'mode' | 'isRetry'>): DrillTask => ({
  item,
  alg: chosenAlg(item),
  known: algsOf(item),
  showAlg: mode === 'train' && settings.value.showAlg,
  isRetry,
});

/** The next case of a whole last layer, and all that come after it. */
function layerTask(position: Facelets, { mode, layer }: Run, isRetry: boolean): DrillTask | null {
  const item = nextInLayer(position, layer!.kind, crossOf(drill.hold));
  return item && { ...taskFor(item, { mode, isRetry }), next: (reached) => layerTask(reached, run.value!, false) };
}

export const receiver: TurnReceiver = {
  turn(turn, cubeTime, hostTime) {
    batch(() => {
      if (signs.isEcho(turn)) return;
      if (isWaiting()) {
        extra.push(turn);
        if (signs.turn(turn)) return;
      }
      const { phase, hold, facelets: before, isOnScreen } = drill;
      if (phase === 'case' && !drill.started) noteRest();
      if (phase === 'case') learnTurn(turn, hold);
      else if (phase === 'setup' && !drill.setup?.current.fix.length) learnPicture(turn, hold);
      drill.turn(turn, cubeTime, hostTime);
      if (isOnScreen) showTurn(before);
      if (drill.phase === 'setup' && drill.isLost) return void prepare();
      if (drill.wantsSkip || drill.wantsAgain) {
        if (drill.wantsSkip) skip();
        else setUpAgain();
        if (isOnScreen) signs.follow(turn);
        return;
      }
      if (drill.isUntimed) {
        tell('The connection was gone during this case, so its time is unknown. Try it once more.');
        interrupt();
        return void prepare();
      }
      if (phase === 'setup' && drill.phase === 'case') confirmHold(drill.hold);
      else if (!sameHold(hold, drill.hold)) expectHold(drill.hold);
      // Without a gyro, the picture turns along with the rotations of the algorithm.
      else if (drill.guide && drill.revealed && !drill.guide.fix.length) expectHold(drill.guide.currentHold);
      update();
    });
  },
  rotated(rotation, at) {
    if (at > begunAt + LATE || !drill.started) return;
    const held = heldAt(rotation, rather([drill.grip ?? drill.hold]));
    if (held.certainty < SURE || !drill.turnBack(held.hold)) return;
    resting = [rotation];
    pretend(drill.facelets, drill.hold);
    update();
  },
  moved() {
    interrupt();
    drill.setFacelets(facelets.value);
    expectHold(drill.hold);
    if (isWaiting()) startWaiting();
    else if (isOpen(run.value)) void prepare();
    // After a change between the real cube and the demo, no case has been chosen yet.
    else if (run.value) showNext();
    update();
  },
  handOver: () => receiver.moved(),
};

/** Moves the cube on the screen. Sometimes a turn tells that the ones before it meant something else. */
function showTurn(before: Facelets): void {
  const { lastTurn, facelets: after } = drill;
  if (applyTurn(before, lastTurn!) === after) pretendTurn(lastTurn!, after);
  else pretend(after, drill.hold);
}

/** Stops the current case. It starts over later, but whoever has seen the algorithm doesn't solve it from memory. */
function interrupt(): void {
  const now = runs.value[serving];
  if (now && drill.phase === 'case') {
    now.start = drill.caseStart;
    if (drill.revealed) now.isRetry = true;
    keepUnfinished(now);
  }
  halt();
}

/** The turns of a try that is broken off are kept with the one that solves the case. */
function keepUnfinished(now: Run): void {
  const { unfinished } = drill;
  if (unfinished) now.earlier = [...now.earlier, unfinished];
}

/** Called when another page takes over. The run goes on with the same case when the user comes back. */
export function leaveDrill(): void {
  interrupt();
  stopPretending();
}

/** Changes how cases appear or what they show, and starts the current one over. */
export function changeDrill(change: Partial<Pick<Settings, 'setup' | 'showAlg'>>): void {
  batch(() => {
    changeSettings(change);
    if (!isOpen(run.value) || !cube.value) return;
    // The result on the screen can stay there.
    if (isWaiting()) return;
    interrupt();
    void prepare();
  });
}

export function reveal(): void {
  drill.reveal();
  update();
}

/** Starts the same case once more, from wherever the cube is now. */
export function setUpAgain(): void {
  const now = run.value;
  if (!isOpen(now) || now.isDone) return;
  now.isRetry = true;
  if (drill.phase === 'case') now.start = drill.caseStart;
  keepUnfinished(now);
  void prepare();
}

export function skip(): void {
  const now = run.value;
  if (!isOpen(now) || now.isDone) return;
  if (now.rounds) now.rounds.skip(now.current!);
  else if (now.current) now.skipped.add(now.current);
  now.last = now.current;
  showNext();
}

export const gradeOf = ({ outcome }: DrillResult): Grade => (outcome === 'solved' ? 'good' : 'again');

function finishCase(result: DrillResult): void {
  const now = runs.value[serving]!;
  const { id, mode, rounds, layer, earlier, attempts: done } = now;
  const attempt: Attempt = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    mode,
    ...result,
    session: id,
    ...(drill.grip ? { onScreen: true } : {}),
    ...(layer ? { layer: layer.id } : {}),
    ...(earlier.length ? { earlier } : {}),
  };
  batch(() => {
    if (mode === 'review') {
      attempt.grade = gradeOf(result);
      const before = cards.value.get(result.caseId) ?? null;
      attempt.before = before;
      void addAttempt(attempt, schedule(before, result.caseId, attempt.grade, Date.now()));
    } else {
      void addAttempt(attempt);
      rounds?.answer(result.caseId, result.outcome === 'solved' || result.outcome === 'guided');
    }
    const goesOn = layer && done.some((earlier) => earlier.layer === layer.id);
    changeRun(mode, {
      ...now,
      attempts: [...done, attempt],
      last: result.caseId,
      isRetry: false,
      earlier: [],
      start: null,
      first: goesOn ? now.first : drill.caseStart,
      isDone: !layer,
    });
  });
  startWaiting();
}

/** The last case of a last layer tells how long lining up the top took. */
function finishLayer(finish: number): void {
  const now = runs.value[serving]!;
  startWaiting();
  if (now.layer!.isBroken) return changeRun(now.mode, { ...now, isDone: true });
  const attempt = { ...now.attempts.at(-1)!, finish };
  batch(() => {
    void changeAttempt(attempt);
    changeRun(now.mode, { ...now, attempts: [...now.attempts.slice(0, -1), attempt], isDone: true });
  });
}

/** Corrects the grade of the last answer. */
export function regrade(grade: Grade): void {
  const answer = lastAnswer.value;
  if (!answer || answer.attempt.grade === grade) return;
  const attempt = { ...answer.attempt, grade };
  const card = schedule(answer.before, attempt.caseId, grade, Date.parse(attempt.date));
  batch(() => {
    void changeAttempt(attempt, card);
    // The same case may be up again already, although it isn't open any more with the new grade.
    const { learning, due } = queue.value;
    const isStillOpen = [...learning, ...due].some(({ caseId }) => caseId === attempt.caseId);
    if (!isWaiting() && run.value?.current === attempt.caseId && drill.phase !== 'case' && !isStillOpen) showNext();
  });
}

export const attemptsByCase = computed(() => byCase(attempts.value));
/** All last layers that were solved as a whole, oldest first. */
export const layers = computed(() => layersOf(attempts.value));
export const bestLayers = computed(() => newBestLayers(layers.value));

/** When a case comes up in reviews, or why it doesn't. Null if it was never reviewed. */
export function nextReview(item: AlgCase): string | null {
  if (!settings.value.deck.includes(item.set)) return cards.value.has(item.id) ? 'Not in your deck' : null;
  if (choices.value.get(item.id)?.paused) return 'Paused';
  const card = cards.value.get(item.id);
  return card ? describeDue(card, clock.value) : null;
}
