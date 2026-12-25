import type { Face } from '../cube/geometry';

/** How a game is going, for what happens behind its numbers. */
export interface GameState {
  phase: 'ready' | 'play' | 'over';
  /** From 0 to 1: how well it goes at the moment. */
  heat: number;
  /** How far the player has come. */
  points: number;
  /** Something wrong has to be put right first. */
  isOff: boolean;
  /** The next cube isn't there yet. */
  isAway: boolean;
}

export interface Scenery extends GameState {
  hit(face: Face): void;
  full(): void;
  miss(): void;
  /** Another cube comes flying in. */
  arrive(): void;
}

const NOTHING: GameState = { phase: 'ready', heat: 0, points: 0, isOff: false, isAway: false };

let state = NOTHING;
/** What is on the screen at the moment. */
export let scenery: Scenery | null = null;

export function playIn(next: Scenery | null): void {
  scenery = next;
  if (next) Object.assign(next, state);
}

export function showState(next: Partial<GameState>): void {
  state = { ...NOTHING, ...next };
  if (scenery) Object.assign(scenery, state);
}
