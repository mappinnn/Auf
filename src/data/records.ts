import { caseById, solves as algSolves, type SetId } from '../algs/library';
import { LEVELS } from '../cross/levels';
import { FACES, type Face } from '../cube/geometry';
import { isRealCube } from '../cube/validate';
import { LEAST_DELAY, MOST_DELAY, USUAL_DELAY } from '../game/timing';
import { STEP_IDS, type GuideStepId } from '../guide/steps';
import { THEME_IDS, THEMES, type Theme } from '../tactics/themes';
import { cleanRecording, recounted, type Recording } from '../timer/recording';
import type { Solve } from '../timer/stats';
import type { Outcome } from '../train/drill';
import type { LayerKind } from '../train/layer';
import type { Card, Grade } from '../train/review';

/** One case solved in training or review. */
export interface Attempt {
  id: string;
  /** ISO date. */
  date: string;
  caseId: string;
  mode: 'train' | 'review';
  outcome: Outcome;
  /** Milliseconds before the first turn. They only count between the cases of a whole last layer. */
  recognition: number;
  /** Milliseconds from the first to the last turn: the time of the case. */
  execution: number;
  turns: number;
  /** Only in reviews. */
  grade?: Grade;
  /** Only in reviews: the card before this answer, which another grade starts from. Null if it was the first. */
  before?: Card | null;
  /** Shared by everything trained in one go. Missing in attempts from before the app noted it. */
  session?: string;
  /** The case was only on the screen, not on the real cube. */
  onScreen?: true;
  /** Shared by the cases of one last layer that was solved as a whole. */
  layer?: string;
  /** For the last case of a whole last layer: milliseconds until the top was lined up and the cube solved. */
  finish?: number;
  /** Every turn, as it looked on the screen. Missing in attempts from before the app noted it. */
  recording?: Recording;
  /** The same for tries that the user broke off and started over, oldest first. */
  earlier?: Recording[];
}

/** One cross in the cross trainer. */
export interface CrossTry {
  id: string;
  /** ISO date. */
  date: string;
  /** Shared by everything trained in one go. */
  session: string;
  /** Colour of the cross. */
  cross: Face;
  /** Index of the level it belongs to. */
  level: number;
  /** Turns of the shortest way. */
  best: number;
  turns: number;
  /** Milliseconds from the first to the last turn. */
  time: number;
  /** `helped` if the shortest way was on screen, `missed` if it wasn't solved when the eyes opened. */
  outcome: 'solved' | 'helped' | 'missed';
  /** The same cross once more, after its solution was shown. */
  isRepeat?: true;
  /** Solved with closed eyes. */
  isBlind?: true;
  /** Every turn, without those that asked the app for something. Missing in tries from before the app noted it. */
  recording?: Recording;
  /** The same for tries that the user started over, oldest first. */
  earlier?: Recording[];
}

/** How one step of a guided solve went. */
export interface GuidedStep {
  step: GuideStepId;
  /** What the app showed: nothing, where to look, or the turns. */
  help: 0 | 1 | 2;
  /** Zero if it was done already when its turn came. */
  turns: number;
  /** The case it was solved with, if it had one. */
  caseId?: string;
}

/** A whole solve with help and without a clock. */
export interface GuidedSolve {
  id: string;
  /** ISO date. */
  date: string;
  cross: Face;
  steps: GuidedStep[];
  /** Every turn from the scrambled to the solved cube. Missing if the app has missed a part of it. */
  recording?: Recording;
}

/** A puzzle and how it went. Only the first try counts. */
export interface TacticTry {
  id: string;
  /** ISO date. */
  date: string;
  theme: Theme;
  /** Turns of the shortest way. */
  turns: number;
  /** How hard the puzzle is. */
  level: number;
  /** At the first try. */
  solved: boolean;
  /** The puzzle itself, to do it once more. */
  start: string;
  cross: Face;
  /** The two sides of the slot, if it is about one. */
  slot?: [Face, Face];
}

/** Which cases come up in Case Rush. */
export const RUSH_SETS = ['two', 'two-oll', 'two-pll', 'full', 'full-oll', 'full-pll', 'f2l'] as const;
export type RushSet = (typeof RUSH_SETS)[number];
const RUSH_OUTCOMES = ['solved', 'helped', 'skipped', 'open'] as const;

/** For everything that was done in a round, how often that was and how many milliseconds it took in total. */
export type Sums = Record<string, [count: number, total: number]>;

/** One case of a round of Case Rush. */
export interface RushTry {
  caseId: string;
  /** Open is the last one, if it wasn't solved when the time was up. */
  outcome: (typeof RUSH_OUTCOMES)[number];
  /** Milliseconds from the case before to the first turn, */
  recognition: number;
  /** of the turns that solved it, */
  execution: number;
  /** and what all the others have cost. */
  lost: number;
  turns: number;
  /** Tries that didn't solve it. */
  mistakes: number;
}

/** A round of one of the games. */
export interface GameRound {
  id: string;
  /** ISO date. */
  date: string;
  /** Right turns, solved cases, or points in Turn Tide. Before those were counted, it was the seconds. */
  score: number;
  /** The most of them in a row. */
  streak: number;
  mistakes: number;
  /** Milliseconds, with everything won on the way. */
  time: number;
  /** For every kind of turn. Only in Scramble Tunnel. */
  turns: Sums;
  /** Only in Case Rush. */
  rush?: {
    set: RushSet;
    /** Only cases that the user knew came up, which is much easier. */
    known?: true;
    /** For every solved case, with the time to find it. */
    cases: Sums;
    /** Cases that were skipped or needed help, the same one maybe several times. */
    missed: string[];
    /** Every case in the order they came up. */
    tries?: RushTry[];
  };
  /** Only in Turn Tide. */
  hop?: {
    /** Turns on the beat. */
    hits: number;
    solves: number;
    /** Beats per minute at the end. */
    bpm: number;
    /** For every kind of turn: how often it came up, and how often it went wrong. */
    slips: Sums;
    /** Perfect turns and the highest combo. Only in runs with points. */
    perfect?: number;
    combo?: number;
    /** Missing in runs from before 1.9.0. Those were easier, so nobody can compare them with later ones. */
    rules?: typeof TIMED_RULES | typeof HOP_RULES;
  };
}
/** Goes up when nobody can compare the scores of Turn Tide any more. */
export const HOP_RULES = 3;
/** Just as hard, but a run was only as good as it was long. */
export const TIMED_RULES = 2;

/** What the user decided about a case. */
export interface Choice {
  caseId: string;
  /** The algorithm to learn. J Perm's first one if missing. */
  alg?: string;
  /** Algorithms added by the user. */
  own?: string[];
  /** Left out of reviews. */
  paused?: boolean;
}

/** Light or dark. `auto` is whatever the computer or phone uses. */
export type Appearance = 'auto' | 'light' | 'dark';

export interface Settings {
  inspection: boolean;
  /** Says out loud how much of the inspection is over. */
  inspectionCalls: boolean;
  followRotation: boolean;
  appearance: Appearance;
  /** Sticker colours that people with any kind of colour blindness can tell apart. */
  colorBlind: boolean;
  /** Colour of the cross in training. */
  cross: Face;
  /** The user always goes back to the same grip, so the app doesn't have to find out how they hold the cube. */
  basicGrip: boolean;
  /** Shows the algorithm right away while training. */
  showAlg: boolean;
  /** Where cases appear: set up on the real cube, or only on the screen. */
  setup: 'cube' | 'screen';
  /** Which algorithms solve a whole last layer. */
  layer: LayerKind;
  /** Cases appear with the top layer turned at random. */
  trainAnyAngle: boolean;
  reviewAnyAngle: boolean;
  /** Sets in the review deck. */
  deck: SetId[];
  newPerDay: number;
  /** Level of the cross trainer. */
  crossLevel: number;
  /** When the user got to this level, as an ISO date. Only tries from then on lead to the next one. */
  crossSince: string;
  /** The same for crosses with closed eyes. */
  blindLevel: number;
  blindSince: string;
  crossEyes: 'open' | 'closed';
  /** How much a guided solve shows by itself: nothing, where to look, or every turn. */
  guide: 'ask' | 'look' | 'turns';
  /** Which puzzles come up. */
  tactics: Theme | 'mix';
  /** The time to reach, in milliseconds. */
  goal: number;
  /** Shows all numbers about the solves, not only the most important ones. */
  extended: boolean;
  /** Short sounds, such as the one for a new best time. */
  sounds: boolean;
  /** Music in Scramble Tunnel and Case Rush. */
  gameMusic: boolean;
  /** Music in Turn Tide. */
  hopMusic: boolean;
  /** How many milliseconds after the beat the turns of somebody who is right on it arrive there. */
  hopDelay: number;
  /** Which cases come up in Case Rush. */
  rush: RushSet;
  /** The algorithms for the last layer there, also while pairs come up. */
  rushKind: 'two' | 'full';
  /** Only cases that were solved from memory before. */
  rushKnown: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  inspection: true,
  inspectionCalls: false,
  followRotation: true,
  appearance: 'auto',
  colorBlind: false,
  cross: 'U',
  basicGrip: true,
  showAlg: false,
  setup: 'cube',
  layer: 'two',
  trainAnyAngle: false,
  reviewAnyAngle: true,
  deck: ['f2l', 'oll2', 'pll2'],
  newPerDay: 10,
  crossLevel: 0,
  crossSince: '',
  blindLevel: 0,
  blindSince: '',
  crossEyes: 'open',
  guide: 'look',
  tactics: 'mix',
  goal: 60_000,
  extended: false,
  sounds: true,
  gameMusic: true,
  hopMusic: true,
  hopDelay: USUAL_DELAY,
  rush: 'two',
  rushKind: 'two',
  rushKnown: false,
};

/** Goals between 3 seconds and 10 minutes make sense. */
export const LEAST_GOAL = 3000;
export const MOST_GOAL = 600_000;

export interface Data {
  solves: Solve[];
  attempts: Attempt[];
  cards: Card[];
  choices: Choice[];
  crosses: CrossTry[];
  guided: GuidedSolve[];
  tactics: TacticTry[];
  games: GameRound[];
}

export const noData = (): Data => ({ solves: [], attempts: [], cards: [], choices: [], crosses: [], guided: [], tactics: [], games: [] });

// Checks for data from outside: backup files and the storage of earlier versions.

const isText = (value: unknown): value is string => typeof value === 'string';
const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
/** The last moment that a date can hold. A later day comes from a damaged file. */
const LAST_DAY = 8.64e15;
/** Nobody turns for longer than a day. Such a time comes from a damaged file. */
const LONGEST = 24 * 60 * 60 * 1000;
const isTime = (value: unknown): value is number => isAmount(value) && value <= LONGEST;
const isDate = (value: unknown) => isText(value) && !Number.isNaN(Date.parse(value));
const isOneOf = <T>(value: unknown, options: readonly T[]) => options.includes(value as T);

/** The recordings of a record, as far as they can be used. */
function recordingsOf(value: unknown): { recording?: Recording; earlier?: Recording[] } {
  const given = (value ?? {}) as { recording?: unknown; earlier?: unknown };
  const recording = cleanRecording(given.recording);
  const earlier = Array.isArray(given.earlier) ? given.earlier.map(cleanRecording).filter((item) => item !== null) : [];
  return { ...(recording ? { recording } : {}), ...(earlier.length ? { earlier } : {}) };
}

/** Returns a clean copy with known fields only, or null if something essential is missing. */
export function readSolve(value: unknown): Solve | null {
  const { id, date, time, penalty, scramble, scrambled, turns, recording: given } = (value ?? {}) as Solve;
  if (!isText(id) || !id || !isDate(date) || !isTime(time) || !isAmount(turns)) return null;
  const recording = cleanRecording(given);
  return recounted({
    id,
    date,
    time,
    penalty: isOneOf(penalty, ['+2', 'dnf']) ? penalty : 'none',
    scramble: isText(scramble) ? scramble : '',
    ...(isTime(scrambled) ? { scrambled } : {}),
    turns,
    ...(recording ? { recording } : {}),
  });
}

export function readAttempt(value: unknown): Attempt | null {
  const { id, date, caseId, mode, outcome, recognition, execution, turns, grade, before, session, onScreen, layer, finish } =
    (value ?? {}) as Attempt;
  if (!isText(id) || !id || !isDate(date) || !isText(caseId) || !caseById(caseId)) return null;
  if (!isOneOf(mode, ['train', 'review']) || !isOneOf(outcome, ['solved', 'detour', 'helped', 'guided'])) return null;
  if (!isAmount(recognition) || !isTime(execution) || !isAmount(turns)) return null;
  const card = readCard(before);
  return recounted({
    id, date, caseId, mode, outcome, recognition, execution, turns,
    ...(isOneOf(grade, ['again', 'hard', 'good', 'easy']) ? { grade } : {}),
    ...(before === null || card?.caseId === caseId ? { before: card } : {}),
    ...(isText(session) && session ? { session } : {}),
    ...(onScreen === true ? { onScreen } : {}),
    ...(isText(layer) && layer ? { layer } : {}),
    ...(isAmount(finish) ? { finish } : {}),
    ...recordingsOf(value),
  });
}

export function readCard(value: unknown): Card | null {
  const { caseId, state, due, interval, ease, step, reviews, lapses, firstDay } = (value ?? {}) as Card;
  if (!isText(caseId) || !caseById(caseId) || !isOneOf(state, ['learning', 'review'])) return null;
  if (![due, interval, ease, step, reviews, lapses, firstDay].every(isAmount) || ease < 1 || step > 1 || due > LAST_DAY) return null;
  return { caseId, state, due, interval, ease, step, reviews, lapses, firstDay };
}

export function readCross(value: unknown): CrossTry | null {
  const { id, date, session, cross, level, best, turns, time, outcome, isRepeat, isBlind } = (value ?? {}) as CrossTry;
  if (!isText(id) || !id || !isDate(date) || !isText(session) || !isOneOf(cross, FACES)) return null;
  if (!Number.isInteger(level) || !LEVELS[level] || !isAmount(best) || !isAmount(turns) || !isTime(time)) return null;
  if (!isOneOf(outcome, ['solved', 'helped', 'missed'])) return null;
  return recounted({
    id, date, session, cross, level, best, turns, time, outcome,
    ...(isRepeat === true ? { isRepeat } : {}),
    ...(isBlind === true ? { isBlind } : {}),
    ...recordingsOf(value),
  });
}

export function readGuided(value: unknown): GuidedSolve | null {
  const { id, date, cross, steps, recording: given } = (value ?? {}) as GuidedSolve;
  if (!isText(id) || !id || !isDate(date) || !isOneOf(cross, FACES) || !Array.isArray(steps) || !steps.length) return null;
  const read = (item: unknown): GuidedStep | null => {
    const { step, help, turns, caseId } = (item ?? {}) as GuidedStep;
    if (!isOneOf(step, STEP_IDS) || !isOneOf(help, [0, 1, 2]) || !isAmount(turns)) return null;
    return { step, help, turns, ...(isText(caseId) && caseById(caseId) ? { caseId } : {}) };
  };
  const list = steps.map(read);
  const recording = cleanRecording(given);
  return list.every((item) => item !== null) ? { id, date, cross, steps: list, ...(recording ? { recording } : {}) } : null;
}

export function readTactic(value: unknown): TacticTry | null {
  const { id, date, theme, turns, level, solved, start, cross, slot } = (value ?? {}) as TacticTry;
  if (!isText(id) || !id || !isDate(date) || !isText(theme) || !Object.hasOwn(THEMES, theme) || !isOneOf(cross, FACES)) return null;
  if (!isAmount(turns) || !isAmount(level) || typeof solved !== 'boolean' || !isText(start) || !isRealCube(start)) return null;
  const hasSlot = Array.isArray(slot) && slot.length === 2 && slot.every((face) => isOneOf(face, FACES));
  return { id, date, theme, turns, level, solved, start, cross, ...(hasSlot ? { slot: [slot[0], slot[1]] } : {}) };
}

const readSums = (value: unknown, isKnown: (name: string) => boolean): Sums =>
  Object.fromEntries(Object.entries((value ?? {}) as Sums).filter(([name, sums]) => isKnown(name) && Array.isArray(sums) && sums.length === 2 && sums.every(isAmount)));

function readRushTry(value: unknown): RushTry | null {
  const { caseId, outcome, recognition, execution, lost, turns, mistakes } = (value ?? {}) as RushTry;
  if (!isText(caseId) || !caseById(caseId) || !isOneOf(outcome, RUSH_OUTCOMES)) return null;
  if (![recognition, execution, lost].every(isTime) || !isAmount(turns) || !isAmount(mistakes)) return null;
  return { caseId, outcome, recognition, execution, lost, turns, mistakes };
}

const isTurn = (name: string) => /^[URFDLB][2']?$/.test(name);

export function readGame(value: unknown): GameRound | null {
  const { id, date, score, streak, mistakes, time, turns, rush, hop } = (value ?? {}) as GameRound;
  if (!isText(id) || !id || !isDate(date) || !isAmount(score) || score < 1 || !isAmount(streak) || !isAmount(mistakes) || !isTime(time)) return null;
  const round = { id, date, score, streak, mistakes, time, turns: readSums(turns, isTurn) };
  if (hop !== undefined) {
    if (![hop?.hits, hop?.solves, hop?.bpm].every(isAmount)) return null;
    const { hits, solves, bpm, slips, perfect, combo, rules } = hop;
    const run = { hits, solves, bpm, slips: readSums(slips, isTurn) };
    if (rules !== HOP_RULES) return { ...round, hop: { ...run, ...(rules === TIMED_RULES && { rules }) } };
    return isAmount(perfect) && isAmount(combo) ? { ...round, hop: { ...run, perfect, combo, rules } } : null;
  }
  if (rush === undefined) return round;
  // Without knowing which cases came up, its score can't be compared with others.
  if (!isOneOf(rush?.set, RUSH_SETS)) return null;
  const missed = Array.isArray(rush.missed) ? rush.missed.filter((caseId) => isText(caseId) && caseById(caseId)) : [];
  const tries = Array.isArray(rush.tries) ? rush.tries.map(readRushTry) : [];
  return {
    ...round,
    rush: {
      set: rush.set,
      ...(rush.known === true && { known: true as const }),
      cases: readSums(rush.cases, (caseId) => !!caseById(caseId)),
      missed,
      // With one of them missing, the others would tell something wrong.
      ...(tries.length && tries.every((item) => item !== null) ? { tries } : {}),
    },
  };
}

export function readChoice(value: unknown): Choice | null {
  const { caseId, alg, own, paused } = (value ?? {}) as Choice;
  const item = isText(caseId) ? caseById(caseId) : undefined;
  if (!item) return null;
  const works = (text: unknown): text is string => {
    try {
      return isText(text) && algSolves(text, item);
    } catch {
      return false;
    }
  };
  const ownAlgs = Array.isArray(own) ? own.filter(works) : [];
  // An algorithm that isn't in the library any more stays with whoever has chosen it.
  if (works(alg) && ![...item.algs, ...ownAlgs].includes(alg)) ownAlgs.push(alg);
  return {
    caseId,
    ...(isText(alg) && [...item.algs, ...ownAlgs].includes(alg) ? { alg } : {}),
    ...(ownAlgs.length ? { own: ownAlgs } : {}),
    ...(paused === true ? { paused } : {}),
  };
}

const LEVEL_NUMBERS = LEVELS.map((_, i) => i);

/** Fills gaps with defaults and drops everything unknown. */
export function readSettings(value: unknown): Settings {
  const given = (typeof value === 'object' && value ? value : {}) as Partial<Settings>;
  const defaults = DEFAULT_SETTINGS;
  const flag = (key: 'inspection' | 'inspectionCalls' | 'followRotation' | 'colorBlind' | 'basicGrip' | 'showAlg' | 'trainAnyAngle' | 'reviewAnyAngle' | 'extended' | 'sounds' | 'gameMusic' | 'hopMusic' | 'rushKnown') =>
    typeof given[key] === 'boolean' ? given[key] : defaults[key];
  return {
    inspection: flag('inspection'),
    inspectionCalls: flag('inspectionCalls'),
    followRotation: flag('followRotation'),
    appearance: isOneOf(given.appearance, ['auto', 'light', 'dark']) ? given.appearance! : defaults.appearance,
    colorBlind: flag('colorBlind'),
    cross: isOneOf(given.cross, FACES) ? given.cross! : defaults.cross,
    basicGrip: flag('basicGrip'),
    showAlg: flag('showAlg'),
    setup: isOneOf(given.setup, ['cube', 'screen']) ? given.setup! : defaults.setup,
    layer: isOneOf(given.layer, ['two', 'full']) ? given.layer! : defaults.layer,
    trainAnyAngle: flag('trainAnyAngle'),
    reviewAnyAngle: flag('reviewAnyAngle'),
    deck: Array.isArray(given.deck)
      ? given.deck.filter((id) => isOneOf(id, ['f2l', 'oll2', 'pll2', 'oll', 'pll']))
      : defaults.deck,
    crossLevel: isOneOf(given.crossLevel, LEVEL_NUMBERS) ? given.crossLevel! : defaults.crossLevel,
    crossSince: isText(given.crossSince) ? given.crossSince : defaults.crossSince,
    blindLevel: isOneOf(given.blindLevel, LEVEL_NUMBERS) ? given.blindLevel! : defaults.blindLevel,
    blindSince: isText(given.blindSince) ? given.blindSince : defaults.blindSince,
    crossEyes: isOneOf(given.crossEyes, ['open', 'closed']) ? given.crossEyes! : defaults.crossEyes,
    guide: isOneOf(given.guide, ['ask', 'look', 'turns']) ? given.guide! : defaults.guide,
    tactics: isOneOf(given.tactics, ['mix', ...THEME_IDS]) ? given.tactics! : defaults.tactics,
    goal: isAmount(given.goal) ? Math.min(MOST_GOAL, Math.max(LEAST_GOAL, Math.round(given.goal / 1000) * 1000)) : defaults.goal,
    extended: flag('extended'),
    sounds: flag('sounds'),
    gameMusic: flag('gameMusic'),
    hopMusic: flag('hopMusic'),
    hopDelay: Number.isFinite(given.hopDelay) ? Math.min(MOST_DELAY, Math.max(LEAST_DELAY, Math.round(given.hopDelay!))) : defaults.hopDelay,
    rush: isOneOf(given.rush, RUSH_SETS) ? given.rush! : defaults.rush,
    rushKind: isOneOf(given.rushKind, ['two', 'full']) ? given.rushKind! : given.rush?.startsWith?.('full') ? 'full' : defaults.rushKind,
    rushKnown: flag('rushKnown'),
    newPerDay: isAmount(given.newPerDay) ? Math.min(200, Math.round(given.newPerDay)) : defaults.newPerDay,
  };
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const keep = <T>(values: (T | null)[]): T[] => values.filter((value) => value !== null);

export function readData(value: unknown): Data {
  const data = (value ?? {}) as Partial<Record<keyof Data, unknown>>;
  return {
    solves: keep(list(data.solves).map(readSolve)),
    attempts: keep(list(data.attempts).map(readAttempt)),
    cards: keep(list(data.cards).map(readCard)),
    choices: keep(list(data.choices).map(readChoice)),
    crosses: keep(list(data.crosses).map(readCross)),
    guided: keep(list(data.guided).map(readGuided)),
    tactics: keep(list(data.tactics).map(readTactic)),
    games: keep(list(data.games).map(readGame)),
  };
}

export const byDate = (a: { date: string }, b: { date: string }) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
