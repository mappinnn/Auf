import { algTurns, crossOf, PICTURE_HOLD, type AlgCase } from '../algs/library';
import STORED from '../algs/setups.json';
import { holdMap, OPPOSITE, sameHold, type Face, type Hold } from '../cube/geometry';
import { applyTurns, invert, parseTurns, simplify, SOLVED, type Facelets, type Turn } from '../cube/model';
import { inverseOf, parseAlg, resolve } from '../cube/notation';
import { holdsWithTop, isReached, type Stage } from '../cube/stages';
import { ScrambleTracker } from '../scramble/tracker';
import { disguiseFor } from './disguise';

/** Turns that lead to a case, for one way of holding the cube. */
export interface SetupPlan {
  hold: Hold;
  turns: Turn[];
}

export type TopTurns = 0 | 1 | 2 | 3;

const SETUPS = Object.fromEntries(
  Object.entries(STORED as Record<string, string[]>).map(([id, list]) => [id, list.map(parseTurns)]),
);
/** The last setup of every case, so that the next one is different. */
const lastSetups = new Map<string, Turn[]>();

/**
 * Turns that lead to a case without giving its algorithm away, found by `scripts/findSetups.ts`. They work
 * from every position in which the case's goal is reached already, so usually right after the previous
 * case. Otherwise the result is null and a solver has to help.
 *
 * @param known the algorithms the user may solve the case with, including their own ones
 */
export function caseSetup(from: Facelets, item: AlgCase, hold: Hold, topTurns: TopTurns, known: string[], random = Math.random): SetupPlan[] | null {
  if (!isReached(from, item.stage, crossOf(hold))) return null;
  return hiddenSetup(item, hold, topTurns, known, random);
}

/** So many turns away from the end of the last case, the solver finds a better way. */
const WAY_BACK = 3;

/**
 * Undoes turns after the end of the last case that were only meant for the app, like the one that asks to repeat it.
 * From there, the short setups fit again.
 *
 * @param extra all turns since the end of the case
 */
export function wayBack(from: Facelets, extra: Turn[], stage: Stage, hold: Hold): Turn[] {
  // The angle of the top doesn't matter, so its turns can often stay.
  for (const turns of [[], extra.filter(({ face }) => face !== hold.up), extra]) {
    const back = invert(simplify(turns));
    if (back.length <= WAY_BACK && isReached(applyTurns(from, back), stage, crossOf(hold))) return back;
  }
  return [];
}

/** Puts turns in front of a setup. After a turn of a side layer, it can't fit every side any more. */
export function startWith(back: Turn[], plans: SetupPlan[]): SetupPlan[] {
  const { up } = plans[0].hold;
  const fitsAll = back.every(({ face }) => face === OPPOSITE[up]);
  return (fitsAll ? plans : plans.slice(0, 1)).map(({ hold, turns }) => ({ hold, turns: simplify([...back, ...turns]) }));
}

/** One of the stored setups that has nothing in common with the known algorithms, not even after the turn of the top. */
export function hiddenSetup(item: AlgCase, hold: Hold, topTurns: TopTurns, known: string[], random = Math.random): SetupPlan[] | null {
  const isDisguised = disguiseFor(known.map(algTurns));
  const options = SETUPS[item.id].filter((option) => isDisguised(simplify([...option, ...topTurn(PICTURE_HOLD, topTurns)])));
  if (options.length === 0) return null;
  const last = lastSetups.get(item.id);
  const turns = pick(options.length > 1 ? options.filter((option) => option !== last) : options, random);
  lastSetups.set(item.id, turns);
  return planFor(turns, hold, topTurns);
}

/** The first of the solver's ways that doesn't give a known algorithm away. */
export function hiddenRoute(routes: Turn[][], hold: Hold, known: string[]): Turn[] | undefined {
  const isDisguised = disguiseFor(known.map(algTurns));
  return routes.find((turns) => isDisguised(turns.map((turn) => asSeenBy(hold, turn))));
}

/** The same setup with every side in front. */
export const planFor = (turns: Turn[], hold: Hold, topTurns: TopTurns): SetupPlan[] =>
  everySide(hold).map((side) => ({
    hold: side,
    turns: fromFinished([...turns.map((turn) => moveTo(side, turn, PICTURE_HOLD)), ...topTurn(side, topTurns)], side),
  }));

export const setupsOf = (item: AlgCase): Turn[][] => SETUPS[item.id];

const pick = <T>(list: T[], random: () => number): T => list[Math.floor(random() * list.length)];

/** The case with everything else shuffled as far as it doesn't matter, as it comes up in a real solve. */
export function randomTarget(item: AlgCase, alg: string, hold: Hold, topTurns: TopTurns, random = Math.random): Facelets {
  const base = shuffleLastLayer(item.stage, hold, random);
  return applyTurns(base, [...inverseOf(parseAlg(alg), hold), ...topTurn(hold, topTurns)]);
}

/** Makes plans from the solver's turns. Other sides can only be in front if the goal is reached already. */
export function solverSetup(from: Facelets, stage: Stage, hold: Hold, turns: Turn[]): SetupPlan[] {
  if (!isReached(from, stage, crossOf(hold))) return [{ hold, turns }];
  return everySide(hold).map((side) => ({
    hold: side,
    turns: fromFinished(turns.map((turn) => moveTo(side, turn, hold)), side),
  }));
}

/** When a case is finished, the angle of the top layer doesn't matter, so the next setup needn't start with it. */
function fromFinished(turns: Turn[], { up }: Hold): Turn[] {
  const list = simplify(turns);
  return list[0]?.face === up ? list.slice(1) : list;
}

/** The turn that feels the same when the cube is held differently. */
const moveTo = (hold: Hold, turn: Turn, original: Hold): Turn => ({
  face: holdMap(hold).toCube[holdMap(original).toHolder[turn.face]],
  amount: turn.amount,
});

export const topTurn = (hold: Hold, amount: TopTurns): Turn[] => (amount ? [{ face: hold.up, amount }] : []);

/** The given hold first, then the other three sides in front. */
export const everySide = (hold: Hold): Hold[] => [hold, ...holdsWithTop(hold.up).filter((side) => !sameHold(side, hold))];

const SHUFFLES: Record<'permute' | 'corners' | 'edges' | 'orient', string[]> = {
  // Move corners and edges of the last layer without twisting them.
  permute: ["R U R' U' R' F R2 U' R' U' R U R' F'", "R U' R U R U R U' R' U' R2", "F R U' R' U' R U R' F' R U R' U' R' F R F'"],
  edges: ["R U' R U R U R U' R' U' R2", 'M2 U M2 U2 M2 U M2'],
  corners: ["R U R' U R U2 R'", "R U2 R' U' R U' R'"],
  orient: ["F R U R' U' F'", "R U R' U R U2 R'"],
};

/** A solved cube with everything shuffled that comes after a stage. */
function shuffleLastLayer(stage: Stage, hold: Hold, random: () => number): Facelets {
  const pools: Record<Stage, string[]> = {
    f2l: [...SHUFFLES.orient, ...SHUFFLES.permute],
    'oll-edges': [...SHUFFLES.corners, ...SHUFFLES.permute],
    oll: SHUFFLES.permute,
    'pll-corners': SHUFFLES.edges,
    pll: [],
  };
  const pool = pools[stage];
  let facelets = SOLVED;
  for (let i = 0; pool.length && i < 6; i++) {
    const side = everySide(hold)[Math.floor(random() * 4)];
    facelets = applyTurns(facelets, resolve(parseAlg(pool[Math.floor(random() * pool.length)]), side).turns);
  }
  return facelets;
}

/**
 * Follows the cube through a setup. A case looks the same with any side in front, so the first turn of
 * a side layer shows how the cube is held, and the plan for that side is used from then on.
 */
export class SetupTracker {
  private trackers!: ScrambleTracker[];
  private active = 0;
  private sideIsKnown = false;
  private from!: Facelets;

  constructor(
    from: Facelets,
    readonly plans: SetupPlan[],
    /** The user may begin with another side in front than the first plan says. */
    private readonly canChange = true,
  ) {
    this.startFrom(from);
  }

  private startFrom(facelets: Facelets): void {
    this.from = facelets;
    this.trackers = this.plans.map(({ turns }) => new ScrambleTracker(facelets, turns));
  }

  turn(turn: Turn, before: Facelets, facelets: Facelets): void {
    // Several sides fit only if the last case is finished. Then a final turn of the top is no mistake.
    if (before === this.from && turn.face === this.hold.up && this.plans.length > 1) return this.startFrom(facelets);

    for (const tracker of this.trackers) tracker.turn(turn, facelets);
    if (facelets === this.from) {
      this.sideIsKnown = false;
    } else if (!this.sideIsKnown) {
      const fitting = this.isOnTrack(this.active) || !this.canChange ? this.active : this.trackers.findIndex((_, i) => this.isOnTrack(i));
      if (fitting < 0) return;
      this.active = fitting;
      const { up } = this.hold;
      this.sideIsKnown = turn.face !== up && turn.face !== OPPOSITE[up];
    }
  }

  get current(): ScrambleTracker {
    return this.trackers[this.active];
  }

  get hold(): Hold {
    return this.plans[this.active].hold;
  }

  get complete(): boolean {
    return this.current.complete;
  }

  private isOnTrack(index: number): boolean {
    return this.trackers[index].fix.length === 0;
  }
}

/** A turn as somebody holding the cube would call it. */
export function asSeenBy(hold: Hold, { face, amount }: Turn): Turn {
  return { face: holdMap(hold).toHolder[face], amount };
}

/** What people call the faces of a cube in their hands. */
export const FACE_NAMES: Record<Face, string> = {
  U: 'top',
  R: 'right side',
  F: 'front',
  D: 'bottom',
  L: 'left side',
  B: 'back',
};
