import type { Facelets, Turn } from '../cube/model';
import type { Leg } from '../game/legs';
import type { Puzzle, PuzzleSource, PuzzleWish } from '../tactics/puzzle';
import type { Scramble } from './solver';
import type { Request } from './worker';

/** Runs the solver in a worker and keeps one scramble ready, so the next one appears at once. */
export class Scrambler {
  private readonly worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private readonly waiting = new Map<number, (result: any) => void>();
  private lastId = 0;
  private upcoming: Promise<Scramble>;

  constructor() {
    this.worker.onmessage = ({ data }) => {
      this.waiting.get(data.id)?.(data.result);
      this.waiting.delete(data.id);
    };
    this.upcoming = this.ask<Scramble>({ kind: 'scramble' });
  }

  next(): Promise<Scramble> {
    const scramble = this.upcoming;
    this.upcoming = this.ask<Scramble>({ kind: 'scramble' });
    return scramble;
  }

  route(from: Facelets, to: Facelets): Promise<Turn[]> {
    return this.ask<Turn[]>({ kind: 'route', from, to });
  }

  /** Different ways to any of the positions, the shortest first. */
  routes(from: Facelets, targets: Facelets[]): Promise<Turn[][]> {
    return this.ask<Turn[][]>({ kind: 'routes', from, targets });
  }

  puzzle(wish: PuzzleWish): Promise<Puzzle> {
    return this.ask<Puzzle>({ kind: 'puzzle', wish });
  }

  /** A puzzle from before, with its solutions. */
  puzzleFrom(source: PuzzleSource): Promise<Puzzle | null> {
    return this.ask<Puzzle | null>({ kind: 'puzzleFrom', source });
  }

  /** The parts of a solve, one after the other. */
  legs(from: Facelets): Promise<Leg[] | null> {
    return this.ask<Leg[] | null>({ kind: 'legs', from });
  }

  private ask<T>(request: Request): Promise<T> {
    const id = ++this.lastId;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.worker.postMessage({ id, request });
    });
  }
}
