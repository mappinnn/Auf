import { CROSS_VIEWS, isCrossSolved, isSlotSolved, type Slot } from '../cube/pieces';
import { isReached, type Stage } from '../cube/stages';
import { SOLVED, type Facelets } from '../cube/model';
import type { Face } from '../cube/geometry';
import type { LayerKind } from '../train/layer';

/** The steps of a guided solve: the cross, four pairs, and then the last layer one look at a time. */
export type GuideStepId = 'cross' | 'pair' | Exclude<Stage, 'f2l'>;

const LOOKS: Record<LayerKind, Exclude<Stage, 'f2l'>[]> = {
  two: ['oll-edges', 'oll', 'pll-corners', 'pll'],
  full: ['oll', 'pll'],
};

export const PAIRS = 4;

export const stepsFor = (kind: LayerKind): GuideStepId[] => ['cross', 'pair', 'pair', 'pair', 'pair', ...LOOKS[kind]];

export const STEP_IDS: GuideStepId[] = ['cross', 'pair', 'oll-edges', 'oll', 'pll-corners', 'pll'];

/** How many of these steps are done, whatever way led there. */
export function stepsDone(facelets: Facelets, cross: Face, kind: LayerKind): number {
  const view = CROSS_VIEWS[cross];
  if (!isCrossSolved(facelets, view)) return 0;
  const pairs = view.slots.filter((slot) => isSlotSolved(facelets, slot)).length;
  if (pairs < PAIRS) return 1 + pairs;
  const open = LOOKS[kind].findIndex((stage) => !isReached(facelets, stage, cross));
  return 1 + PAIRS + (open < 0 ? LOOKS[kind].length : open);
}

export const openSlots = (facelets: Facelets, cross: Face): Slot[] => CROSS_VIEWS[cross].slots.filter((slot) => !isSlotSolved(facelets, slot));

/** Everything is done except for a last turn of the top. */
export const needsLastTurn = (facelets: Facelets, cross: Face): boolean => facelets !== SOLVED && isReached(facelets, 'pll', cross);
