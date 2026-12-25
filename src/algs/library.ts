import { OPPOSITE, type Face, type Hold } from '../cube/geometry';
import { applyTurn, applyTurns, seenFrom, SOLVED, type Facelets, type Turn } from '../cube/model';
import { inverseOf, parseAlg, performAlg, resolve, type Move } from '../cube/notation';
import { holdsWithTop, isReached, relevant, variants, type Goal, type Stage } from '../cube/stages';
import { F2L, FULL_OLL, FULL_PLL, TWO_LOOK_OLL, TWO_LOOK_PLL, type GroupSource } from './jperm';

export type SetId = 'f2l' | 'oll2' | 'pll2' | 'oll' | 'pll';

export interface AlgCase {
  id: string;
  set: SetId;
  stage: Stage;
  group: string;
  /** Unique across all sets, such as "F2L 12" or "OLL Sune". */
  label: string;
  /** Short name within its set. */
  name: string;
  /** J Perm's algorithms, his recommendation first. */
  algs: string[];
}

export interface AlgSet {
  id: SetId;
  name: string;
  groups: { name: string; cases: AlgCase[] }[];
  cases: AlgCase[];
}

function createSet(id: SetId, name: string, prefix: string, source: GroupSource[], stageOf: (group: number) => Stage): AlgSet {
  const groups = source.map((group, index) => ({
    name: group.name,
    cases: group.cases.map(
      (item): AlgCase => ({
        id: `${id}-${item.name.toLowerCase()}`,
        set: id,
        stage: stageOf(index),
        group: group.name,
        label: `${prefix} ${item.name}`,
        name: item.name,
        algs: item.algs,
      }),
    ),
  }));
  return { id, name, groups, cases: groups.flatMap((group) => group.cases) };
}

export const SETS: AlgSet[] = [
  createSet('f2l', 'F2L', 'F2L', F2L, () => 'f2l'),
  createSet('oll2', '2-look OLL', 'OLL', TWO_LOOK_OLL, (group) => (group === 0 ? 'oll-edges' : 'oll')),
  createSet('pll2', '2-look PLL', 'PLL', TWO_LOOK_PLL, (group) => (group === 0 ? 'pll-corners' : 'pll')),
  createSet('oll', 'Full OLL', 'Full OLL', FULL_OLL, () => 'oll'),
  createSet('pll', 'Full PLL', 'Full PLL', FULL_PLL, () => 'pll'),
];

export const setById = (id: SetId): AlgSet => SETS.find((set) => set.id === id)!;

const CASES = new Map(SETS.flatMap((set) => set.cases.map((item) => [item.id, item])));
export const caseById = (id: string): AlgCase | undefined => CASES.get(id);

/** How the cube is held in the pictures: cross at the bottom. */
export const PICTURE_HOLD: Hold = { up: 'U', front: 'F' };

/** The cube before the algorithm, seen from a holder who starts it right away. */
export function pictureOf(item: AlgCase, alg = item.algs[0]): Facelets {
  return relevant(applyTurns(SOLVED, inverseOf(parseAlg(alg), PICTURE_HOLD)), item.stage);
}

/** The colour at the bottom. */
export const crossOf = (hold: Hold): Face => OPPOSITE[hold.up];

/**
 * How often the top layer has to be turned before the algorithm fits, from 0 to 3 clockwise quarter
 * turns. Null if it doesn't solve the case from any angle.
 */
export function topTurnsBefore(facelets: Facelets, moves: Move[], hold: Hold, stage: Goal): 0 | 1 | 2 | 3 | null {
  for (const amount of [0, 1, 3, 2] as const) {
    const turned = amount ? applyTurn(facelets, { face: hold.up, amount }) : facelets;
    if (isReached(performAlg(turned, moves, hold), stage, crossOf(hold))) return amount;
  }
  return null;
}

/** Whether an algorithm solves a case, possibly after turning the top layer first. */
export function solves(alg: string, item: AlgCase): boolean {
  const start = applyTurns(SOLVED, inverseOf(parseAlg(item.algs[0]), PICTURE_HOLD));
  return topTurnsBefore(start, parseAlg(alg), PICTURE_HOLD, item.stage) !== null;
}

/** Number of turns a cube reports for an algorithm, with quarter turns merged. */
export const algTurns = (alg: string): Turn[] => resolve(parseAlg(alg), PICTURE_HOLD).turns;

/** For every set: its stages, and its cases by every way they can look. */
const LOOKUPS = new Map<SetId, { stages: Stage[]; cases: Map<string, AlgCase> }>();

function lookupFor(id: SetId) {
  let lookup = LOOKUPS.get(id);
  if (!lookup) {
    const { cases } = setById(id);
    lookup = { stages: [...new Set(cases.map((item) => item.stage))], cases: new Map() };
    for (const item of cases) {
      const start = applyTurns(SOLVED, inverseOf(parseAlg(item.algs[0]), PICTURE_HOLD));
      for (const text of variants(start, item.stage, 'D')) lookup.cases.set(item.stage + text, item);
    }
    LOOKUPS.set(id, lookup);
  }
  return lookup;
}

/** Finds the case of a set that a cube shows, if any. The first two layers have to be solved, except for F2L. */
export function identify(facelets: Facelets, id: SetId, cross: Face): AlgCase | null {
  const { stages, cases } = lookupFor(id);
  const seen = seenFrom(facelets, holdsWithTop(OPPOSITE[cross])[0]);
  for (const stage of stages) {
    const item = cases.get(stage + relevant(seen, stage));
    if (item) return item;
  }
  return null;
}
