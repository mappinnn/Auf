import { identify, type AlgCase, type SetId } from '../algs/library';
import { FACES, OPPOSITE, type Face } from '../cube/geometry';
import { applyTurn, asMade, formatTurns, isOpposite, simplify, SOLVED, type Facelets, type Turn } from '../cube/model';
import { areTopCornersPlaced, areTopEdgesPlaced, CROSS_VIEWS, isCornerSolved, isCrossSolved, isSlotSolved } from '../cube/pieces';
import { parseAlg, resolve } from '../cube/notation';
import { holdsWithTop, isReached } from '../cube/stages';
import { readRecording, type RecordedTurn, type Recording } from './recording';

/**
 * The steps of a solve. Every solve starts with the cross. After it come either F2L pairs or first the corners and
 * then the edges of the middle layer, and then either OLL and PLL or a last layer in small steps.
 */
export type StepId = 'cross' | 'f2l' | 'corners' | 'middle' | 'oll' | 'pll' | 'last';

/** What all methods have in common, to compare solves with each other. */
export type StageId = 'cross' | 'layers' | 'last';
export const STAGES: StageId[] = ['cross', 'layers', 'last'];
export const STAGE_OF: Record<StepId, StageId> = {
  cross: 'cross',
  f2l: 'layers',
  corners: 'layers',
  middle: 'layers',
  oll: 'last',
  pll: 'last',
  last: 'last',
};
export const STAGE_NAMES: Record<StageId, string> = { cross: 'Cross', layers: 'First two layers', last: 'Last layer' };

export interface Span {
  /** Milliseconds since the first turn. */
  start: number;
  end: number;
  /** Pause before the first turn, when you look for what to do. */
  recognition: number;
  /** Number of turns; a half turn counts once. */
  turns: number;
  /** Which quarter turns of the recording belong to it. */
  from: number;
  to: number;
}

export interface Part extends Span {
  label: string;
}

export interface Step extends Span {
  id: StepId;
  /** Single pairs, corners or edges, the two halves of a 2-look OLL or PLL, or the small steps of a last layer. */
  parts: Part[];
  /** The case of the last layer at the start of the step. */
  algCase?: AlgCase;
  /** It was already done when the step before it ended. */
  skipped: boolean;
}

export interface Breakdown {
  /** Colour of the cross. */
  cross: Face;
  /** Pairs, or corners and edges one after the other. */
  hasPairs: boolean;
  /** OLL and PLL, or small steps. */
  hasLooks: boolean;
  steps: Step[];
  /** The cases of the last layer, one look at a time, as the trainer names them. */
  cases: (Span & { algCase: AlgCase })[];
}

export const STEP_NAMES: Record<StepId, string> = {
  cross: 'Cross',
  f2l: 'F2L',
  corners: 'Corners',
  middle: 'Middle layer',
  oll: 'OLL',
  pll: 'PLL',
  last: 'Last layer',
};

export type Way = Pick<Breakdown, 'hasPairs' | 'hasLooks'>;

/** What people call this way to solve a cube. */
export function methodName({ hasPairs, hasLooks }: Way): string {
  if (hasPairs) return hasLooks ? 'CFOP' : 'F2L pairs, then a last layer in small steps';
  return hasLooks ? 'Layer by layer, with OLL and PLL' : 'Layer by layer';
}

/** The same for all solves with the same steps. */
export const wayOf = ({ hasPairs, hasLooks }: Way): string => (hasPairs ? 'pairs' : 'layers') + (hasLooks ? '+looks' : '+steps');

export const stepsOf = ({ hasPairs, hasLooks }: Way): StepId[] => [
  'cross',
  ...(hasPairs ? (['f2l'] as const) : (['corners', 'middle'] as const)),
  ...(hasLooks ? (['oll', 'pll'] as const) : (['last'] as const)),
];

/** Milliseconds for cross, first two layers and last layer, whatever the method. */
export function stageTimes({ steps }: Pick<Breakdown, 'steps'>): Record<StageId, number> {
  const times = { cross: 0, layers: 0, last: 0 };
  for (const { id, start, end } of steps) times[STAGE_OF[id]] += end - start;
  return times;
}

/** Somebody who has at most so many edges of the middle layer when all corners are in didn't solve pairs. */
const EDGES_BY_LUCK = 2;

/** What the names of the cases depend on. */
export interface Learned {
  /** All algorithms the user may turn for a case. */
  algsOf(item: AlgCase): string[];
  /** The user has trained this case of the full set. */
  hasTrained(item: AlgCase): boolean;
}
const NOTHING_LEARNED: Learned = { algsOf: ({ algs }) => algs, hasTrained: () => false };

/** Splits a solve into its steps, whatever colour the cross has and whether it was solved with CFOP or layer by layer. */
export function breakDown(recording: Recording, learned = NOTHING_LEARNED): Breakdown | null {
  const turns = readRecording(recording);
  if (turns.length === 0) return null;
  const states: Facelets[] = [recording.start];
  for (const { turn } of turns) states.push(applyTurn(states.at(-1)!, turn));
  // A turn got lost, so the recording doesn't tell what really happened.
  if (states.at(-1) !== SOLVED) return null;

  const found = FACES.map((cross) => milestones(states, cross)).filter((m) => m !== null);
  if (found.length === 0) return null;
  // The colour that was solved on purpose has its cross and its first two layers early. The first two layers alone
  // don't tell, because now and then those of another colour are done for a moment by luck.
  const best = found.reduce((a, b) => (b.start + b.pairs[3] < a.start + a.pairs[3] ? b : a));
  const { cross, start, corners, edgesByThen, pairs } = best;

  const span = (from: number, to: number) => measure(turns, from, to);
  const parts = (from: number, list: [label: string, to: number][]): Part[] =>
    list.map(([label, to], i) => ({ label, ...span(i ? list[i - 1][1] : from, to) }));

  const f2lEnd = pairs[3];
  const hasPairs = edgesByThen > EDGES_BY_LUCK;
  const steps: Step[] = [{ id: 'cross', ...span(0, start), parts: [], skipped: start === 0 }];
  if (hasPairs) {
    steps.push({
      id: 'f2l',
      ...span(start, f2lEnd),
      skipped: f2lEnd === start,
      parts: parts(start, pairs.map((end, i) => [`Pair ${i + 1}`, end])),
    });
  } else {
    const cornersEnd = corners[3];
    steps.push(
      {
        id: 'corners',
        ...span(start, cornersEnd),
        skipped: cornersEnd === start,
        parts: parts(start, corners.map((end, i) => [`Corner ${i + 1}`, end])),
      },
      {
        id: 'middle',
        ...span(cornersEnd, f2lEnd),
        skipped: false,
        // An edge that got into its place together with a corner took no time of its own.
        parts: parts(cornersEnd, pairs.map((end, i) => [`Edge ${i + 1}`, Math.max(end, cornersEnd)])),
      },
    );
  }

  const small = smallSteps(states, f2lEnd, cross);
  const wholeLook: NameOf = (from, to, half, full) => {
    if (learned.hasTrained(full)) return full;
    const own = turns.slice(from, to).map(({ turn }) => turn);
    const isOneOf = (item: AlgCase) => isAlgOf(learned.algsOf(item), own, cross);
    return isOneOf(full) && !isOneOf(half) ? full : half;
  };
  const last = small ? inSmallSteps(states, best, small, span, parts) : inLooks(states, best, span, parts, wholeLook);
  steps.push(...last.steps);

  // Somebody looks before every pair and before both looks of the last layer, not just at the start of a step.
  for (const step of steps) {
    if (step.parts.length) step.recognition = step.parts.reduce((sum, part) => sum + part.recognition, 0);
  }
  return { cross, hasPairs, hasLooks: !small, steps, cases: last.cases };
}

type Milestones = NonNullable<ReturnType<typeof milestones>>;
type SpanOf = (from: number, to: number) => Span;
type PartsOf = (from: number, list: [label: string, to: number][]) => Part[];
type LastLayer = Pick<Breakdown, 'steps' | 'cases'>;
/** The name for one algorithm that did both halves: that of the first half, or that of the full set. */
type NameOf = (from: number, to: number, half: AlgCase, full: AlgCase) => AlgCase;

/** Whether the turns are one of the algorithms, from any side. The top may be lined up before and after it. */
export function isAlgOf(algs: string[], turns: Turn[], cross: Face): boolean {
  const top = OPPOSITE[cross];
  const read = (list: Turn[]) => {
    const all = [...simplify(list)];
    // Opposite layers can be turned in any order. So next to a turn of the bottom, that of the top may come second.
    if (all[0]?.face === top) all.shift();
    else if (all[0]?.face === cross && all[1]?.face === top) all.splice(1, 1);
    if (all.at(-1)?.face === top) all.pop();
    else if (all.at(-1)?.face === cross && all.at(-2)?.face === top) all.splice(-2, 1);
    for (let i = 1; i < all.length; i++) {
      if (isOpposite(all[i - 1].face, all[i].face) && all[i - 1].face > all[i].face) [all[i - 1], all[i]] = [all[i], all[i - 1]];
    }
    return formatTurns(all);
  };
  const own = read(turns);
  return algs.some((alg) => holdsWithTop(top).some((hold) => read(resolve(parseAlg(alg), hold).turns) === own));
}

function inLooks(states: Facelets[], { cross, pairs, ollEdges, oll, pllCorners, pll }: Milestones, span: SpanOf, parts: PartsOf, nameOf: NameOf): LastLayer {
  const f2lEnd = pairs[3];
  // A last turn of the top layer doesn't make a second look.
  const pllReached = pllCorners + states.slice(pllCorners).findIndex((facelets) => isReached(facelets, 'pll', cross));
  const twoLookOll = ollEdges > f2lEnd && ollEdges < oll;
  const twoLookPll = pllCorners > oll && pllCorners < pllReached;
  const steps: Step[] = [
    {
      id: 'oll',
      ...span(f2lEnd, oll),
      skipped: oll === f2lEnd,
      algCase: identify(states[f2lEnd], 'oll', cross) ?? undefined,
      parts: twoLookOll ? parts(f2lEnd, [['Edges', ollEdges], ['Corners', oll]]) : [],
    },
    {
      id: 'pll',
      ...span(oll, pll),
      // Only the top layer was left to turn.
      skipped: isReached(states[oll], 'pll', cross),
      algCase: identify(states[oll], 'pll', cross) ?? undefined,
      parts: twoLookPll ? parts(oll, [['Corners', pllCorners], ['Edges', pll]]) : [],
    },
  ];

  const look = (from: number, to: number, set: SetId) => caseAt(states, from, to, set, cross, span);
  // Some algorithms do both halves when the second one happens to fit. Whoever learns the halves knows them by that name.
  const whole = (from: number, to: number, half: SetId, set: SetId) => {
    const [first, full] = [look(from, to, half)[0], look(from, to, set)[0]];
    return first && full ? [{ ...full, algCase: nameOf(from, to, first.algCase, full.algCase) }] : [];
  };
  return {
    steps,
    cases: [
      ...(ollEdges > f2lEnd && !twoLookOll ? whole(f2lEnd, oll, 'oll2', 'oll') : [...look(f2lEnd, ollEdges, 'oll2'), ...look(ollEdges, oll, 'oll2')]),
      ...(pllCorners > oll && !twoLookPll ? whole(oll, pll, 'pll2', 'pll') : [...look(oll, pllCorners, 'pll2'), ...look(pllCorners, pll, 'pll2')]),
    ],
  };
}

function inSmallSteps(states: Facelets[], { cross, pairs, pll }: Milestones, { edges, placed, corners }: SmallSteps, span: SpanOf, parts: PartsOf): LastLayer {
  const f2lEnd = pairs[3];
  return {
    steps: [
      {
        id: 'last',
        ...span(f2lEnd, pll),
        skipped: false,
        parts: parts(f2lEnd, [['Top cross', edges], ['Place edges', placed], ['Place corners', corners], ['Turn corners', pll]]),
      },
    ],
    // The cross on top is the same step as in OLL. The others have no name there.
    cases: caseAt(states, f2lEnd, edges, 'oll2', cross, span),
  };
}

function caseAt(states: Facelets[], from: number, to: number, set: SetId, cross: Face, span: SpanOf) {
  const algCase = to > from ? identify(states[from], set, cross) : null;
  return algCase ? [{ ...span(from, to), algCase }] : [];
}

/** Quarter turns that an algorithm for the corners of a 2-look OLL has at most. Turning them one by one takes more. */
const LONGEST_OLL = 16;
/** Quarter turns of an E permutation at most, with the top lined up before and after it. Small steps take 32 or more. */
const LONGEST_E = 24;

/** When the small steps of a last layer were done, as a number of quarter turns. */
interface SmallSteps {
  /** The cross on top. */
  edges: number;
  /** Its edges are in the right order. */
  placed: number;
  /** The corners are where they belong, though most of them twisted. */
  corners: number;
}

/**
 * Finds out whether the last layer was solved layer by layer: the cross on top, then edges and corners into their
 * places, and only at the end the corners the right way up. With OLL and PLL, the top has one colour long before
 * everything is in its place. Null if it was solved like that.
 */
function smallSteps(states: Facelets[], from: number, cross: Face): SmallSteps | null {
  const view = CROSS_VIEWS[cross];
  let [edges, placed, corners] = [-1, -1, -1];
  /** When the top had one colour for the last time before the end, or -1. */
  let oriented = -1;
  for (let i = from; i < states.length; i++) {
    if (!isReached(states[i], 'oll-edges', cross)) continue;
    if (edges < 0) edges = i;
    if (isReached(states[i], 'oll', cross)) {
      // The top has one colour. If something is still in the wrong place, the solve goes on with a PLL, unless it
      // breaks the top up again.
      if (!isReached(states[i], 'pll', cross)) {
        [placed, corners] = [-1, -1];
        oriented = i;
        continue;
      }
      // An E permutation breaks the top up for a moment while the edges stay in their places, but it is a PLL.
      if (oriented >= 0 && i - oriented <= LONGEST_E && identify(states[oriented], 'pll', cross)?.id === 'pll-e') return null;
      // Everything may be in its place by luck as soon as the cross on top is done. One algorithm is an OLL then.
      if (corners >= 0) return corners > edges || i - corners > LONGEST_OLL ? { edges, placed, corners } : null;
      // All corners were the right way up by luck as soon as they were in their places.
      return placed > edges && i > placed ? { edges, placed, corners: i } : null;
    }
    if (!areTopEdgesPlaced(states[i], view)) continue;
    if (placed < 0) placed = i;
    if (corners < 0 && areTopCornersPlaced(states[i], view)) corners = i;
  }
  return null;
}

/** When each step was done for the first time, as a number of quarter turns. Null if it never was. */
function milestones(states: Facelets[], cross: Face) {
  const view = CROSS_VIEWS[cross];
  let start = -1;
  const pairs: number[] = [];
  const corners: number[] = [];
  /** Edges of the middle layer that were in when the last corner was. */
  let edgesByThen = 0;
  let [ollEdges, oll, pllCorners] = [-1, -1, -1];

  states.forEach((facelets, i) => {
    if (!isCrossSolved(facelets, view)) return;
    if (start < 0) start = i;
    const solved = view.slots.filter((slot) => isSlotSolved(facelets, slot)).length;
    if (corners.length < 4) {
      const ready = view.slots.filter((slot) => isCornerSolved(facelets, slot)).length;
      while (corners.length < ready) corners.push(i);
      if (ready === 4) edgesByThen = solved;
    }
    while (pairs.length < solved) pairs.push(i);
    if (solved < 4) return;
    if (ollEdges < 0 && isReached(facelets, 'oll-edges', cross)) ollEdges = i;
    if (oll < 0 && isReached(facelets, 'oll', cross)) oll = i;
    if (pllCorners < 0 && isReached(facelets, 'pll-corners', cross)) pllCorners = i;
  });
  if (pllCorners < 0) return null;
  return { cross, start, corners, edgesByThen, pairs, ollEdges, oll, pllCorners, pll: states.length - 1 };
}

function measure(turns: RecordedTurn[], from: number, to: number): Span {
  const start = from === 0 ? 0 : turns[from - 1].time;
  const end = to === 0 ? 0 : turns[to - 1].time;
  return {
    start,
    end,
    recognition: to > from ? turns[from].time - start : 0,
    turns: countTurns(turns.slice(from, to).map(({ turn }) => turn)),
    from,
    to,
  };
}

/** A half turn counts once, and a turn that was taken back counts like any other. */
export const countTurns = (turns: Turn[]): number => asMade(turns).length;
