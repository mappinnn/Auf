import { crossOf, identify, PICTURE_HOLD, pictureOf, setById, type AlgCase, type SetId } from '../algs/library';
import type { Face, Hold } from '../cube/geometry';
import { applyTurns, SOLVED, type Facelets } from '../cube/model';
import { parseAlg, resolve } from '../cube/notation';
import { isReached, variants, type Stage } from '../cube/stages';
import type { Attempt } from '../data/records';
import { clockTime } from './insights';
import { everySide, hiddenSetup, topTurn, type SetupPlan, type TopTurns } from './setup';

/** A whole last layer: with 2-look OLL and PLL, or with the full sets. */
export type LayerKind = 'two' | 'full';

const LOOKS: Record<LayerKind, [Stage, SetId][]> = {
  two: [
    ['oll-edges', 'oll2'],
    ['oll', 'oll2'],
    ['pll-corners', 'pll2'],
    ['pll', 'pll2'],
  ],
  full: [
    ['oll', 'oll'],
    ['pll', 'pll'],
  ],
};

/** The case to solve next on the way to a solved cube. Null once only the top has to be lined up. */
export function nextInLayer(facelets: Facelets, kind: LayerKind, cross: Face): AlgCase | null {
  const look = LOOKS[kind].find(([stage]) => !isReached(facelets, stage, cross));
  return look ? identify(facelets, look[1], cross) : null;
}

const SHUFFLE = ["F R U R' U' F'", "R U R' U R U2 R'", "R U R' U' R' F R2 U' R' U' R U R' F'", "R U' R U R U R U' R' U' R2"];
const SHUFFLES = 24;

/** Any last layer that needs an OLL, all of them about equally likely. */
export function randomLayer(hold: Hold, random = Math.random): Facelets {
  let facelets = SOLVED;
  for (;;) {
    for (let i = 0; i < SHUFFLES; i++) {
      const side = everySide(hold)[Math.floor(random() * 4)];
      const alg = SHUFFLE[Math.floor(random() * SHUFFLE.length)];
      facelets = applyTurns(facelets, resolve(parseAlg(alg), side).turns);
    }
    facelets = applyTurns(facelets, topTurn(hold, Math.floor(random() * 4) as TopTurns));
    if (!isReached(facelets, 'oll', crossOf(hold))) return facelets;
  }
}

/** Every OLL as often as it comes up in real solves: those that look the same from two sides half as often. */
const OLL_CASES = setById('oll').cases.flatMap((item) => {
  const looks = new Set(variants(pictureOf(item), 'oll', crossOf(PICTURE_HOLD)));
  return Array.from({ length: looks.size }, () => item);
});

/** Every algorithm somebody may need on the way through a last layer. */
export const layerAlgs = (kind: LayerKind, algsOf: (item: AlgCase) => string[]): string[] =>
  [...new Set(LOOKS[kind].map(([, set]) => set))].flatMap((set) => setById(set).cases.flatMap(algsOf));

/**
 * Turns that lead from a finished cube to a last layer. Null if a solver has to help.
 *
 * @param algsOf the algorithms the user may solve a case with
 */
export function layerSetup(from: Facelets, hold: Hold, kind: LayerKind, algsOf: (item: AlgCase) => string[], random = Math.random): SetupPlan[] | null {
  if (!isReached(from, 'pll', crossOf(hold))) return null;
  const item = OLL_CASES[Math.floor(random() * OLL_CASES.length)];
  // With the full sets, the setup can't remind of the other 56 OLL algorithms, because they solve something else.
  const known = kind === 'two' ? layerAlgs('two', algsOf) : [...algsOf(item), ...setById('pll').cases.flatMap(algsOf)];
  return hiddenSetup(item, hold, Math.floor(random() * 4) as TopTurns, known, random);
}

/** A last layer that was solved without a break. */
export interface Layer {
  id: string;
  /** When its last case was solved, as an ISO date. */
  date: string;
  attempts: Attempt[];
  /** Milliseconds from the first turn to the solved cube. */
  time: number;
  /** Every case was solved from memory. */
  isClean: boolean;
}

/** Which algorithms these attempts at a last layer used. */
export const kindOf = (attempts: Attempt[]): LayerKind =>
  LOOKS.two.some(([, set]) => attempts[0].caseId.startsWith(`${set}-`)) ? 'two' : 'full';

/** Which last layers were a new best when they were solved. Only those from memory count, each kind on its own. */
export function newBestLayers(layers: Layer[]): Set<string> {
  const best: Partial<Record<LayerKind, number>> = {};
  return new Set(
    layers.flatMap(({ id, attempts, time, isClean }) => {
      const kind = kindOf(attempts);
      const before = best[kind];
      if (!isClean || (before !== undefined && time >= before)) return [];
      best[kind] = time;
      return before === undefined ? [] : [id]; // the first time is no improvement
    }),
  );
}

interface LayerGroup {
  id: string;
  attempts: Attempt[];
  /** Null if the last layer was given up. */
  layer: Layer | null;
}

/** Puts the cases of last layers together again, oldest first. */
export function groupsOf(attempts: Attempt[]): LayerGroup[] {
  const groups = new Map<string, Attempt[]>();
  for (const attempt of attempts) {
    if (!attempt.layer) continue;
    const group = groups.get(attempt.layer);
    if (group) group.push(attempt);
    else groups.set(attempt.layer, [attempt]);
  }
  return [...groups].map(([id, list]) => {
    const { date, finish } = list.at(-1)!;
    const isClean = list.every(({ outcome }) => outcome === 'solved');
    return { id, attempts: list, layer: finish === undefined ? null : { id, date, attempts: list, time: clockTime(list), isClean } };
  });
}

/** Whole last layers only, without those that were given up. */
export const layersOf = (attempts: Attempt[]): Layer[] => groupsOf(attempts).flatMap(({ layer }) => layer ?? []);
