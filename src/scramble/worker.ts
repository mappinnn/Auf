import { solveInLegs, type Leg } from '../game/legs';
import { makePuzzle, puzzleFrom, type PuzzleSource, type PuzzleWish } from '../tactics/puzzle';
import { findRoute, findRoutes, randomScramble } from './solver';

export type Request =
  | { kind: 'scramble' }
  | { kind: 'route'; from: string; to: string }
  | { kind: 'routes'; from: string; targets: string[] }
  | { kind: 'puzzle'; wish: PuzzleWish }
  | { kind: 'puzzleFrom'; source: PuzzleSource }
  | { kind: 'legs'; from: string };

function answer(request: Request) {
  switch (request.kind) {
    case 'scramble':
      return randomScramble();
    case 'route':
      return findRoute(request.from, request.to);
    case 'routes':
      return findRoutes(request.from, request.targets);
    case 'puzzle':
      return makePuzzle(request.wish);
    case 'puzzleFrom':
      return puzzleFrom(request.source);
    case 'legs':
      return legsFrom(request.from);
  }
}

/** Null if the position can't be solved, because the cube has lost track of itself. */
function legsFrom(from: string): Leg[] | null {
  try {
    return solveInLegs(from);
  } catch (error) {
    console.error(error);
    return null;
  }
}

self.onmessage = ({ data }: MessageEvent<{ id: number; request: Request }>) => {
  self.postMessage({ id: data.id, result: answer(data.request) });
};
