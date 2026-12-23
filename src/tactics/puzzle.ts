import { setById, type AlgCase } from '../algs/library';
import { ALL_TURNS, bestCross, crossLength, shortestCrosses } from '../cross/table';
import { OPPOSITE, type Face } from '../cube/geometry';
import { applyTurns, invert, simplify, SOLVED, type Facelets, type Turn } from '../cube/model';
import { parseAlg, resolve } from '../cube/notation';
import { CORNERS, CROSS_VIEWS, EDGES, isCrossSolved, isSlotSolved, type Slot } from '../cube/pieces';
import { holdFor, isJoined, nextPair } from '../guide/pairs';
import { trainingHold } from '../train/hold';
import { turnTopFirst } from '../train/guide';
import { pairWays, solveWays } from './search';
import { THEMES, type Theme } from './themes';

export interface PuzzleSource {
  theme: Theme;
  start: Facelets;
  cross: Face;
  /** The two sides of the slot it is about. */
  slot?: [Face, Face];
}

export interface Puzzle extends PuzzleSource {
  /** Turns of the shortest way. Nobody can do it with fewer. */
  turns: number;
  /** All ways with so many turns. */
  solutions: Turn[][];
  /** How hard it is, on the same scale as the user's rating. */
  level: number;
}

export interface PuzzleWish {
  theme: Theme;
  turns: number;
  cross: Face;
}

/** The slot of the puzzle, with its pieces. */
export const slotOf = ({ cross, slot }: Pick<PuzzleSource, 'cross' | 'slot'>): Slot | null =>
  (slot && CROSS_VIEWS[cross].slots.find(({ faces }) => slot.every((face) => faces.includes(face)))) ?? null;

/** Pairs that are in at the start have to be in at the end. */
export const keptSlots = ({ start, cross }: PuzzleSource): Slot[] => CROSS_VIEWS[cross].slots.filter((slot) => isSlotSolved(start, slot));

/** Whether a position is what the puzzle asks for. */
export function isGoal(facelets: Facelets, puzzle: PuzzleSource): boolean {
  const { theme, cross } = puzzle;
  if (theme === 'solve') return facelets === SOLVED;
  const view = CROSS_VIEWS[cross];
  if (!isCrossSolved(facelets, view)) return false;
  if (theme === 'cross') return true;
  const slot = slotOf(puzzle)!;
  if (!keptSlots(puzzle).every((other) => isSlotSolved(facelets, other))) return false;
  if (theme === 'insert') return isSlotSolved(facelets, slot);
  return isJoined(facelets, slot) && isOnTop(facelets, slot, cross);
}

/** Two pieces that are together may also be in a slot, or stand upright with only the corner on top. */
const isOnTop = (facelets: Facelets, { corner, edge }: Slot, cross: Face): boolean =>
  [[CORNERS, corner] as const, [EDGES, edge] as const].every(([places, piece]) =>
    places.some(({ faces, stickers }) => faces.includes(OPPOSITE[cross]) && stickers.every((i) => piece.faces.includes(facelets[i] as Face))),
  );

const longest = (theme: Theme) => Math.max(...Object.keys(THEMES[theme].levels).map(Number));

/** One solution more or less makes a puzzle a little easier or harder. */
const SINGLE = 90;
const PER_DOUBLE = 45;
const LEAST = -90;

function levelOf(theme: Theme, turns: number, solutions: number): number {
  const base = THEMES[theme].levels[turns];
  return Math.round((base + Math.max(LEAST, SINGLE - PER_DOUBLE * Math.log2(solutions))) / 5) * 5;
}

/** Works out the solutions of a position. Null if it needs more turns than any puzzle has, or none. */
export function puzzleFrom(source: PuzzleSource): Puzzle | null {
  const { theme, start, cross } = source;
  const most = longest(theme);
  const slot = slotOf(source);
  const solutions =
    theme === 'cross'
      ? crossLength(start, cross) <= most
        ? shortestCrosses(start, cross)
        : []
      : theme === 'solve'
        ? solveWays(start, most)
        : slot
          ? pairWays(start, cross, slot, theme === 'insert' ? 'home' : 'joined', most)
          : [];
  const turns = solutions[0]?.length ?? 0;
  if (!THEMES[theme].levels[turns]) return null;
  return { ...source, turns, solutions, level: levelOf(theme, turns, solutions.length) };
}

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)];

/** Random turns of which none can be left out. */
function randomTurns(count: number, random: () => number): Turn[] {
  let turns: Turn[] = [];
  while (turns.length < count) {
    const next = simplify([...turns, pick(ALL_TURNS, random)]);
    if (next.length > turns.length) turns = next;
  }
  return turns;
}

const MIX = 30;

/** A cube that is mixed, except for the cross. */
function withCross(cross: Face, random: () => number): Facelets {
  const mixed = applyTurns(SOLVED, randomTurns(MIX, random));
  return applyTurns(mixed, bestCross(mixed, cross, (turn) => turn));
}

/** In front it is easier to see than at the back. */
const SLOT_SHARES = [0.4, 0.3, 0.15, 0.15];

function randomSlot(cross: Face, random: () => number): Slot {
  const hold = trainingHold(cross);
  const { slots } = CROSS_VIEWS[cross];
  const inFront = slots.filter(({ faces }) => faces.includes(hold.front));
  const order = [...inFront, ...slots.filter((slot) => !inFront.includes(slot))];
  let at = random();
  return order.find((_, i) => (at -= SLOT_SHARES[i]) < 0) ?? order[0];
}

/** A cube with this pair in its slot and some others as well. */
function withPairs(cross: Face, slot: Slot, others: number, random: () => number): Facelets {
  let position = withCross(cross, random);
  const inPlace = () => CROSS_VIEWS[cross].slots.filter((other) => isSlotSolved(position, other));
  for (let i = 0; i < 12 && !(inPlace().includes(slot) && inPlace().length > others); i++) {
    const plan = nextPair(position, trainingHold(cross), (item) => item.algs[0], slot);
    if (!plan) break;
    position = applyTurns(position, plan.turns);
  }
  return position;
}

/** Every case of a pair with every turn of the top, and how many turns its algorithm needs. */
let starts: { item: AlgCase; top: number; length: number }[] | null = null;
const caseTurns = (item: AlgCase, top: number, hold: Parameters<typeof resolve>[1]) => simplify(resolve(turnTopFirst(parseAlg(item.algs[0]), top), hold).turns);
function caseStarts() {
  starts ??= setById('f2l').cases.flatMap((item) => [0, 1, 2, 3].map((top) => ({ item, top, length: caseTurns(item, top, trainingHold('U')).length })));
  return starts;
}

/** After so many tries, a puzzle with another number of turns is better than none. */
const TRIES = 200;

/** A new puzzle that needs exactly so many turns. */
export function makePuzzle({ theme, turns, cross }: PuzzleWish, random = Math.random): Puzzle {
  let close: Puzzle | null = null;
  for (let tries = 0; tries < TRIES || !close; tries++) {
    const puzzle = puzzleFrom(candidate(theme, turns, cross, random));
    if (!puzzle) continue;
    if (puzzle.turns === turns) return puzzle;
    if (!close || Math.abs(puzzle.turns - turns) < Math.abs(close.turns - turns)) close = puzzle;
  }
  return close;
}

function candidate(theme: Theme, turns: number, cross: Face, random: () => number): PuzzleSource {
  if (theme === 'solve') return { theme, cross, start: applyTurns(SOLVED, randomTurns(turns, random)) };
  if (theme === 'cross') return { theme, cross, start: applyTurns(withCross(cross, random), randomTurns(turns, random)) };
  const slot = randomSlot(cross, random);
  const done = withPairs(cross, slot, Math.floor(random() * 4), random);
  // An algorithm is never shorter than the shortest way.
  const fitting = caseStarts().filter(({ length }) => theme === 'pair' || (length >= turns && length <= turns + (turns < 5 ? 1 : 5)));
  const { item, top } = pick(fitting, random);
  const start = applyTurns(done, invert(caseTurns(item, top, holdFor(slot, trainingHold(cross).up))));
  return { theme, cross, start, slot: slot.faces };
}
