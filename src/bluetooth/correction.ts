import type { Facelets } from '../cube/model';
import Cube from '../vendor/cubejs/cube.js';

/**
 * Some cubes can't be told that they are solved. Then Auf remembers what such a cube thought its position was when it was
 * solved, and counts from there.
 */

const STORAGE_KEY = 'cube-timer.solved-as';

function readAll(): Record<string, Facelets> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export const savedCorrection = (name: string): Facelets | null => readAll()[name] ?? null;

/** @param solvedAs null if the cube is right again */
export function saveCorrection(name: string, solvedAs: Facelets | null): void {
  const { [name]: _, ...others } = readAll();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(solvedAs ? { ...others, [name]: solvedAs } : others));
  } catch {
    // Storage is blocked: the user has to mark the cube as solved again next time.
  }
}

/** What the turns from one position to another one do to a solved cube. */
export function between(from: Facelets, to: Facelets): Facelets {
  const start = Cube.fromString(from);
  const back = new Cube();
  start.cp.forEach((piece, i) => {
    back.cp[piece] = i;
    back.co[piece] = (3 - start.co[i]) % 3;
  });
  start.ep.forEach((piece, i) => {
    back.ep[piece] = i;
    back.eo[piece] = start.eo[i];
  });
  return back.multiply(Cube.fromString(to)).asString();
}
