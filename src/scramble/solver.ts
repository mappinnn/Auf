import Cube from '../vendor/cubejs/solve.js';
import { FACES } from '../cube/geometry';
import { applyTurns, formatTurns, invert, parseTurns, simplify, type Facelets, type Turn } from '../cube/model';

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

/** Turns that lead from one position to another. */
export function findRoute(from: Facelets, to: Facelets): Turn[] {
  if (from === to) return [];
  const undoTarget = new Cube().move(formatTurns(solve(Cube.fromString(to))));
  return solve(undoTarget.multiply(Cube.fromString(from)));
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
    const detour: Turn[] = i < targets.length ? [] : [{ face: FACES[Math.floor(Math.random() * 6)], amount: (1 + Math.floor(Math.random() * 3)) as Turn['amount'] }];
    routes.push(simplify([...detour, ...findRoute(applyTurns(from, detour), target)]));
  }
  return routes.sort((a, b) => a.length - b.length);
}
