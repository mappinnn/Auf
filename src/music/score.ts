import { BAR, type Hop, type Leg } from '../game/hop';
import type { TideSong } from './song';

export type Part = keyof TideSong['parts'];

/** A stretch of the way in which the song stays in one of its parts. */
export interface Passage {
  /** Beats of the game. */
  from: number;
  /** Infinity as long as nobody knows. */
  to: number;
  part: Part;
  /** Every solve has another song. */
  round: number;
}

/** Beats of the game before a solve in which the new song is there already. */
const LEAD_IN = 4;

/** The tune and the second theme take turns until the last layer. It begins quietly and ends with everything. */
function partOf(leg: Leg, legs: Leg[]): Part {
  const own = legs.filter(({ round }) => round === leg.round);
  if (leg.kind === 'oll') return 'quiet';
  if (leg.kind === 'pll') return 'last';
  if (leg.kind === 'mix') return 'groove';
  if (leg.kind === 'cross') return own[0].kind === 'mix' ? 'drop' : 'groove';
  const pairs = own.filter(({ kind }) => kind === 'pair');
  return pairs.indexOf(leg) < pairs.length - 2 ? 'groove' : 'drop';
}

/** How the song has to go for the way that lies ahead. It changes whenever the way does. */
export function passagesOf({ legs }: Pick<Hop, 'legs'>): Passage[] {
  const passages: Passage[] = [];
  const add = (passage: Passage) => {
    const last = passages.at(-1);
    if (last?.part === passage.part && last.round === passage.round) last.to = passage.to;
    else passages.push(passage);
  };
  const [first] = legs;
  if (!first) return [];
  add({ from: 0, to: first.start, part: 'intro', round: first.round });
  legs.forEach((leg, i) => {
    const next = legs[i + 1] as Leg | undefined;
    const isHome = !!next && next.round !== leg.round;
    // The last turn may still ring, then the solve gets its end.
    const end = Math.floor(leg.tiles.at(-1)?.beat ?? leg.start) + 1;
    add({ from: passages.at(-1)!.to, to: isHome ? end : (next?.start ?? Infinity), part: partOf(leg, legs), round: leg.round });
    if (!isHome) return;
    add({ from: end, to: next.start - LEAD_IN, part: 'end', round: leg.round });
    add({ from: next.start - LEAD_IN, to: next.start, part: 'intro', round: next.round });
  });
  return passages;
}

/** A song for a solve. */
export interface Choice {
  song: TideSong;
  /** So many beats of the game last as long as a bar. In a very fast song, a beat of the game takes two of its own. */
  beats: 2 | 4;
}

/** Where a song is. */
export interface Place extends Choice {
  /** The beat of the game on which the bar begins. */
  beat: number;
  round: number;
  part: Part;
  /** The bar of the song. */
  bar: number;
}

/**
 * The bar that belongs to a beat of the game. Nothing sounds on it if the way isn't known yet, or if a solve is over.
 *
 * @param before the bar before it
 */
export function placeAt(beat: number, before: Place | null, passages: Passage[], { song, beats }: Choice): Place | null {
  const passage = passages.find(({ from, to }) => beat >= from - 0.01 && beat < to - 0.01);
  // If the way comes late, the song waits for its next bar. It would be off the beat for the whole solve otherwise.
  if (!passage || passage.part === 'end' || beat % beats) return null;
  const { part, round, to: end } = passage;
  const [from, to] = song.parts[part];
  const left = Math.ceil((end - beat) / beats - 0.01);
  const isNew = before?.song !== song || before.part !== part || before.round !== round;
  let bar: number;
  // These two lead somewhere, so their last bar has to come right before it.
  if ((part === 'intro' || part === 'quiet') && left < Infinity) bar = to - 1 - ((left - 1) % (to - from));
  else if (isNew) bar = from;
  // The last bar of every part leads over to the next one.
  else if (left === 1) bar = to - 1;
  else bar = before.bar + 1 < to ? before.bar + 1 : from;
  return { beat, beats, round, song, part, bar };
}

/** A hop of the cube takes two beats of the song, so it needs its drums at half time. */
export const isHalf = ({ beats }: Choice): boolean => beats < BAR;

/** How much faster than written a bar has to be. */
export const paceOf = ({ song, beats }: Choice, bpm: number): number => (bpm * BAR) / beats / song.bpm;
