import Cube from './cube.js';

export default class SolvableCube extends Cube {
  constructor(other?: Cube);
  static override fromString(facelets: string): SolvableCube;
  static override random(): SolvableCube;
  /** Builds the solver's tables. Takes about a second. */
  static initSolver(): void;
  override multiply(other: Cube): SolvableCube;
  override move(alg: string): SolvableCube;
  solve(maxDepth?: number): string;
}
