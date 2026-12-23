import { algTurns, crossOf, PICTURE_HOLD, setById, type AlgCase } from '../algs/library';
import { FACELETS, holdMap, OPPOSITE, rightOf, rotateHold, sameHold, TURNS, type Face, type Hold } from '../cube/geometry';
import { applyTurn, applyTurns, seenFrom, simplify, SOLVED, type Facelets, type Turn } from '../cube/model';
import { formatAlg, inverseOf, isRotation, parseAlg, resolve, type Move } from '../cube/notation';
import { CORNERS, CROSS_VIEWS, EDGES, isCrossSolved, isSlotSolved, type Piece, type Slot } from '../cube/pieces';
import { holdsWithTop } from '../cube/stages';
import { turnTopFirst } from '../train/guide';
import { openSlots } from './steps';

/**
 * Finds the next pair the way somebody does who knows J Perm's algorithms: look at every open slot, take the pair that
 * is the easiest to get in, and free pieces that are stuck in the wrong slot.
 */

/** Where a corner and an edge are, as somebody sees them who has their slot at the front right. */
type Place = string;

const pieceWith = (list: Piece[], colors: string) => list.find(({ faces }) => faces.length === colors.length && [...colors].every((face) => faces.includes(face as Face)))!;
const [CORNER, EDGE] = [pieceWith(CORNERS, 'DFR'), pieceWith(EDGES, 'FR')];

/** The sticker that shows the colour of a piece's first face. It tells where the piece is and which way round. */
function find(seen: Facelets, list: Piece[], { faces }: Piece): number {
  for (const { stickers } of list) {
    if (stickers.every((i) => faces.includes(seen[i] as Face))) return stickers.find((i) => seen[i] === faces[0])!;
  }
  return -1;
}

const placeOf = (seen: Facelets): Place => `${find(seen, CORNERS, CORNER)},${find(seen, EDGES, EDGE)}`;

/** Every way a pair can be when nothing of it is stuck in another slot. */
let known: Map<Place, AlgCase> | null = null;
function cases(): Map<Place, AlgCase> {
  if (known) return known;
  known = new Map();
  for (const item of setById('f2l').cases) {
    const start = applyTurns(SOLVED, inverseOf(parseAlg(item.algs[0]), PICTURE_HOLD));
    for (const amount of [0, 1, 2, 3] as const) known.set(placeOf(amount ? applyTurn(start, { face: 'U', amount }) : start), item);
  }
  return known;
}

/** How somebody holds the cube who has this slot at the front right. */
export const holdFor = ({ faces }: Slot, top: Face): Hold =>
  holdsWithTop(top).find((hold) => faces.includes(hold.front) && faces.includes(rightOf(hold)))!;

/** The case a pair shows. Null if a piece of it is stuck in another slot. */
export const pairCase = (facelets: Facelets, slot: Slot, cross: Face): AlgCase | null =>
  cases().get(placeOf(seenFrom(facelets, holdFor(slot, OPPOSITE[cross])))) ?? null;

/** Most algorithms prepare the pair first and then put it in, always in one of a few ways. */
export interface PairParts {
  /** Moves of the first part, including a turn of the top before it. 0 if the pair is ready to go in. */
  at: number;
  /** The pair is together before it goes in. Otherwise corner and edge only meet when the slot is lifted. */
  isJoined: boolean;
}

export interface PairPlan {
  /** The slot to fill, or the one to empty first. */
  slot: Slot;
  /** `free` only takes pieces out of a slot in which they are stuck. */
  kind: 'insert' | 'free';
  item: AlgCase | null;
  /** How to hold the cube for the algorithm. */
  hold: Hold;
  /** Without a rotation at the start. */
  alg: string;
  /** Quarter turns of the top before it. */
  topTurns: number;
  turns: Turn[];
  /** How it goes in. Null if the algorithm has no such parts. */
  parts: PairParts | null;
}

/** Slices and wide turns are hard to follow for somebody who is new to pairs. */
const isAwkward = ({ name }: Move) => 'MESrlufdb'.includes(name);

/** The algorithm to show: the user's own choice, or else the recommended one, unless there is an easier one. */
export function easyAlg(item: AlgCase, chosen: string, isOwnChoice: boolean): string {
  if (isOwnChoice || !parseAlg(chosen).some(isAwkward)) return chosen;
  return item.algs.find((alg) => !parseAlg(alg).some(isAwkward)) ?? chosen;
}

/** Moves the rotation at the start of an algorithm into the way the cube is held. */
export function holdFirst(alg: string, hold: Hold): { alg: string; hold: Hold } {
  const moves = parseAlg(alg);
  const count = moves.findIndex((move) => !isRotation(move));
  if (count <= 0) return { alg, hold };
  const rotations = moves.slice(0, count);
  if (rotations.some(({ name }) => name !== 'y')) return { alg, hold };
  const turned = rotations.reduce((now, { amount }) => rotateHold(now, 'y', amount), hold);
  return { alg: writeAlg(moves.slice(count)), hold: turned };
}

/** Keeps the brackets, because they show what belongs together. */
function writeAlg(moves: Move[]): string {
  const groups: Move[][] = [];
  for (const move of moves) {
    if (groups.at(-1)?.[0].group === move.group) groups.at(-1)!.push(move);
    else groups.push([move]);
  }
  return groups.length === 1 ? formatAlg(groups[0]) : groups.map((group) => (group.length > 1 ? `(${formatAlg(group)})` : formatAlg(group))).join(' ');
}

/** The first two layers as far as they are done stay as they are, and the slot gets filled. */
function fills(after: Facelets, slot: Slot, keep: Slot[], cross: Face): boolean {
  return isSlotSolved(after, slot) && isCrossSolved(after, CROSS_VIEWS[cross]) && keep.every((other) => isSlotSolved(after, other));
}

/** Whether corner and edge of a slot sit next to each other the way they belong. */
export function isJoined(facelets: Facelets, { corner, edge }: Slot): boolean {
  const at = (list: Piece[], { faces }: Piece) => list.find(({ stickers }) => stickers.every((i) => faces.includes(facelets[i] as Face)))!;
  const [c, e] = [at(CORNERS, corner), at(EDGES, edge)];
  return edge.faces.every((color) => {
    const cornerSide = c.faces[c.stickers.findIndex((i) => facelets[i] === color)];
    const edgeSide = e.faces[e.stickers.findIndex((i) => facelets[i] === color)];
    return cornerSide === edgeSide;
  });
}

/** Shorter parts aren't worth a name of their own. */
const PART = 3;

function partsOf(facelets: Facelets, moves: Move[], hold: Hold, slot: Slot): PairParts | null {
  const togetherAfter = (count: number) => isJoined(applyTurns(facelets, resolve(moves.slice(0, count), hold).turns), slot);
  const [lift, , lower] = moves.slice(-3);
  if (moves.length >= PART && lift.name === lower.name && lift.amount + lower.amount === 4) {
    // Lift the slot, turn the top, lower the slot. The turn of the top before that belongs to it.
    let at = moves.length - PART;
    const isTogether = togetherAfter(at);
    while (at > 0 && (moves[at - 1].name === 'U' || isRotation(moves[at - 1]))) at--;
    return at === 0 || at >= PART ? { at, isJoined: isTogether } : null;
  }
  let at = moves.length;
  while (at > 0 && togetherAfter(at - 1)) at--;
  return at >= PART && moves.length - at >= PART ? { at, isJoined: true } : null;
}

export type AlgOf = (item: AlgCase) => string;

/** The algorithm that puts a pair in right away. Null if a piece of it is stuck. */
function insert(facelets: Facelets, slot: Slot, keep: Slot[], cross: Face, algOf: AlgOf): PairPlan | null {
  const item = pairCase(facelets, slot, cross);
  if (!item) return null;
  const slotHold = holdFor(slot, OPPOSITE[cross]);
  for (const choice of [algOf(item), ...item.algs]) {
    const { alg, hold } = holdFirst(choice, slotHold);
    const moves = parseAlg(alg);
    for (const topTurns of [0, 1, 3, 2]) {
      const all = turnTopFirst(moves, topTurns);
      const turns = simplify(resolve(all, hold).turns);
      if (!fills(applyTurns(facelets, turns), slot, keep, cross)) continue;
      return { slot, kind: 'insert', item, hold, alg, topTurns, turns, parts: partsOf(facelets, all, hold, slot) };
    }
  }
  return null;
}

/** Short triggers that take a corner and an edge out of the slot at the front right, or at the front left. */
const RIGHT = ["R U R'", "R U' R'", "R U2 R'"];
const LEFT = ["L' U' L", "L' U L", "L' U2 L"];

interface Way {
  slot: Slot;
  alg: string;
  hold: Hold;
  topTurns: number;
  turns: Turn[];
  /** Where it takes every sticker. */
  to: number[];
}

const waysOf = new Map<Slot, Way[]>();
/** All triggers for a slot, each after any turn of the top. */
function ways(slot: Slot, cross: Face): Way[] {
  const done = waysOf.get(slot);
  if (done) return done;
  const right = holdFor(slot, OPPOSITE[cross]);
  const left = rotateHold(right, 'y', 1);
  const list = ([[RIGHT, right], [LEFT, left]] as const).flatMap(([algs, hold]) =>
    algs.flatMap((alg) =>
      [0, 1, 3, 2].map((topTurns): Way => {
        const turns = simplify(resolve(turnTopFirst(parseAlg(alg), topTurns), hold).turns);
        const to = FACELETS.map((_, i) => i);
        // Every sticker is followed through all turns.
        for (const { face, amount } of turns) {
          const next: number[] = [];
          TURNS[face][amount].forEach((from, i) => (next[from] = i));
          to.forEach((at, i) => (to[i] = next[at]));
        }
        return { slot, alg, hold, topTurns, turns, to };
      }),
    ),
  );
  waysOf.set(slot, list);
  return list;
}

/** For the places of a corner and an edge, how many turns it takes to put them in. */
type Lengths = Map<number, number>;
const lengthsOf = new Map<Slot, Lengths>();
const both = (corner: number, edge: number) => corner * 54 + edge;

function lengths(slot: Slot, cross: Face): Lengths {
  const done = lengthsOf.get(slot);
  if (done) return done;
  const { stickers } = holdMap(holdFor(slot, OPPOSITE[cross]));
  const list: Lengths = new Map();
  for (const [place, item] of cases()) {
    const [corner, edge] = place.split(',').map(Number);
    list.set(both(stickers[corner], stickers[edge]), algTurns(item.algs[0]).length);
  }
  lengthsOf.set(slot, list);
  return list;
}

/** Where the corner and the edge of a slot are at the moment, by the same stickers as in the cases. */
function track(facelets: Facelets, slot: Slot, cross: Face): [number, number] {
  const hold = holdFor(slot, OPPOSITE[cross]);
  const { stickers } = holdMap(hold);
  const seen = seenFrom(facelets, hold);
  return [stickers[find(seen, CORNERS, CORNER)], stickers[find(seen, EDGES, EDGE)]];
}

/** What it takes to turn the cube around first, in turns. */
const ROTATION = 1.5;
const costOf = ({ turns, hold }: Pick<PairPlan, 'turns' | 'hold'>, now: Hold) => turns.length + (sameHold(hold, now) ? 0 : ROTATION);
/** The pair that was shown before stays, unless another one is this much shorter. */
const LOYAL = 4;

const cheapest = <T>(list: T[], cost: (item: T) => number): T | null =>
  list.reduce<{ item: T; at: number } | null>((best, item) => {
    const at = cost(item);
    return !best || at < best.at ? { item, at } : best;
  }, null)?.item ?? null;

/**
 * The easiest pair to put in next.
 *
 * @param now how the cube is held at the moment
 * @param prefer the pair that was shown last
 */
export function nextPair(facelets: Facelets, now: Hold, algOf: AlgOf, prefer: Slot | null = null): PairPlan | null {
  const cross = crossOf(now);
  const open = openSlots(facelets, cross);
  const keep = CROSS_VIEWS[cross].slots.filter((slot) => !open.includes(slot));
  const cost = (plan: PairPlan) => costOf(plan, now) - (plan.slot === prefer ? LOYAL : 0);
  const direct = open.flatMap((slot) => insert(facelets, slot, keep, cross, algOf) ?? []);
  if (direct.length) return cheapest(direct, cost);

  // Every pair has a piece that is stuck. Take one out so that a pair can follow with as few turns as possible.
  const pairs = open.map((slot) => ({ at: track(facelets, slot, cross), lengths: lengths(slot, cross) }));
  const freed = (...steps: Way[]): number => {
    let best = Infinity;
    for (const { at: [corner, edge], lengths: known } of pairs) {
      let [c, e] = [corner, edge];
      for (const { to } of steps) [c, e] = [to[c], to[e]];
      best = Math.min(best, known.get(both(c, e)) ?? Infinity);
    }
    return best;
  };
  const all = open.flatMap((slot) => ways(slot, cross));
  const enough = all.filter((way) => freed(way) < Infinity);
  const best = enough.length
    ? cheapest(enough, (way) => costOf(way, now) + freed(way))
    : // Two slots have to be emptied. The second one follows when the first is empty.
      cheapest(all, (way) => costOf(way, now) + Math.min(...all.map((second) => second.turns.length + freed(way, second))));
  if (!best) return null;
  const { slot, alg, hold, topTurns, turns } = best;
  return { slot, alg, hold, topTurns, turns, kind: 'free', item: null, parts: null };
}

/** Where a piece of a pair is, in a holder's words. */
export function whereIs(facelets: Facelets, piece: Piece, slot: Slot, cross: Face): 'home' | 'twisted' | 'top' | 'stuck' {
  const list = piece.faces.length === 3 ? CORNERS : EDGES;
  const at = list.find(({ stickers }) => stickers.every((i) => piece.faces.includes(facelets[i] as Face)))!;
  if (at.faces.includes(OPPOSITE[cross])) return 'top';
  const home = piece.faces.length === 3 ? slot.corner : slot.edge;
  if (at !== home) return 'stuck';
  return at.stickers.every((i, n) => facelets[i] === at.faces[n]) ? 'home' : 'twisted';
}
