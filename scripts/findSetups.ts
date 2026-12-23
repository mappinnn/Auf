/**
 * Finds ways to set up each case that don't give its algorithm away: neither forwards nor backwards,
 * mirrored or from another side (see `src/train/disguise.ts`).
 *
 * Searches from both ends. Every position up to six turns from solved goes into a table, then every
 * position up to eight turns from the case is looked up in it. For PLL, where the whole cube has to fit,
 * a second table tells how far the corners are from solved, so that most positions needn't be looked at.
 *
 * Run with `npm run find-setups -- <case or set>...`. It prints JSON for src/algs/setups.json. Several
 * runs for different cases can go on at the same time.
 */
import { algTurns, caseById, identify, PICTURE_HOLD, setById, SETS, solves, type AlgCase, type SetId } from '../src/algs/library';
import { FACES, TURNS } from '../src/cube/geometry';
import { applyTurns, formatTurns, parseTurns, simplify, SOLVED, type Facelets, type Turn } from '../src/cube/model';
import { inverseOf, parseAlg } from '../src/cube/notation';
import { CORNERS } from '../src/cube/pieces';
import { relevant, type Stage } from '../src/cube/stages';
import { disguiseFor } from '../src/train/disguise';

const TABLE_DEPTH = 6;
/** Longest setups. Last layers have to be complete for PLL, so there are no shorter ones. */
const LONGEST: Record<Stage, number> = { f2l: 11, 'oll-edges': 12, oll: 12, 'pll-corners': 14, pll: 14 };
const WANTED = 16;
/** With so many to choose from, longer ones wouldn't be any better. For PLL, every setup is a rare find. */
const ENOUGH: Record<Stage, number> = { f2l: 1500, 'oll-edges': 1500, oll: 1500, 'pll-corners': 60, pll: 60 };

const COLORS = '.URFDLB';
const MOVES = FACES.flatMap((face) =>
  ([1, 2, 3] as const).map((amount) => {
    const from = TURNS[face][amount];
    const at = from.flatMap((source, i) => (source === i ? [] : [i]));
    return { face, amount, at: Uint8Array.from(at), from: Uint8Array.from(at, (i) => from[i]) };
  }),
);
const faceOf = (move: number) => Math.floor(move / 3);
const inverse = (move: number) => faceOf(move) * 3 + (2 - (move % 3));
/** Skips R after R, and R after L, because L R is the same. */
const FOLLOWS = Array.from({ length: 19 }, (_, last) =>
  MOVES.flatMap((_, move) => {
    if (last === 18) return [move];
    const [a, b] = [faceOf(last), faceOf(move)];
    return a === b || (a % 3 === b % 3 && b < a) ? [] : [move];
  }),
);
const ANY = 18;

// Every sticker and colour has a random number. The numbers of all stickers together identify a position.
let seed = 88172645463325252n;
const randomInt = () => {
  seed ^= (seed << 13n) & 0xffffffffffffffffn;
  seed ^= seed >> 7n;
  seed ^= (seed << 17n) & 0xffffffffffffffffn;
  return Number(seed & 0xffffffffn) | 0;
};
const Z1 = Int32Array.from({ length: 54 * 8 }, randomInt);
const Z2 = Int32Array.from({ length: 54 * 8 }, randomInt);

const state = new Uint8Array(54);
const buffer = new Uint8Array(24);
/** The two halves of the current position's number. */
const hash = new Int32Array(2);

function setState(facelets: string): void {
  hash.fill(0);
  for (let i = 0; i < 54; i++) {
    state[i] = COLORS.indexOf(facelets[i]);
    hash[0] ^= Z1[i * 8 + state[i]];
    hash[1] ^= Z2[i * 8 + state[i]];
  }
}

function turn(move: number): void {
  const { at, from } = MOVES[move];
  const count = at.length;
  for (let i = 0; i < count; i++) buffer[i] = state[from[i]];
  for (let i = 0; i < count; i++) {
    const place = at[i];
    const before = state[place];
    const after = buffer[i];
    if (before === after) continue;
    hash[0] ^= Z1[place * 8 + before] ^ Z1[place * 8 + after];
    hash[1] ^= Z2[place * 8 + before] ^ Z2[place * 8 + after];
    state[place] = after;
  }
}

/** Positions near solved, each with its distance and the last turn of a shortest way there. */
const SIZE = 1 << 24;
const keys1 = new Int32Array(SIZE);
const keys2 = new Int32Array(SIZE);
const entries = new Uint8Array(SIZE);
let filled = 0;

function slotOf(): number {
  let slot = hash[0] & (SIZE - 1);
  while (entries[slot] !== 0 && (keys1[slot] !== hash[0] || keys2[slot] !== hash[1])) slot = (slot + 1) & (SIZE - 1);
  return slot;
}
const distanceIn = (entry: number) => (entry >> 5) - 1;

function fillTable(start: string): void {
  entries.fill(0);
  filled = 0;
  const visit = (left: number, depth: number, last: number) => {
    const slot = slotOf();
    if (left === 0) {
      if (entries[slot] === 0) {
        keys1[slot] = hash[0];
        keys2[slot] = hash[1];
        entries[slot] = ((depth + 1) << 5) | last;
        filled++;
      }
      return;
    }
    // There is a shorter way to this position, so nothing new lies behind it.
    if (distanceIn(entries[slot]) < depth) return;
    for (const move of FOLLOWS[last]) {
      turn(move);
      visit(left - 1, depth + 1, move);
      turn(inverse(move));
    }
  };
  for (let depth = 0; depth <= TABLE_DEPTH; depth++) {
    setState(start);
    visit(depth, 0, ANY);
  }
}

/** The way from solved to the current position, which has to be in the table. */
function wayHere(): number[] {
  const way: number[] = [];
  for (;;) {
    const last = entries[slotOf()] & 31;
    if (last === ANY) break;
    way.push(last);
    turn(inverse(last));
  }
  way.reverse();
  for (const move of way) turn(move);
  return way;
}

/** How corners move: numbers for their order and for their twist, and what every turn makes of them. */
function numbered(read: (facelets: string) => string): { index: Map<string, number>; moves: Uint16Array } {
  const states = [SOLVED];
  const index = new Map([[read(SOLVED), 0]]);
  const next: number[] = [];
  for (let i = 0; i < states.length; i++) {
    for (const { face, amount } of MOVES) {
      const after = applyTurns(states[i], [{ face, amount }]);
      const key = read(after);
      if (!index.has(key)) index.set(key, states.push(after) - 1);
      next.push(index.get(key)!);
    }
  }
  return { index, moves: Uint16Array.from(next) };
}
const readOrder = (facelets: string) => CORNERS.map(({ stickers }) => stickers.map((i) => facelets[i]).sort().join('')).join();
const readTwist = (facelets: string) => CORNERS.map(({ stickers }) => stickers.findIndex((i) => 'UD'.includes(facelets[i]))).join('');

/** Turns that the corners alone need to be solved, for every order and twist. */
function measureCorners() {
  const [order, twist] = [numbered(readOrder), numbered(readTwist)];
  const twists = twist.index.size;
  const distance = new Int8Array(order.index.size * twists).fill(-1);
  distance[0] = 0;
  let frontier: number[] | Uint32Array = [0];
  for (let depth = 0; depth < TABLE_DEPTH + 4; depth++) {
    const next: Uint32Array = new Uint32Array(Math.min(distance.length, frontier.length * 15 + 18));
    let count = 0;
    for (const state of frontier) {
      const [a, b] = [Math.floor(state / twists), state % twists];
      for (let move = 0; move < 18; move++) {
        const after = order.moves[a * 18 + move] * twists + twist.moves[b * 18 + move];
        if (distance[after] >= 0) continue;
        distance[after] = depth + 1;
        next[count++] = after;
      }
    }
    frontier = next.subarray(0, count);
  }
  return { order, twist, twists, distance };
}
let corners: ReturnType<typeof measureCorners> | null = null;

/** Like `search`, but turns back as soon as the corners are too far away. Needs all colours of the corners. */
function searchWithCorners(goal: string, length: number, found: (moves: number[]) => void): void {
  corners ??= measureCorners();
  const { order, twist, twists, distance } = corners;
  const near = Math.min(length, TABLE_DEPTH);
  const back: number[] = [];
  const visit = (left: number, last: number, a: number, b: number) => {
    if (left === 0) {
      setState(goal);
      back.forEach(turn);
      if (distanceIn(entries[slotOf()]) === near) found([...wayHere(), ...back.map(inverse).reverse()]);
      return;
    }
    for (const move of FOLLOWS[last]) {
      const [nextA, nextB] = [order.moves[a * 18 + move], twist.moves[b * 18 + move]];
      const far = distance[nextA * twists + nextB];
      if (far < 0 || far > left - 1 + near) continue;
      back.push(move);
      visit(left - 1, move, nextA, nextB);
      back.pop();
    }
  };
  visit(length - near, ANY, order.index.get(readOrder(goal))!, twist.index.get(readTwist(goal))!);
}

/** Calls back with every setup of the given length. */
function search(goal: string, length: number, found: (moves: number[]) => void): void {
  const near = Math.min(length, TABLE_DEPTH);
  const back: number[] = [];
  const visit = (left: number, last: number) => {
    if (left === 0) {
      if (distanceIn(entries[slotOf()]) === near) found([...wayHere(), ...back.map(inverse).reverse()]);
      return;
    }
    for (const move of FOLLOWS[last]) {
      back.push(move);
      turn(move);
      visit(left - 1, move);
      turn(inverse(move));
      back.pop();
    }
  };
  setState(goal);
  visit(length - near, ANY);
}

/** Turns of the back and the bottom are awkward to do while reading. */
const EFFORT = { U: 1, R: 1, F: 1.15, L: 1.15, D: 1.5, B: 2.2 };
const effort = (turns: Turn[]) => turns.reduce((sum, { face, amount }) => sum + EFFORT[face] + (amount === 2 ? 0.3 : 0), 0);

const libraryAlgs = SETS.flatMap((set) => set.cases).flatMap((item) => item.algs.map((alg) => ({ alg, stage: item.stage })));

function setupsFor(item: AlgCase): string[] {
  const isPll = item.stage === 'pll' || item.stage === 'pll-corners';
  // After a finished case, the top layer can have any angle. Only for PLL that makes a difference.
  const goals = ([0, 1, 2, 3] as const).slice(0, isPll ? 4 : 1).map((amount) => {
    const start = amount ? applyTurns(SOLVED, [{ face: 'U', amount }]) : SOLVED;
    return relevant(applyTurns(start, inverseOf(parseAlg(item.algs[0]), PICTURE_HOLD)), item.stage);
  });
  // The same case can be in two sets, with other algorithms in each.
  const algs = [...new Set(libraryAlgs.filter(({ alg, stage }) => stage === item.stage && solves(alg, item)).map(({ alg }) => alg))];
  const isDisguised = disguiseFor(algs.map(algTurns));

  const candidates = new Map<string, number>();
  for (let length = 1; length <= LONGEST[item.stage] && candidates.size < ENOUGH[item.stage]; length++) {
    for (const goal of goals) {
      (isPll ? searchWithCorners : search)(goal, length, (moves) => {
        const turns = moves.map((i) => ({ face: MOVES[i].face, amount: MOVES[i].amount }));
        // Both halves together may be shorter, and then they were found already.
        if (simplify(turns).length !== turns.length || turns[0].face === 'U' || !isDisguised(turns)) return;
        candidates.set(formatTurns(turns), effort(turns));
      });
    }
  }

  // The easiest ones, but different: other first turns, other last turns, and another PLL afterwards.
  const chosen: { text: string; start: string; end: string; rest: string }[] = [];
  const sorted = [...candidates].sort((a, b) => a[1] - b[1]);
  const limit = Math.max(sorted[0]?.[1] ?? 0, 7) + 4.5;
  for (const allowed of [1, 2, 3, 5]) {
    for (const [text, size] of sorted) {
      if (chosen.length === WANTED || size > limit) break;
      if (chosen.some((other) => other.text === text)) continue;
      const turns = text.split(' ').filter((word, i, all) => !(i === all.length - 1 && word[0] === 'U'));
      const after: Facelets = applyTurns(SOLVED, parseTurns(text));
      const entry = {
        text,
        start: turns.slice(0, 2).join(' '),
        end: turns.slice(-2).join(' '),
        rest: item.stage === 'oll' ? (identify(applyTurns(after, algTurns(item.algs[0])), 'pll', 'D')?.id ?? '-') : text,
      };
      const isNew = (key: 'start' | 'end' | 'rest', times: number) => chosen.filter((other) => other[key] === entry[key]).length < times;
      if (isNew('start', allowed) && isNew('end', allowed) && isNew('rest', allowed * 2)) chosen.push(entry);
    }
  }
  console.error(item.label, candidates.size, chosen.length, chosen[0]?.text ?? '', '|', chosen.at(-1)?.text ?? '');
  return chosen.map(({ text }) => text);
}

const wanted = process.argv.slice(2).flatMap((id) => caseById(id) ?? setById(id as SetId).cases);
if (!wanted.length) {
  console.error(`Name at least one case or set: ${SETS.map(({ id }) => id).join(', ')}`);
  process.exit(1);
}
const result: Record<string, string[]> = {};
for (const stage of new Set(wanted.map((item) => item.stage))) {
  fillTable(relevant(SOLVED, stage));
  console.error(stage, filled, 'positions');
  for (const item of wanted.filter((entry) => entry.stage === stage)) result[item.id] = setupsFor(item);
}
console.log(JSON.stringify(result, null, 1));
