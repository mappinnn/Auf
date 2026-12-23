import { makePuzzle, puzzleFrom, type PuzzleSource, type PuzzleWish } from '../tactics/puzzle';
import { findRoute, findRoutes, randomScramble } from './solver';

export type Request =
  | { kind: 'scramble' }
  | { kind: 'route'; from: string; to: string }
  | { kind: 'routes'; from: string; targets: string[] }
  | { kind: 'puzzle'; wish: PuzzleWish }
  | { kind: 'puzzleFrom'; source: PuzzleSource };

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
  }
}

self.onmessage = ({ data }: MessageEvent<{ id: number; request: Request }>) => {
  self.postMessage({ id: data.id, result: answer(data.request) });
};
