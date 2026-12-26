import { levelOf, type Hop, type Leg } from '../game/hop';

/** The parts of a song. Each part of a solve has its own. */
export type Section = 'intro' | 'groove' | 'drop' | 'quiet' | 'last' | 'home';

/** A stretch of the way in which the song stays the same. */
export interface Passage {
  /** Beats of the game. */
  from: number;
  /** Infinity as long as nobody knows. */
  to: number;
  section: Section;
  /** Every solve has another song. */
  round: number;
  /** From 0 to 1 over a solve: the song opens up. */
  part: number;
  /** Bars of the song that came before, so that not every passage begins with the same notes. */
  bars: number;
  /** The first turn after it. The three beats before are counted down. */
  leg: Leg | null;
}

/** Beats of the game before a solve in which the new song is there already. */
const LEAD_IN = 4;

function sectionOf(leg: Leg, legs: Leg[]): Section {
  if (leg.kind === 'oll') return 'quiet';
  if (leg.kind === 'pll') return 'last';
  if (leg.kind === 'mix' || leg.kind === 'cross') return 'groove';
  const pairs = legs.filter(({ kind, round }) => kind === 'pair' && round === leg.round);
  return pairs.indexOf(leg) < pairs.length - 2 ? 'groove' : 'drop';
}

/** How the song has to go for the way that lies ahead. It changes whenever the way does. */
export function passagesOf({ legs }: Pick<Hop, 'legs'>): Passage[] {
  const passages: Passage[] = [];
  const [first] = legs;
  if (!first) return [];
  passages.push({ from: 0, to: first.start, section: 'intro', round: first.round, part: 0, bars: 0, leg: first });
  legs.forEach((leg, i) => {
    const next = legs[i + 1] as Leg | undefined;
    const own = legs.filter(({ round }) => round === leg.round);
    const at = own.indexOf(leg);
    const isHome = !!next && next.round !== leg.round;
    const from = passages.at(-1)?.to ?? 0;
    const end = leg.tiles.at(-1)?.beat ?? leg.start;
    const passage = { round: leg.round, part: at / Math.max(1, own.length - 1), bars: (at % 2) * 4 };
    // The last turn may still ring, then the solve gets its final chord.
    passages.push({ ...passage, from, to: isHome ? Math.floor(end) + 1 : (next?.start ?? Infinity), section: sectionOf(leg, legs), leg: next ?? null });
    if (!isHome) return;
    passages.push({ ...passage, from: Math.floor(end) + 1, to: next.start - LEAD_IN, section: 'home', leg: null });
    passages.push({ from: next.start - LEAD_IN, to: next.start, section: 'intro', round: next.round, part: 0, bars: 0, leg: next });
  });
  return passages;
}

/** How far a tempo is from one at which a song sounds right, and 0 if it is one. */
const farFrom = ([least, most]: [number, number], bpm: number) => Math.max(0, Math.log(least / bpm), Math.log(bpm / most));

/**
 * How well a song fits to a solve, and how many beats of the game one beat of it lasts: 2 if it would be far too fast
 * otherwise. The middle of a solve decides, so that the song doesn't change on the way.
 */
export function fitOf(range: [number, number], index: number): { far: number; stretch: 1 | 2 } {
  const { bpm } = levelOf(index + 4);
  const [full, half] = [farFrom(range, bpm), farFrom(range, bpm / 2)];
  return half < full ? { far: half, stretch: 2 } : { far: full, stretch: 1 };
}
