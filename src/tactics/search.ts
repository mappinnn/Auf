import { crossDistance } from '../cross/table';
import { FACELETS, FACES, HOLDS, holdMap, OPPOSITE, TURNS, type Face } from '../cube/geometry';
import { applyTurn, isOpposite, SOLVED, type Facelets, type Turn } from '../cube/model';
import { CORNERS, CROSS_VIEWS, EDGES, isSlotSolved, type Piece, type Slot } from '../cube/pieces';

/**
 * Finds every shortest way to a goal and so proves that there is no shorter one. Only the pieces that matter are
 * followed, each by one of its stickers, and tables tell when a goal can't be reached any more in the turns that are left.
 */

const ALL: Turn[] = FACES.flatMap((face) => ([1, 2, 3] as const).map((amount) => ({ face, amount })));
/** For every turn, where it takes each sticker. */
const TO = ALL.map(({ face, amount }) => {
  const to = new Uint8Array(54);
  TURNS[face][amount].forEach((from, i) => (to[from] = i));
  return to;
});

/** Whether a turn may follow another one. Opposite layers go in one order only, because the other one is the same way. */
const MAY_FOLLOW = ALL.map((turn) =>
  ALL.map((last) => turn.face !== last.face && !(isOpposite(last.face, turn.face) && FACES.indexOf(last.face) > FACES.indexOf(turn.face))),
);

const FAR = 99;

/** How many turns a corner and an edge need at least to reach one of these places, if nothing else mattered. */
function pairDistances(goals: [corner: number, edge: number][]): Uint8Array {
  const table = new Uint8Array(54 * 54).fill(FAR);
  let layer = goals;
  layer.forEach(([c, e]) => (table[c * 54 + e] = 0));
  for (let distance = 1; layer.length; distance++) {
    const next: [number, number][] = [];
    for (const [c, e] of layer) {
      for (const to of TO) {
        const at = to[c] * 54 + to[e];
        if (table[at] !== FAR) continue;
        table[at] = distance;
        next.push([to[c], to[e]]);
      }
    }
    layer = next;
  }
  return table;
}

/** A sticker that tells where a piece is and which way round. */
const markOf = ({ stickers }: Piece): number => stickers[0];

function whereIs(facelets: Facelets, piece: Piece): number {
  const list = piece.faces.length === 3 ? CORNERS : EDGES;
  const at = list.find(({ stickers }) => stickers.every((i) => piece.faces.includes(facelets[i] as Face)))!;
  return at.stickers.find((i) => facelets[i] === piece.faces[0])!;
}

const isOnTop = (sticker: number, top: Face): boolean => {
  const { piece } = FACELETS[sticker];
  return FACELETS.some((other) => other.face === top && other.piece.join() === piece.join());
};

/** All places in which a corner and an edge are together on top, the way they belong. */
function joinedOnTop({ corner, edge }: Slot, cross: Face): [number, number][] {
  // Turning the whole cube around keeps them together.
  return HOLDS.map((hold): [number, number] => {
    const { stickers } = holdMap(hold);
    return [stickers[markOf(corner)], stickers[markOf(edge)]];
  }).filter((places) => places.every((sticker) => isOnTop(sticker, OPPOSITE[cross])));
}

const tables = new Map<string, Uint8Array>();
function distances(slot: Slot, goal: 'home' | 'joined', cross: Face): Uint8Array {
  const key = cross + slot.faces.join('') + goal;
  let table = tables.get(key);
  if (!table) tables.set(key, (table = pairDistances(goal === 'home' ? [[markOf(slot.corner), markOf(slot.edge)]] : joinedOnTop(slot, cross))));
  return table;
}

/** Two pieces that have to get somewhere, with a table that tells how far it is. For a single piece, both are the same. */
interface Goal {
  pieces: [Piece, Piece];
  table: Uint8Array;
}

/** Every shortest way that solves the cross again, keeps the pairs that are in, and brings one pair home or together. */
export function pairWays(start: Facelets, cross: Face, slot: Slot, goal: 'home' | 'joined', most: number): Turn[][] {
  const goals = CROSS_VIEWS[cross].slots.flatMap((other): Goal[] => {
    const pieces: Goal['pieces'] = [other.corner, other.edge];
    if (other === slot) return [{ pieces, table: distances(slot, goal, cross) }];
    return isSlotSolved(start, other) ? [{ pieces, table: distances(other, 'home', cross) }] : [];
  });
  return waysTo(start, cross, goals, most);
}

const singles = new Map<number, Uint8Array>();
function distancesOf(piece: Piece): Uint8Array {
  const home = markOf(piece);
  let table = singles.get(home);
  if (!table) singles.set(home, (table = pairDistances([[home, home]])));
  return table;
}

/** Every shortest way that solves the cross again and has all of these pieces of the first two layers at home. */
export function homeWays(start: Facelets, cross: Face, wanted: Piece[], most: number): Turn[][] {
  const goals = CROSS_VIEWS[cross].slots.flatMap((slot): Goal[] => {
    const { corner, edge } = slot;
    if (wanted.includes(corner) && wanted.includes(edge)) return [{ pieces: [corner, edge], table: distances(slot, 'home', cross) }];
    return [corner, edge].filter((piece) => wanted.includes(piece)).map((piece) => ({ pieces: [piece, piece], table: distancesOf(piece) }));
  });
  return waysTo(start, cross, goals, most);
}

function waysTo(start: Facelets, cross: Face, goals: Goal[], most: number): Turn[][] {
  const toCross = crossDistance(cross);
  const edges = CROSS_VIEWS[cross].crossEdges.map((edge) => {
    const at = whereIs(start, edge);
    // The sticker in the colour of the cross.
    return edge.faces[0] === cross ? at : EDGES.find(({ stickers }) => stickers.includes(at))!.stickers.find((i) => i !== at)!;
  });
  const first = [...edges, ...goals.flatMap(({ pieces }) => pieces.map((piece) => whereIs(start, piece)))];
  const missing = (at: ArrayLike<number>): number => {
    let most = toCross(at[0], at[1], at[2], at[3]);
    for (let i = 0; i < goals.length; i++) most = Math.max(most, goals[i].table[at[4 + 2 * i] * 54 + at[5 + 2 * i]]);
    return most;
  };
  const ways: Turn[][] = [];
  const path: number[] = [];
  const places = Array.from({ length: most + 1 }, () => new Uint8Array(first.length));
  places[0].set(first);
  const go = (depth: number, limit: number): void => {
    const at = places[depth];
    if (depth === limit) return void ways.push(path.map((i) => ALL[i]));
    const next = places[depth + 1];
    for (let turn = 0; turn < ALL.length; turn++) {
      if (depth && !MAY_FOLLOW[turn][path[depth - 1]]) continue;
      const to = TO[turn];
      for (let i = 0; i < at.length; i++) next[i] = to[at[i]];
      if (missing(next) > limit - depth - 1) continue;
      path[depth] = turn;
      go(depth + 1, limit);
    }
    path.length = depth;
  };
  for (let limit = missing(first); limit <= most; limit++) {
    go(0, limit);
    if (ways.length) return ways;
  }
  return [];
}

/** So many turns around the solved cube are known by heart. */
const KNOWN = 3;
let near: Map<Facelets, number> | null = null;
function nearSolved(): Map<Facelets, number> {
  if (near) return near;
  near = new Map([[SOLVED, 0]]);
  let layer = [SOLVED];
  for (let distance = 1; distance <= KNOWN; distance++) {
    const next: Facelets[] = [];
    for (const position of layer) {
      for (const turn of ALL) {
        const reached = applyTurn(position, turn);
        if (near.has(reached)) continue;
        near.set(reached, distance);
        next.push(reached);
      }
    }
    layer = next;
  }
  return near;
}

/** Every shortest way to the solved cube. */
export function solveWays(start: Facelets, most: number): Turn[][] {
  const known = nearSolved();
  const ways: Turn[][] = [];
  const go = (position: Facelets, path: number[], left: number): void => {
    if (left <= KNOWN && (known.get(position) ?? FAR) > left) return;
    if (left === 0) return void ways.push(path.map((i) => ALL[i]));
    for (let turn = 0; turn < ALL.length; turn++) {
      if (path.length && !MAY_FOLLOW[turn][path.at(-1)!]) continue;
      go(applyTurn(position, ALL[turn]), [...path, turn], left - 1);
    }
  };
  for (let limit = known.get(start) ?? KNOWN + 1; limit <= most; limit++) {
    go(start, [], limit);
    if (ways.length) return ways;
  }
  return [];
}
