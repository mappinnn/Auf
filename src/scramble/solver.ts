import Cube from '../vendor/cubejs/solve.js';
import { FACES, OPPOSITE } from '../cube/geometry';
import { applyTurn, formatTurns, invert, parseTurns, simplify, type Facelets, type Turn } from '../cube/model';

let ready = false;

function solve(cube: Cube): Turn[] {
  if (!ready) {
    Cube.initSolver();
    ready = true;
  }
  return simplify(parseTurns(cube.solve()));
}

export interface Scramble {
  turns: Turn[];
  /** What the cube looks like once it is scrambled. */
  target: Facelets;
}

/** Every reachable position is equally likely, as in WCA scrambles. */
export function randomScramble(): Scramble {
  for (;;) {
    const cube = Cube.random();
    const turns = invert(solve(cube));
    if (turns.length > 1) return { turns, target: cube.asString() };
  }
}

/** Up to here, trying all turns takes only a moment. */
const NEARBY = 3;

/** The shortest way between two positions that are only a few turns apart. The solver doesn't look for the shortest. */
function findNearby(from: Facelets, to: Facelets): Turn[] | null {
  const visit = (position: Facelets, left: number, last?: Turn): Turn[] | null => {
    if (left === 0) return position === to ? [] : null;
    for (const face of FACES) {
      if (face === last?.face || (face === OPPOSITE[last?.face ?? face] && face < last!.face)) continue;
      for (const amount of [1, 2, 3] as const) {
        const turn = { face, amount };
        const rest = visit(applyTurn(position, turn), left - 1, turn);
        if (rest) return [turn, ...rest];
      }
    }
    return null;
  };
  for (let length = 1; length <= NEARBY; length++) {
    const way = visit(from, length);
    if (way) return way;
  }
  return null;
}

/** The solver goes through a position in the middle, so its way may reach the goal and then lead round in a circle. */
function untilThere(from: Facelets, to: Facelets, way: Turn[]): Turn[] {
  let position = from;
  const end = way.findIndex((turn) => (position = applyTurn(position, turn)) === to);
  return way.slice(0, end + 1);
}

function solveTo(from: Facelets, to: Facelets): Turn[] {
  const undoTarget = new Cube().move(formatTurns(solve(Cube.fromString(to))));
  return solve(undoTarget.multiply(Cube.fromString(from)));
}

/** Turns that lead from one position to another. */
export function findRoute(from: Facelets, to: Facelets): Turn[] {
  if (from === to) return [];
  return findNearby(from, to) ?? untilThere(from, to, solveTo(from, to));
}

/**
 * Different ways to the given positions, the shortest first. When there are fewer positions than ways
 * wanted, more ways begin with some other turn. Stops looking when the time is up.
 */
export function findRoutes(from: Facelets, targets: Facelets[], count = 8, timeLimit = 400): Turn[][] {
  const end = performance.now() + timeLimit;
  const routes: Turn[][] = [];
  for (let i = 0; i < count && (i === 0 || performance.now() < end); i++) {
    const target = targets[i % targets.length];
    if (i < targets.length) {
      routes.push(findRoute(from, target));
      continue;
    }
    const detour: Turn = { face: FACES[Math.floor(Math.random() * 6)], amount: (1 + Math.floor(Math.random() * 3)) as Turn['amount'] };
    routes.push(untilThere(from, target, simplify([detour, ...solveTo(applyTurn(from, detour), target)])));
  }
  return routes.sort((a, b) => a.length - b.length);
}
