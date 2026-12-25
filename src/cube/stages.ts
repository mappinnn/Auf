import { FACELETS, HOLDS, type Face, type Hold } from './geometry';
import { applyTurn, seenFrom, type Facelets } from './model';
import {
  areTopCornersPermuted,
  areTopEdgesOriented,
  CORNERS,
  CROSS_VIEWS,
  EDGES,
  isF2lSolved,
  isTopOriented,
} from './pieces';

/** What an algorithm achieves. Every stage includes a solved first two layers. */
export type Stage = 'f2l' | 'oll-edges' | 'oll' | 'pll-corners' | 'pll';

/** What somebody is after: a stage, or one certain position, such as the one after a part of an algorithm. */
export type Goal = Stage | { facelets: Facelets };

/** Whether a stage is done. The last layer may still need a final turn. */
export function isReached(facelets: Facelets, stage: Goal, cross: Face): boolean {
  if (typeof stage === 'object') return facelets === stage.facelets;
  const view = CROSS_VIEWS[cross];
  if (!isF2lSolved(facelets, view)) return false;
  switch (stage) {
    case 'f2l':
      return true;
    case 'oll-edges':
      return areTopEdgesOriented(facelets, view);
    case 'oll':
      return isTopOriented(facelets, view);
    case 'pll-corners':
      return isTopOriented(facelets, view) && areTopCornersPermuted(facelets, view);
    case 'pll':
      return isTopOriented(facelets, view) && areSidesUniform(facelets, view.top);
  }
}

/** Every side of the last layer shows a single colour, and they follow each other in the right order. */
function areSidesUniform(facelets: Facelets, top: Face): boolean {
  for (const amount of [0, 1, 2, 3] as const) {
    const turned = amount ? applyTurn(facelets, { face: top, amount }) : facelets;
    if (FACELETS.every(({ face }, i) => turned[i] === face)) return true;
  }
  return false;
}

const LAST_LAYER_CENTRE = 4;

/**
 * Blanks out every sticker that doesn't matter for a stage. `seen` is the cube from its holder's point
 * of view, with the last layer on top.
 */
export function relevant(seen: Facelets, stage: Stage): Facelets {
  const result = [...seen];
  const blank = (i: number) => (result[i] = '.');
  for (const { stickers } of [...EDGES, ...CORNERS]) {
    const inLastLayer = stickers.some((i) => i < 9);
    const isEdge = stickers.length === 2;
    if (stage === 'f2l') {
      // Pieces of the last layer can be anywhere on top.
      if (stickers.some((i) => seen[i] === 'U')) stickers.forEach(blank);
    } else if (inLastLayer) {
      for (const i of stickers) {
        if (stage === 'oll-edges' && !isEdge) blank(i);
        else if ((stage === 'oll-edges' || stage === 'oll') && seen[i] !== 'U') blank(i);
        else if (stage === 'pll-corners' && isEdge && i >= 9) blank(i);
      }
    }
  }
  result[LAST_LAYER_CENTRE] = 'U';
  return result.join('');
}

export const holdsWithTop = (top: Face): Hold[] => HOLDS.filter(({ up }) => up === top);

/**
 * What matters of a position, from the four sides it can be seen and with the last layer turned in four
 * ways. All of these are the same case, so two positions show the same one if they share any of the texts.
 */
export function variants(facelets: Facelets, stage: Stage, cross: Face): string[] {
  const { top } = CROSS_VIEWS[cross];
  return [0, 1, 2, 3].flatMap((amount) => {
    const turned = amount ? applyTurn(facelets, { face: top, amount: amount as 1 | 2 | 3 }) : facelets;
    return holdsWithTop(top).map((hold) => relevant(seenFrom(turned, hold), stage));
  });
}
