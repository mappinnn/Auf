import { BAR, leastTempo, tempoAt, type TempoOf } from '../game/hop';
import type { Choice } from './score';
import type { TideSong } from './song';
import { TIDE_SONGS } from './songs';

/** The middle of a solve decides about its song, and its last part has to be fast enough for all turns. */
const MIDDLE = 4;
const LAST = 8;
/** How much slower and faster than written a song should be there. */
const SLOWEST = 0.9;
const FASTEST = 1.08;
/** After many solves, the turns come so fast that a song has to go even further. */
const TOO_FAST = [1.2, 1.3];
/** Every part of a solve is this much faster than the one before it. */
const GROWTH = 0.015;
/** The game would like its own tempo. A song that is too far away from it makes the way too crowded, or too empty. */
const TOO_FAR = 1.5;
/** So many of the latest songs don't come again. */
const MEMORY = 3;
/** The songs in the order in which they were played last, also in the runs before. */
const played: TideSong[] = [];
function remember(song: TideSong): void {
  if (played.includes(song)) played.splice(played.indexOf(song), 1);
  played.push(song);
}

export interface Pick extends Choice {
  /** Its pace in the middle of the solve. */
  middle: number;
  /** How far its tempo is from what the game would like, as a factor of at least 1. */
  far: number;
}

/** How well a song fits to a solve that begins with a certain leg. */
export function fitOf(song: TideSong, first: number): Pick {
  const wish = tempoAt(first + MIDDLE);
  const least = Math.max(leastTempo(first + MIDDLE), leastTempo(first + LAST) / (1 + GROWTH * (LAST - MIDDLE)));
  const fits = ([4, 2] as const).map((beats) => {
    const own = (song.bpm * beats) / BAR;
    const middle = Math.min(Math.max(FASTEST, least / own), Math.max(SLOWEST, wish / own));
    return { song, beats, middle, far: Math.max((own * middle) / wish, wish / (own * middle)) };
  });
  return fits[0].far <= fits[1].far ? fits[0] : fits[1];
}

/** How much faster than written a song is, by the parts of the solve that are done. */
export const paceIn = ({ middle }: Pick, done: number): number => middle * (1 + GROWTH * (done - MIDDLE));

/** Which song comes with which solve, and how fast it is. */
export class Setlist {
  private readonly picks = new Map<number, Pick>();

  constructor(private readonly random: () => number = Math.random) {}

  /** @param first the index of the first leg of the solve */
  of(round: number, first = 0): Pick {
    const known = this.picks.get(round);
    if (known) return known;
    const pick = this.choose(round, first);
    this.picks.set(round, pick);
    return pick;
  }

  /** Another song that would fit. It only plays after `set`. */
  other(round: number, first: number): Pick {
    const now = this.of(round, first).song;
    return this.choose(round, first, now);
  }

  set(round: number, pick: Pick): void {
    // The next solve may have this one already. It looks for another one then.
    if (this.picks.get(round + 1)?.song === pick.song) this.picks.delete(round + 1);
    this.picks.set(round, pick);
  }

  /** Solves between this one and the closest one with a song, if that is close. The next solve may have its song already. */
  private apart(song: TideSong, round: number): number {
    const others = [...this.picks].filter(([other, pick]) => other !== round && pick.song === song);
    return Math.min(MEMORY + 1, ...others.map(([other]) => Math.abs(other - round)));
  }

  private choose(round: number, first: number, not?: TideSong): Pick {
    const fits = TIDE_SONGS.filter((song) => song !== not).map((song) => fitOf(song, first));
    const [good, right] = TOO_FAST.map((most) => fits.filter(({ far, middle }) => far <= TOO_FAR && middle <= most));
    const options = good.length > MEMORY ? good : right.length ? right : [fits.reduce((best, one) => (one.far < best.far ? one : best))];
    // Whoever asks for another song goes through all of them, one after the other. The one that plays now was chosen a while ago.
    if (not) remember(not);
    const recent = not ? played : played.slice(-MEMORY);
    const apart = options.map(({ song }) => (not ? 0 : this.apart(song, round)));
    const free = options.filter((_, i) => apart[i] === Math.max(...apart));
    // With only a few songs left, the one that was played the longest time ago comes again.
    const fresh = free.filter(({ song }) => !recent.includes(song));
    const pick = fresh[Math.floor(this.random() * fresh.length)] ?? free.reduce((best, one) => (played.indexOf(one.song) < played.indexOf(best.song) ? one : best));
    remember(pick.song);
    return pick;
  }

  /** The game asks for the tempo of every leg. */
  readonly tempoOf: TempoOf = ({ round, index, first }) => {
    const pick = this.of(round, first);
    return (pick.song.bpm * pick.beats * paceIn(pick, index - first)) / BAR;
  };
}
