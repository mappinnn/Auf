import type { Band, Play } from './band';
import type { Sheet } from './sheet';
import type { RoomName } from './sounds/rooms';

/** One player of the band. */
export interface Channel {
  /** Decibels. */
  gain: number;
  /** From -1 for the left to 1 for the right speaker. */
  pan?: number;
  rooms?: Partial<Record<RoomName, number>>;
  echo?: { sixteenths: number; back: number; gain: number };
  /** Makes room for another channel whenever that one plays. */
  duck?: { under: string; depth: number; seconds: number };
  /** A filter that takes the bright tones away, by bars. It moves evenly in between. */
  cut?: [bar: number, frequency: number][];
  /** It plays the tune. In Turn Tide, that is what the player turns. */
  isTune?: boolean;
  /** Goes on when everything else stops for a moment. */
  isAbove?: boolean;
}

/** From one bar up to another one, which isn't a part of it any more. */
export type Stretch = [from: number, to: number];

interface Basics {
  id: string;
  name: string;
  seed: number;
  /** Decibels, so that all songs are equally loud. */
  gain: number;
  /** How hard the whole mix is pushed. Only the loud, electronic songs like that. */
  drive?: number;
  /** Seconds by which people play too early or too late. */
  loose?: number;
  channels: Record<string, Channel>;
  /** Tells every player what to do. */
  write(sheet: Sheet): void;
}

/** A song for Turn Tide. It follows the way of the player. */
export interface TideSong extends Basics {
  /** The tempo at which it was written. */
  bpm: number;
  parts: {
    intro: Stretch;
    /** The first pairs, */
    groove: Stretch;
    /** the last pairs, */
    drop: Stretch;
    /** the first look at the last layer, */
    quiet: Stretch;
    /** the last turns, */
    last: Stretch;
    /** and the cube is solved. */
    end: Stretch;
  };
  /** The tones of its scale, in semitones above a C. A trigger moves in it, by so many tones at once. */
  scale: number[];
  leap: number;
  /** How much louder the band gets where nobody turns for a while. Otherwise, the song would stop between two parts of a solve. */
  open: number;
  /** Tells the players what to do where somebody turns. Everybody plays the intro and the end as written. */
  arrange(band: Band): Play;
}

/** A song for a game against the clock. It gets faster until the time is up. */
export interface RaceSong extends Basics {
  /** The tempo by bars. It changes evenly from one to the next, or all at once. */
  course: { bars: [bar: number, bpm: number][]; isEven: boolean };
  /** Whoever wins more time hears these bars again. */
  loop: Stretch;
  /** The bar in which the time is up. The last sounds come after it. */
  end: number;
  /** Decibels by which it is quieter at the start. */
  growth?: number;
}

export type Song = TideSong | RaceSong;
export const isRace = (song: Song): song is RaceSong => 'course' in song;

/** Seconds of a race without any bonus. */
export const RACE = 60;

/** Something that happens to the whole band. */
export interface Trick {
  /** Silence, a tape that stops, or a machine that hangs. */
  kind: 'gone' | 'stop' | 'hang';
  bar: number;
  step: number;
  sixteenths: number;
  /** Sixteenths that are heard again and again while it hangs. */
  slice: number;
}
