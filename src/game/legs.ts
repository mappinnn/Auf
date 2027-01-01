import { identify, setById } from '../algs/library';
import { bestCross } from '../cross/table';
import { FACES, TURNS, type Face, type Hold } from '../cube/geometry';
import { applyTurns, simplify, SOLVED, type Facelets, type Turn } from '../cube/model';
import { parseAlg, resolve } from '../cube/notation';
import { CORNERS, CROSS_VIEWS, EDGES, isF2lSolved, isSlotSolved, isTopOriented, type Piece, type Slot } from '../cube/pieces';
import { isReached } from '../cube/stages';

/** A part of a solve, with all turns for a cube that is never turned as a whole. */
export interface Leg {
  kind: 'mix' | 'cross' | 'pair' | 'oll' | 'pll';
  /** Which pair or case it is. */
  name: string;
  turns: Turn[];
}

/** White on top and green in front, as in the other games. */
export const HOLD: Hold = { up: 'U', front: 'F' };
const CROSS: Face = 'D';
const VIEW = CROSS_VIEWS[CROSS];

/** How much each side slows a hand down that holds the cube like this. */
const EFFORT: Record<Face, number> = { U: 95, R: 105, L: 125, D: 135, F: 200, B: 380 };
const costOf = (turns: Turn[]) => turns.reduce((sum, { face, amount }) => sum + EFFORT[face] * (amount === 2 ? 2 : 1), 0);

/** Where every turn takes a sticker. */
const TO = Object.fromEntries(
  FACES.map((face) => [face, ([1, 2, 3] as const).map((amount) => {
    const to = new Uint8Array(54);
    TURNS[face][amount].forEach((from, i) => (to[from] = i));
    return to;
  })]),
) as Record<Face, Uint8Array[]>;
const follow = (at: number, turns: Turn[]) => turns.reduce((place, { face, amount }) => TO[face][amount - 1][place], at);

/** Turns that open a slot. */
const OPENERS: Record<string, Turn[]> = {
  FR: [{ face: 'R', amount: 1 }, { face: 'F', amount: 3 }],
  FL: [{ face: 'L', amount: 3 }, { face: 'F', amount: 1 }],
  BR: [{ face: 'R', amount: 3 }, { face: 'B', amount: 1 }],
  BL: [{ face: 'L', amount: 1 }, { face: 'B', amount: 3 }],
};
const SLOT_NAMES: Record<string, string> = { FR: 'front right', FL: 'front left', BR: 'back right', BL: 'back left' };
const keyOf = ({ faces }: Slot) => (faces.includes('F') ? 'F' : 'B') + (faces.includes('R') ? 'R' : 'L');

interface Step {
  slot: string;
  turns: Turn[];
  to: Uint8Array;
  cost: number;
}
/** Opens a slot, turns the top and closes the slot again. Nothing else at the bottom changes. */
const STEPS: Step[] = Object.entries(OPENERS).flatMap(([slot, openers]) =>
  openers.flatMap((open) =>
    ([0, 1, 2, 3] as const).flatMap((before) =>
      ([1, 2, 3] as const).map((amount) => {
        const turns: Turn[] = [...(before ? [{ face: 'U', amount: before } as Turn] : []), open, { face: 'U', amount }, { face: open.face, amount: (4 - open.amount) as Turn['amount'] }];
        return { slot, turns, to: Uint8Array.from({ length: 54 }, (_, i) => follow(i, turns)), cost: costOf(turns) };
      }),
    ),
  ),
);

/** The place of a piece: where its first sticker is. */
function find(facelets: Facelets, { faces }: Piece): number {
  const all = faces.length === 3 ? CORNERS : EDGES;
  const { stickers } = all.find(({ stickers }) => faces.every((face) => stickers.some((i) => facelets[i] === face)))!;
  return stickers.find((i) => facelets[i] === faces[0])!;
}

/** The easiest way to bring a pair home without touching the ones that are there. */
function pairWay(facelets: Facelets, slot: Slot, open: string[]): { turns: Turn[]; cost: number } | null {
  const goal = slot.corner.stickers[0] * 54 + slot.edge.stickers[0];
  const start = find(facelets, slot.corner) * 54 + find(facelets, slot.edge);
  const steps = STEPS.filter((step) => open.includes(step.slot));
  const best = new Map<number, { cost: number; from: number; step: Step | null; isFixed: boolean }>([[start, { cost: 0, from: -1, step: null, isFixed: false }]]);
  for (;;) {
    let [at, least] = [-1, Infinity];
    for (const [key, { cost, isFixed }] of best) if (!isFixed && cost < least) [at, least] = [key, cost];
    if (at < 0) return null;
    const node = best.get(at)!;
    node.isFixed = true;
    if (at === goal) break;
    for (const step of steps) {
      const next = step.to[Math.floor(at / 54)] * 54 + step.to[at % 54];
      const cost = least + step.cost;
      if (cost < (best.get(next)?.cost ?? Infinity)) best.set(next, { cost, from: at, step, isFixed: false });
    }
  }
  const turns: Turn[] = [];
  for (let node = best.get(goal)!; node.step; node = best.get(node.from)!) turns.unshift(...node.step.turns);
  return { turns: simplify(turns), cost: best.get(goal)!.cost };
}

/** The easiest algorithm for the top, together with the turn before it. */
function topWay(facelets: Facelets, kind: 'oll' | 'pll'): { name: string; turns: Turn[] } {
  const isThere = (cube: Facelets) => (kind === 'oll' ? isTopOriented(cube, VIEW) && isF2lSolved(cube, VIEW) : isReached(cube, 'pll', CROSS));
  if (isThere(facelets)) return { name: '', turns: [] };
  const found = identify(facelets, kind, CROSS);
  const item = found && setById(kind).cases.find(({ id }) => id === found.id);
  if (!item) throw new Error(`Unknown case of ${kind}`);
  const ways = item.algs.flatMap((alg) => {
    const own = resolve(parseAlg(alg), HOLD).turns;
    return ([0, 1, 2, 3] as const).map((amount) => simplify([...(amount ? [{ face: 'U', amount } as Turn] : []), ...own]));
  });
  const [turns] = ways.filter((way) => isThere(applyTurns(facelets, way))).sort((a, b) => costOf(a) - costOf(b));
  if (!turns) throw new Error(`No algorithm fits for ${kind}`);
  return { name: item.name, turns };
}

/** A whole solve as people do it: the cross at the bottom, four pairs, and two algorithms for the top. */
export function solveInLegs(facelets: Facelets): Leg[] {
  const legs: Leg[] = [];
  let now = facelets;
  const add = (leg: Leg) => {
    legs.push(leg);
    now = applyTurns(now, leg.turns);
  };
  add({ kind: 'cross', name: '', turns: bestCross(now, CROSS, (turn) => turn) });
  for (;;) {
    const open = VIEW.slots.filter((slot) => !isSlotSolved(now, slot));
    if (!open.length) break;
    const keys = open.map(keyOf);
    const [first] = open.map((slot) => ({ slot, ...pairWay(now, slot, keys)! })).sort((a, b) => a.cost - b.cost);
    add({ kind: 'pair', name: SLOT_NAMES[keyOf(first.slot)], turns: first.turns });
  }
  add({ kind: 'oll', ...topWay(now, 'oll') });
  const { name, turns } = topWay(now, 'pll');
  // The last turn puts the top in its place.
  const end = ([0, 1, 2, 3] as const).map((amount) => (amount ? [{ face: 'U', amount } as Turn] : [])).find((way) => applyTurns(now, [...turns, ...way]) === SOLVED);
  if (!end) throw new Error('Not solved');
  add({ kind: 'pll', name, turns: simplify([...turns, ...end]) });
  return tidy(legs);
}

/** The same side twice in a row is one turn, also where one part ends and the next begins. */
export function tidy(legs: Leg[]): Leg[] {
  const all: Leg[] = [];
  for (const leg of legs) {
    let { turns } = leg;
    // If two turns cancel each other out, those around them meet.
    for (let before = all.at(-1); before && turns[0]?.face === before.turns.at(-1)!.face; before = all.at(-1)) {
      turns = simplify([before.turns.at(-1)!, ...turns]);
      before.turns = before.turns.slice(0, -1);
      if (!before.turns.length) all.pop();
    }
    // Nothing is left of it, so there is no island for it either.
    if (turns.length) all.push({ ...leg, turns });
  }
  return all;
}
