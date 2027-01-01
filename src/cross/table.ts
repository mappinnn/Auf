import { FACES, TURNS, type Face } from '../cube/geometry';
import { isOpposite, type Facelets, type Turn } from '../cube/model';
import { CROSS_VIEWS, EDGES } from '../cube/pieces';

/**
 * The shortest way to every cross. Only the four edges of the cross matter, and they can be arranged in 190,080 ways,
 * so all of them fit into one table that is computed in a moment. It holds for any colour of the cross.
 */

/** The 24 stickers of edges. Where one of them is tells where the whole edge is and which way round. */
const PLACES = EDGES.flatMap(({ stickers }) => stickers);
const PLACE_OF = new Map(PLACES.map((sticker, i) => [sticker, i]));
const SIZE = PLACES.length;

export const ALL_TURNS: Turn[] = FACES.flatMap((face) => ([1, 2, 3] as const).map((amount) => ({ face, amount })));

/** For each turn, where it takes a sticker. */
const MOVES = ALL_TURNS.map(({ face, amount }) => {
  const to = new Uint8Array(SIZE);
  PLACES.forEach((sticker, i) => (to[PLACE_OF.get(TURNS[face][amount][sticker])!] = i));
  return to;
});

/** The places of the four edges of a cross, as one number. */
type Position = number;

const pack = (a: number, b: number, c: number, d: number): Position => ((a * SIZE + b) * SIZE + c) * SIZE + d;

function move(position: Position, turn: number): Position {
  const to = MOVES[turn];
  const d = position % SIZE;
  const c = Math.floor(position / SIZE) % SIZE;
  const b = Math.floor(position / SIZE ** 2) % SIZE;
  const a = Math.floor(position / SIZE ** 3);
  return pack(to[a], to[b], to[c], to[d]);
}

const homeOf = (cross: Face): Position => {
  const [a, b, c, d] = CROSS_VIEWS[cross].crossEdges.map(({ faces, stickers }) => PLACE_OF.get(stickers[faces.indexOf(cross)])!);
  return pack(a, b, c, d);
};

/** Where the edges of a cross are. The other colour of an edge tells which of the four it is. */
export function positionOf(facelets: Facelets, cross: Face): Position {
  const { crossEdges } = CROSS_VIEWS[cross];
  const order = crossEdges.map(({ faces }) => faces.find((face) => face !== cross)!);
  const found = [0, 0, 0, 0];
  for (const { stickers: [a, b] } of EDGES) {
    if (facelets[a] === cross) found[order.indexOf(facelets[b] as Face)] = PLACE_OF.get(a)!;
    else if (facelets[b] === cross) found[order.indexOf(facelets[a] as Face)] = PLACE_OF.get(b)!;
  }
  return pack(found[0], found[1], found[2], found[3]);
}

const UNKNOWN = 255;
const tables = new Map<Face, Uint8Array>();

/** The number of turns from every position to the solved cross. */
function tableOf(cross: Face): Uint8Array {
  let table = tables.get(cross);
  if (!table) tables.set(cross, (table = distancesTo(homeOf(cross))));
  return table;
}

function distancesTo(goal: Position): Uint8Array {
  const table = new Uint8Array(SIZE ** 4).fill(UNKNOWN);
  let layer = [goal];
  table[layer[0]] = 0;
  for (let distance = 1; layer.length; distance++) {
    const next: Position[] = [];
    for (const position of layer) {
      for (let turn = 0; turn < MOVES.length; turn++) {
        const reached = move(position, turn);
        if (table[reached] !== UNKNOWN) continue;
        table[reached] = distance;
        next.push(reached);
      }
    }
    layer = next;
  }
  return table;
}

/** No cross needs more turns. A half turn counts once. */
export const LONGEST_CROSS = 8;

/** How many turns the shortest way to the cross takes. */
export const crossLength = (facelets: Facelets, cross: Face): number => tableOf(cross)[positionOf(facelets, cross)];

/** The same for the four edges alone, each given by the place of its sticker in the colour of the cross. */
export function crossDistance(cross: Face): (a: number, b: number, c: number, d: number) => number {
  const table = tableOf(cross);
  const place = Uint8Array.from({ length: 54 }, (_, i) => PLACE_OF.get(i) ?? 0);
  return (a, b, c, d) => table[pack(place[a], place[b], place[c], place[d])];
}

/** Every shortest way to the cross. */
export const shortestCrosses = (facelets: Facelets, cross: Face): Turn[][] => shortestWays(positionOf(facelets, cross), tableOf(cross));

function shortestWays(from: Position, table: Uint8Array): Turn[][] {
  const ways: Turn[][] = [];
  const follow = (position: Position, done: Turn[]) => {
    const left = table[position];
    if (left === 0) return void ways.push(done);
    ALL_TURNS.forEach((turn, i) => {
      const last = done.at(-1);
      // Opposite layers can be turned in any order, which doesn't make another way.
      if (last && isOpposite(last.face, turn.face) && FACES.indexOf(last.face) > FACES.indexOf(turn.face)) return;
      const next = move(position, i);
      if (table[next] === left - 1) follow(next, [...done, turn]);
    });
  };
  follow(from, []);
  return ways;
}

/** How awkward a turn is for somebody who holds the cross at the bottom: the back is hard to reach, the bottom a little. */
const EFFORT: Record<Face, number> = { R: 0, U: 0, L: 0.4, F: 0.5, D: 0.6, B: 2 };

/** Of several ways, the one that is the easiest to turn. */
export function easiest(ways: Turn[][], seen: (turn: Turn) => Turn): Turn[] {
  const effort = (turns: Turn[]) => turns.reduce((sum, turn) => sum + EFFORT[seen(turn).face] + (turn.amount === 2 ? 0.3 : 0), 0);
  return ways.reduce((best, way) => (effort(way) < effort(best) ? way : best));
}

/** The shortest way that is the easiest to turn. */
export const bestCross = (facelets: Facelets, cross: Face, seen: (turn: Turn) => Turn): Turn[] => easiest(shortestCrosses(facelets, cross), seen);

/** Random turns of which none could be left out. */
function randomTurns(count: number, random: () => number): number[] {
  const turns: number[] = [];
  while (turns.length < count) {
    const i = Math.floor(random() * ALL_TURNS.length);
    const { face } = ALL_TURNS[i];
    const [last, before] = [turns.at(-1), turns.at(-2)].map((turn) => (turn === undefined ? undefined : ALL_TURNS[turn].face));
    if (last === face || (last && before === face && isOpposite(last, face))) continue;
    turns.push(i);
  }
  return turns;
}

/** Whether somebody who undoes the last turns of a setup comes across the solved cross soon. */
function isWayBack(from: Position, turns: number[], table: Uint8Array): boolean {
  const positions = [from];
  for (const turn of turns) positions.push(move(positions.at(-1)!, turn));
  const length = table[positions.at(-1)!];
  return positions.slice(-1 - length - 1, -1).some((position) => table[position] === 0);
}

/** Turns that a setup has more than the cross it leads to, so that it isn't simply the way back. */
const EXTRA = 3;
const SHORTEST = 6;
/** Only a few hundred crosses need 8 turns. Chance alone would take too long to find them. */
const TRIES = 2000;

/**
 * Random turns that lead from anywhere to a cross which needs the given number of turns. They never end with the
 * way back: nobody could undo the last few turns and be done.
 */
export function crossSetup(from: Facelets, cross: Face, length: number, random = Math.random): Turn[] {
  const table = tableOf(cross);
  const start = positionOf(from, cross);
  for (let tries = 0; tries < TRIES; tries++) {
    const turns = randomTurns(Math.max(SHORTEST, length + EXTRA), random);
    const reached = turns.reduce(move, start);
    if (table[reached] === length && !isWayBack(start, turns, table)) return turns.map((i) => ALL_TURNS[i]);
  }
  const goals: Position[] = [];
  table.forEach((distance, position) => distance === length && goals.push(position));
  let route: Route;
  let tries = 0;
  // From some places, every way to one of these crosses passes the solved one. Then another cross will do.
  do route = routeTo(goals[Math.floor(random() * goals.length)], start, table, random);
  while (route.isWayBack && ++tries < 20);
  return route.turns;
}

interface Route {
  turns: Turn[];
  /** It gives the solution away. */
  isWayBack: boolean;
}

/** Turns that lead from anywhere to the same cross as in `target`, without giving the solution away. */
export const crossRoute = (from: Facelets, target: Facelets, cross: Face, random = Math.random): Turn[] =>
  routeTo(positionOf(target, cross), positionOf(from, cross), tableOf(cross), random).turns;

let latest: { goal: Position; table: Uint8Array } | null = null;

function routeTo(goal: Position, start: Position, table: Uint8Array, random: () => number): Route {
  if (start === goal) return { turns: [], isWayBack: false };
  // While somebody sets up a cross, every wrong turn asks for the same goal again.
  if (latest?.goal !== goal) latest = { goal, table: distancesTo(goal) };
  const toGoal = latest.table;
  let route: number[] = [];
  let isBack = true;
  for (let tries = 0; tries < 60; tries++) {
    const detour = randomTurns(tries % 4, random);
    const ways = shortestWays(detour.reduce(move, start), toGoal);
    const way = ways[Math.floor(random() * ways.length)];
    const last = detour.length ? ALL_TURNS[detour.at(-1)!].face : null;
    if (last && way.length && (way[0].face === last || isOpposite(way[0].face, last))) continue;
    route = [...detour, ...way.map((turn) => ALL_TURNS.indexOf(turn))];
    isBack = isWayBack(start, route, table);
    if (!isBack) break;
  }
  return { turns: route.map((i) => ALL_TURNS[i]), isWayBack: isBack };
}

/** Whether the edges of the cross are at the same places. */
export const isSameCross = (a: Facelets, b: Facelets, cross: Face): boolean => positionOf(a, cross) === positionOf(b, cross);
