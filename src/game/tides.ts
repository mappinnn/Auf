import type { Face } from '../cube/geometry';
import type { Turn } from '../cube/model';

/** Three turns on half beats, as in R U R'. A fourth one makes it R U R' U'. */
const SHORT = 3;
const LONG = 4;
/** Hands turn these without a new grip. */
const QUICK: Face[] = ['R', 'L', 'F'];

/** What is special about a solve. */
export interface Tide {
  name: string;
  about: string;
  /** Triggers in a part of the solve, at most. */
  triggers: number;
  longest: typeof SHORT | typeof LONG;
  /** How many tiles of a part hide their letter: a share of them, */
  blind: number;
  /** or at least one, from this part of the solve on. */
  oneFrom: number;
}

/** Each solve is another tide. After the last one, it goes on with the second. */
export const TIDES: Tide[] = [
  { name: 'First tide', about: 'Turn when the white frame closes. A white ribbon means quick turns.', triggers: 1, longest: SHORT, blind: 0, oneFrom: 1 },
  { name: 'Blind tide', about: 'Many letters go dark before you land. Read ahead.', triggers: 1, longest: SHORT, blind: 0.36, oneFrom: 0 },
  { name: 'Rip tide', about: "Triggers everywhere, also long ones like R U R' U'.", triggers: 9, longest: LONG, blind: 0, oneFrom: 1 },
  { name: 'Spring tide', about: 'Everything at once. No tide is higher.', triggers: 9, longest: LONG, blind: 0.36, oneFrom: 0 },
];
export const tideOf = (round: number): Tide => TIDES[round < TIDES.length ? round : 1 + ((round - 1) % (TIDES.length - 1))];

const isBack = (one: Turn | undefined, other: Turn | undefined) => !!one && !!other && one.face === other.face && one.amount !== 2 && one.amount + other.amount === 4;

/**
 * Finds the triggers in some turns: open a slot, turn the top, close the slot again.
 *
 * @returns for the first turn of each how many it has
 */
export function triggersIn(turns: Turn[], { triggers, longest }: Pick<Tide, 'triggers' | 'longest'>): Map<number, number> {
  const found = new Map<number, number>();
  for (let i = 0; i + SHORT <= turns.length && found.size < triggers; i++) {
    const [open, top, close, back] = turns.slice(i, i + LONG);
    if (!QUICK.includes(open.face) || top.face !== 'U' || top.amount === 2 || !isBack(open, close)) continue;
    const long = longest === LONG && isBack(top, back) ? LONG : SHORT;
    found.set(i, long);
    i += long - 1;
  }
  return found;
}

/** A trigger for the turns that mix a cube. */
export function triggerFor(random: () => number, not: Face | undefined): Turn[] {
  const sides = QUICK.filter((side) => side !== not);
  const face = sides[Math.floor(random() * sides.length)];
  const way = random() < 0.5 ? 1 : 3;
  return [{ face, amount: way }, { face: 'U', amount: random() < 0.5 ? 1 : 3 }, { face, amount: way === 1 ? 3 : 1 }];
}

/** Nobody has seen the first tiles of a part for long enough. */
const SEEN = 2;

/**
 * Chooses the tiles that hide their letter, never two in a row and none in a trigger.
 *
 * @param part how many parts of the solve come before this one
 * @returns how many turns come after each of them, which stays the same when a mistake adds one before it
 */
export function blindIn(turns: Turn[], tide: Tide, part: number, random: () => number): Set<number> {
  const quick = new Set([...triggersIn(turns, tide)].flatMap(([from, long]) => Array.from({ length: long }, (_, i) => from + i)));
  const free = turns.map((_, i) => i).filter((i) => i >= SEEN && !quick.has(i));
  const wanted = Math.max(Math.round(turns.length * tide.blind), Number(part >= tide.oneFrom));
  const chosen = new Set<number>();
  while (chosen.size < wanted && free.length) {
    const [place] = free.splice(Math.floor(random() * free.length), 1);
    if (!chosen.has(place - 1) && !chosen.has(place + 1)) chosen.add(place);
  }
  return new Set([...chosen].map((i) => turns.length - 1 - i));
}
