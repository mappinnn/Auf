import { setById, topTurnsBefore, type AlgCase } from '../algs/library';
import { bestCross, crossLength, easiest } from '../cross/table';
import { OPPOSITE, type Face } from '../cube/geometry';
import { applyTurn, applyTurns, simplify, SOLVED, type Facelets, type Turn } from '../cube/model';
import { parseAlg, resolve } from '../cube/notation';
import { CROSS_VIEWS, isCornerSolved, isPieceHome, isSlotSolved } from '../cube/pieces';
import { holdsWithTop, isReached, type Stage } from '../cube/stages';
import { homeWays } from '../tactics/search';
import { turnTopFirst } from '../train/guide';
import { trainingHold } from '../train/hold';
import { asSeenBy } from '../train/setup';
import { isAlgOf, STEP_NAMES, type Breakdown, type Part, type Step, type StepId } from './breakdown';
import { noticeable, stillIn, type Pause } from './pauses';
import { readRecording, type RecordedTurn, type Recording } from './recording';

/**
 * Goes through a solve turn by turn and finds what was longer than it had to be. For the cross and the first two layers,
 * the computer knows the shortest way. For the last layer, the algorithm of the case is the measure.
 */

/** Whether a turn left fewer, as many or more turns to the cross than there were before it. */
export type Mark = 'closer' | 'idle' | 'away';

/** A turn as people write it down. A half turn counts once. */
export interface Played {
  /** Null if a side was turned there and back, or all the way round. */
  turn: Turn | null;
  face: Face;
  /** Which quarter turns of the recording belong to it. */
  from: number;
  to: number;
  /** Milliseconds for which the hands stood still before it, or zero if it wasn't worth a word. */
  stop: number;
  /** Only in the cross, where every turn can be judged. */
  mark: Mark | null;
}

/** A piece of the solve that was one thing to do: the cross, a pair, a corner, an algorithm. */
export interface Line {
  step: StepId;
  /** The part of the step, if it has some. */
  part: string | null;
  algCase: AlgCase | null;
  from: number;
  to: number;
  /** Number of turns; a half turn counts once. */
  turns: number;
  played: Played[];
  /** A way from the same position that is a good deal shorter, or null. */
  better: Turn[] | null;
  /** Not much longer than it had to be, and without a stop on the way. */
  isClean: boolean;
}

/** Something that was solved already when its turn came. */
export interface Luck {
  what: string;
  /** It happens in one of so many solves. */
  odds: number;
}

/** Somewhere the solve went the wrong way. */
export interface Detour {
  /** Quarter turns before it, to look at the position in which there was a better way. */
  index: number;
  /** Milliseconds since the first turn. */
  start: number;
  /** Milliseconds that it cost. */
  time: number;
  line: Line;
  /** Only in the cross: the turn that led away. */
  wrong: { turn: Turn; /** Edges of the cross that were in before it, and not any more. */ lost: number } | null;
  /** How many turns it took from there. A turn that was taken back at once doesn't count. */
  turns: number;
  better: Turn[];
}

export interface Analysis {
  lines: Line[];
  luck: Luck[];
  /** The most expensive first. */
  detours: Detour[];
}

/** Fewer turns than this don't make a better way. Hardly anybody finds the very shortest one. */
const WORTH = 3;
/** Pairs, corners and edges that need more turns than this are rare, and finding out would take too long. */
const DEEPEST = 8;

/** @param algsOf all algorithms the user may turn for a case */
export function analyse(recording: Recording, breakdown: Breakdown, pauses: Pause[], algsOf: (item: AlgCase) => string[]): Analysis {
  const { cross, steps } = breakdown;
  const turns = readRecording(recording);
  const states: Facelets[] = [recording.start];
  for (const { turn } of turns) states.push(applyTurn(states.at(-1)!, turn));

  const turnsIn = (from: number, to: number) => turns.slice(from, to).map(({ turn }) => turn);

  const hold = trainingHold(cross);
  const seen = (turn: Turn) => asSeenBy(hold, turn);
  const lineOf = (step: Step, part: Part | null, shortest: Turn[] | null, isRight = shortest !== null): Line => {
    const { from, to, turns: length } = part ?? step;
    const played = playedIn(turns, pauses, from, to);
    const isShorter = shortest !== null && length >= shortest.length + (step.id === 'cross' ? 1 : WORTH);
    // Before its first turn, somebody looks for what to do. The top is often turned meanwhile.
    const begun = played.findIndex(({ face }) => face !== OPPOSITE[cross]);
    return {
      step: step.id,
      part: part?.label ?? null,
      algCase: breakdown.cases.find((look) => look.from === from && look.to === to)?.algCase ?? null,
      from,
      to,
      turns: length,
      played,
      better: isShorter ? shortest : null,
      isClean: isRight && !isShorter && played.slice(step.id === 'cross' ? 1 : begun + 1).every(({ stop }) => stop === 0),
    };
  };

  const lines = steps.flatMap((step): Line[] => {
    const parts = step.parts.length ? step.parts : [null];
    return parts.flatMap((part): Line[] => {
      const { from, to } = part ?? step;
      // It came along with the one before.
      if (from === to) return [];
      if (step.id === 'cross') {
        const line = lineOf(step, null, bestCross(recording.start, cross, seen));
        for (const played of line.played) played.mark = markOf(states, played, cross);
        // Also a short cross isn't clean with a wrong turn in it.
        return [{ ...line, isClean: line.isClean && line.played.every(({ mark }) => mark !== 'away') }];
      }
      if (step.id === 'f2l' || step.id === 'corners' || step.id === 'middle') {
        return [lineOf(step, part, shortestTo(states[from], states[to], step.id, cross))];
      }
      const line = lineOf(step, part, null);
      if (!line.algCase) return [line];
      const algs = algsOf(line.algCase);
      const isAlg = isAlgOf(algs, turnsIn(from, to), cross);
      const way = isAlg ? null : algWay(states[from], line.algCase, algs, cross);
      return [lineOf(step, part, way && getsAsFar(applyTurns(states[from], way), states[to], cross) ? way : null, isAlg)];
    });
  });

  // Whoever turns what the app shows for a pair lost no time, even if there is a shorter way. One turn more may line up
  // the top, but turns that were taken back don't belong to it.
  const isAsShown = ({ step, better, from, to, turns: made }: Line): boolean => {
    if (step !== 'f2l' || !better) return false;
    const own = turnsIn(from, to);
    return made <= simplify(own).length + 1 && isAlgOf(setById('f2l').cases.flatMap(algsOf), own, cross);
  };
  const longer = lines.filter((line) => !isAsShown(line)).flatMap((line) => detourOf(line, turns, pauses) ?? []);
  const detours = [...detoursInCross(states, turns, lines[0], cross), ...longer];
  return {
    lines,
    luck: luckIn(breakdown),
    detours: detours.filter(({ time }) => time >= noticeable(turns.at(-1)!.time)).sort((a, b) => b.time - a.time),
  };
}

/** Puts quarter turns of the same side together, unless the hands stood still between them. */
function playedIn(turns: RecordedTurn[], pauses: Pause[], from: number, to: number): Played[] {
  const list: Played[] = [];
  const amounts: number[] = [];
  for (let i = from; i < to; i++) {
    const { face, amount } = turns[i].turn;
    const stop = pauses.find(({ index }) => index === i)?.time ?? 0;
    const last = list.at(-1);
    if (last?.face === face && !stop) {
      last.to = i + 1;
      amounts[amounts.length - 1] += amount;
    } else {
      list.push({ turn: null, face, from: i, to: i + 1, stop, mark: null });
      amounts.push(amount);
    }
  }
  list.forEach((played, i) => {
    const amount = amounts[i] % 4;
    if (amount) played.turn = { face: played.face, amount: amount as Turn['amount'] };
  });
  return list;
}

function markOf(states: Facelets[], { from, to }: Played, cross: Face): Mark {
  const change = crossLength(states[to], cross) - crossLength(states[from], cross);
  return change < 0 ? 'closer' : change > 0 ? 'away' : 'idle';
}

/** The shortest way to the same pieces of the first two layers. Null if there is none that is short enough to be found. */
function shortestTo(start: Facelets, end: Facelets, step: 'f2l' | 'corners' | 'middle', cross: Face): Turn[] | null {
  const { slots } = CROSS_VIEWS[cross];
  const wanted = slots.flatMap((slot) => {
    const { corner, edge } = slot;
    // Before the middle layer, an edge gets in by luck only.
    if (isSlotSolved(end, slot) && (step !== 'corners' || isSlotSolved(start, slot))) return [corner, edge];
    return step !== 'f2l' && isCornerSolved(end, slot) ? [corner] : [];
  });
  const slot = slots.find(({ corner, edge }) => [corner, edge].some((piece) => wanted.includes(piece) && !isPieceHome(start, piece)));
  if (!slot) return null;
  const ways = homeWays(start, cross, wanted, DEEPEST);
  if (ways.length === 0) return null;
  // Whoever turns it has the slot in front of them, on the right.
  const hold = holdsWithTop(OPPOSITE[cross]).find((other) => slot.faces.every((face) => ['F', 'R'].includes(asSeenBy(other, { face, amount: 1 }).face)))!;
  return easiest(ways, (turn) => asSeenBy(hold, turn));
}

/** One algorithm may do what others need two for. A way that stops halfway isn't a shorter one. */
const getsAsFar = (end: Facelets, reached: Facelets, cross: Face): boolean =>
  LAST_STAGES.every((stage) => !isReached(reached, stage, cross) || isReached(end, stage, cross));
const LAST_STAGES = ['oll-edges', 'oll', 'pll-corners', 'pll'] as const;

/** The turns of the first algorithm that fits, with the top lined up before it, and after it if that solves the cube. */
function algWay(start: Facelets, { stage }: AlgCase, algs: string[], cross: Face): Turn[] | null {
  const hold = trainingHold(cross);
  const sides = [hold, ...holdsWithTop(hold.up).filter(({ front }) => front !== hold.front)];
  for (const alg of algs) {
    const moves = parseAlg(alg);
    for (const side of sides) {
      const amount = topTurnsBefore(start, moves, side, stage);
      if (amount === null) continue;
      const turns = simplify(resolve(turnTopFirst(moves, amount), side).turns);
      const end = applyTurns(start, turns);
      const last = ([1, 2, 3] as const).find((quarters) => applyTurn(end, { face: hold.up, amount: quarters }) === SOLVED);
      return last ? simplify([...turns, { face: hold.up, amount: last }]) : turns;
    }
  }
  return null;
}

/** From a turn that led away from the cross until it was as close again as before. */
function detoursInCross(states: Facelets[], turns: RecordedTurn[], line: Line, cross: Face): Detour[] {
  if (line.step !== 'cross') return [];
  const { crossEdges } = CROSS_VIEWS[cross];
  const hold = trainingHold(cross);
  const edgesIn = (index: number) => crossEdges.filter((edge) => isPieceHome(states[index], edge));
  const list: Detour[] = [];
  for (let i = 0; i < line.played.length; i++) {
    const { from, to, turn, mark } = line.played[i];
    if (mark !== 'away' || !turn) continue;
    const left = crossLength(states[from], cross);
    const back = line.played.findIndex((later, j) => j > i && crossLength(states[later.to], cross) <= left);
    const after = edgesIn(to);
    const start = turns[from].time;
    list.push({
      index: from,
      start,
      time: turns[line.played[back].to - 1].time - start,
      line,
      wrong: { turn, lost: edgesIn(from).filter((edge) => !after.includes(edge)).length },
      turns: simplify(turns.slice(from, line.to).map((played) => played.turn)).length,
      better: bestCross(states[from], cross, (other) => asSeenBy(hold, other)),
    });
    // What went wrong on the way back belongs to it.
    i = back;
  }
  return list;
}

/** What the turns cost that a better way does without, at the speed of the others. */
function detourOf(line: Line, turns: RecordedTurn[], pauses: Pause[]): Detour | null {
  const { better, from, to, step } = line;
  if (!better || step === 'cross') return null;
  const start = from ? turns[from - 1].time : 0;
  const turning = turns[to - 1].time - start - stillIn(pauses, line);
  return { index: from, start, time: Math.round(turning * (1 - better.length / line.turns)), line, wrong: null, turns: line.turns, better };
}

/** One in so many solves has the whole step done already, if the cube was scrambled at random. */
const SKIPS: Partial<Record<StepId, Luck>> = { oll: { what: 'OLL', odds: 216 }, pll: { what: 'PLL', odds: 72 } };
/** With 2-look, half of a step may be done already. This is the other half, by what the only algorithm was for. */
const HALF_SKIPS: Partial<Record<Stage, Luck>> = {
  'oll-edges': { what: 'OLL corners', odds: 27 },
  oll: { what: 'OLL edges', odds: 8 },
  'pll-corners': { what: 'PLL edges', odds: 12 },
  pll: { what: 'PLL corners', odds: 6 },
};

function luckIn({ steps, cases, hasLooks }: Breakdown): Luck[] {
  if (!hasLooks) return [];
  return steps.flatMap(({ id, from, to, skipped, parts }): Luck[] => {
    const whole = SKIPS[id];
    if (!whole || parts.length) return [];
    if (skipped) return [whole];
    const algCase = cases.find((look) => look.from === from && look.to === to)?.algCase;
    // An algorithm of the full set is meant to do both halves.
    const half = algCase && ['oll2', 'pll2'].includes(algCase.set) && HALF_SKIPS[algCase.stage];
    return half ? [half] : [];
  });
}

/** "Cross", "Corner 2", "OLL U". */
export const nameOf = ({ step, part, algCase }: Pick<Line, 'step' | 'part' | 'algCase'>): string =>
  algCase && step !== 'last' ? algCase.label : part && (step === 'oll' || step === 'pll') ? `${STEP_NAMES[step]} ${part.toLowerCase()}` : (part ?? STEP_NAMES[step]);
