import type { Face } from '../cube/geometry';
import { BAR, type Tile } from '../game/hop';
import { Desk } from './desk';
import { SIXTEENTHS } from './notation';
import type { Part, Place } from './score';
import { Sheet, type Hit } from './sheet';
import type { TideSong } from './song';
import { withSeed, type Sound, type Stereo } from './sounds/basics';

/** On the one, as the answer to it, or in between. */
export type Role = 'down' | 'back' | 'push';

/** A turn, as the band sees it. */
export interface Spot {
  /** Sixteenths since the beginning of the bar. */
  step: number;
  face: Face;
  /** Its place in a trigger, beginning with 0. Null for a turn of its own. */
  trigger: number | null;
  /** A trigger ends with it. */
  isLast: boolean;
  /** Nothing had to be turned for a moment before it. */
  isFirst: boolean;
  /** Sixteenths until the next turn, up to two bars. */
  free: number;
  role: Role;
  /** The tone that the tune has there. A trigger goes up and down in the scale of the song instead. */
  key: number;
}

/** A bar of a song, with the turns that fall into it. */
export interface Bar {
  bar: number;
  part: Part;
  /** Seconds. */
  sixteenth: number;
  /** Sixteenths of a hop of the cube. */
  hop: number;
  spots: Spot[];
}

/** What the players do while somebody turns. */
export interface Play {
  /** The band in the back. It goes on quietly and knows nothing of the turns. */
  back(bar: Bar): void;
  /** Everything that a turn causes. */
  turn(spot: Spot, bar: Bar): void;
}

interface Options {
  volume?: number;
  pan?: number;
  /** Seconds. */
  late?: number;
}

/** A hit that can be told apart from all others of a song. */
interface Named extends Hit {
  id: string;
}
/** A sound that a turn causes. */
export interface Strike {
  channel: string;
  /** Two sounds with the same one are the same. */
  id: string;
  /** Seconds since the turn. */
  late: number;
  volume: number;
  pan: number;
}

/** The dry sounds that a band remembers. */
const MOST = 250;
/** Lengths go up in steps, so a sound can be used again although every part of a solve is a little faster. */
const FINE = 0.02;
/** A note this close to a turn belongs to it, in sixteenths. */
const CLOSE = 1.01;
const TOGETHER = 0.6;
const LONGEST = 2 * SIXTEENTHS;

const hash = (text: string) => [...text].reduce((sum, letter) => (Math.imul(sum, 31) + letter.charCodeAt(0)) >>> 0, 7);
const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** Plays a song for Turn Tide. The band in the back goes on as written, and every turn has a sound of its own on top. */
export class Band {
  readonly sheet: Sheet;
  private readonly desk: Desk;
  private readonly play: Play;
  private readonly sounds = new Map<string, Sound>();
  private now!: Bar;
  /** The turn whose sounds are being put down. */
  private spot: Spot | null = null;
  private out: Named[] = [];
  /** Counts the hits of a bar that have several takes. */
  private count = 0;

  constructor(readonly song: TideSong) {
    this.sheet = new Sheet(song);
    this.desk = new Desk(this.sheet);
    this.play = song.arrange(this);
  }

  // What the players do

  /** One sound. */
  put(channel: string, step: number, id: string, make: () => Sound, { volume = 1, pan = 0, late = 0 }: Options = {}): void {
    if (!this.song.channels[channel]) throw new Error(`${this.song.name} has no ${channel}`);
    this.out.push({ channel, bar: this.now.bar, step, late, volume, pan, id, seed: 0, take: () => this.known(id, make) });
  }

  /** The same with a length in sixteenths. */
  note(channel: string, step: number, sixteenths: number, id: string, make: (seconds: number) => Sound, options?: Options): void {
    const seconds = Math.max(2 * FINE, roundTo(sixteenths * this.now.sixteenth, FINE));
    this.put(channel, step, `${id} ${seconds.toFixed(2)}`, () => make(seconds), options);
  }

  /** Several takes of the same hit in turn. */
  takes(name: string, size: number, make: () => Sound) {
    return (channel: string, step: number, options?: Options) => this.put(channel, step, `${name} ${(this.now.bar * 3 + this.count++) % size}`, make, options);
  }

  /** Plays written notes. With a turn, only the ones that begin together with it. */
  keep(channels: string | string[], volume: number): void {
    const { spot } = this;
    for (const hit of this.written([channels].flat())) if (!spot || Math.abs(hit.step - spot.step) <= TOGETHER) this.again(hit, { volume: hit.volume * volume });
  }

  /** The note of a tune that is closest to a turn comes together with it, and is loud. */
  lead(channel: string): void {
    const { spot } = this;
    if (!spot || spot.trigger !== null) return;
    const far = (hit: Hit) => Math.abs(hit.step - spot.step);
    const [note] = this.written([channel])
      .filter((hit) => !this.isQuick(hit.step) && this.closestTo(hit.step) === spot)
      .sort((a, b) => far(a) - far(b));
    if (note) this.again(note, { step: spot.step, late: 0, volume: Math.max(note.volume, 0.75) });
  }

  private written(channels: string[]): Hit[] {
    return (this.sheet.hits[this.now.bar] ?? []).filter(({ channel }) => channels.includes(channel));
  }

  private again(hit: Hit, changes: Partial<Hit>): void {
    const { sixteenth } = this.now;
    this.out.push({ ...hit, ...changes, id: `${hit.channel} ${hit.bar} ${hit.step} ${sixteenth.toFixed(4)}` });
  }

  /** Whether a step lies in a trigger, which has notes of its own. */
  private isQuick(step: number): boolean {
    const { spots } = this.now;
    return spots.some((spot, i) => spot.trigger === 0 && step > spot.step - 0.9 && step < (spots.slice(i).find(({ isLast }) => isLast) ?? spot).step + 1.9);
  }

  private closestTo(step: number): Spot | undefined {
    const far = (spot: Spot) => Math.abs(spot.step - step);
    return this.now.spots.filter((spot) => spot.trigger === null && far(spot) <= CLOSE).sort((a, b) => far(a) - far(b))[0];
  }

  // Bars

  private partOf(bar: number): Part | undefined {
    const parts = Object.entries(this.song.parts) as [Part, [number, number]][];
    return parts.find(([, [from, to]]) => bar >= from && bar < to)?.[0];
  }

  private hitsIn(bar: number, sixteenth: number): Hit[] {
    const part = this.partOf(bar);
    if (!part || part === 'intro' || part === 'end') return this.sheet.hits[bar] ?? [];
    return this.collect({ bar, part, sixteenth, hop: SIXTEENTHS / BAR, spots: [] }, null);
  }

  private collect(bar: Bar, spot: Spot | null): Named[] {
    [this.now, this.spot, this.out, this.count] = [bar, spot, [], spot ? bar.spots.indexOf(spot) : 0];
    if (spot) this.play.turn(spot, bar);
    else this.play.back(bar);
    return this.out;
  }

  /** The band in the back, and the tune. Both don't depend on any turn. */
  bar(bar: number, pace: number): Stereo[] {
    const sixteenth = this.sheet.secondsOf(bar) / SIXTEENTHS / pace;
    const hits: Hit[][] = [];
    // The drums of the next bar push away what still rings from this one.
    for (const one of [bar, bar + 1]) hits[one] = this.hitsIn(one, sixteenth);
    return this.desk.bar(bar, pace, true, hits);
  }

  /** What every turn of a bar sounds like. */
  strikes(bar: Bar): Strike[][] {
    return bar.spots.map((spot) => this.collect(bar, spot).map(({ channel, id, step, late, volume, pan }) => ({ channel, id, late: (step - spot.step) * bar.sixteenth + late, volume, pan })));
  }

  /** Makes a sound that one of the turns of a bar causes, without any room or echo. */
  sound(id: string, bar: Bar): Sound {
    const hit = bar.spots.flatMap((spot) => this.collect(bar, spot)).find((one) => one.id === id)!;
    return withSeed(hit.seed, () => hit.take((sixteenths) => sixteenths * bar.sixteenth));
  }

  /** A sound that is made only once, and always the same way. */
  private known(id: string, make: () => Sound): Sound {
    const sound = this.sounds.get(id) ?? withSeed(hash(this.song.id + id), make);
    this.sounds.delete(id);
    this.sounds.set(id, sound);
    if (this.sounds.size > MOST) this.sounds.delete(this.sounds.keys().next().value!);
    return sound;
  }

  // Turns

  /**
   * Puts the turns of the game into a bar.
   *
   * @param tiles all turns from the beginning of the bar on
   */
  read({ beat, beats, bar, part }: Place, tiles: Tile[], sixteenth: number): Bar {
    const hop = SIXTEENTHS / beats;
    const own = tiles.filter((tile) => tile.beat < beat + beats - 0.01);
    const hasBack = own.some((tile) => (tile.beat - beat) % 2 === 1);
    const spots = own.map((tile, i): Spot => {
      const next = tiles[i + 1] as Tile | undefined;
      const step = roundTo((tile.beat - beat) * hop, 0.01);
      const { face, trigger, isFirst } = tile;
      return {
        step,
        face,
        trigger,
        isLast: trigger !== null && next?.trigger !== trigger + 1,
        isFirst,
        free: next ? Math.min(LONGEST, (next.beat - tile.beat) * hop) : LONGEST,
        role: roleOf(tile.beat - beat, hasBack),
        key: trigger === null ? this.toneAt(bar, step) : this.quickTone(bar, step - (trigger * hop) / 2, trigger, tile.way === 1),
      };
    });
    return { bar, part, sixteenth, hop, spots };
  }

  /** The tone of the tune, also if its note comes just before or after the turn. */
  private toneAt(bar: number, step: number): number {
    const far = (hit: Hit) => Math.abs(hit.step - step);
    const [note] = (this.sheet.hits[bar] ?? []).filter((hit) => this.song.channels[hit.channel].isTune && far(hit) <= CLOSE).sort((a, b) => far(a) - far(b));
    return this.sheet.toneAt(bar, Math.max(step, note?.step ?? step)) ?? 60;
  }

  /** A trigger leaves its first tone with every second turn, up or down as the top does. */
  private quickTone(bar: number, first: number, place: number, isUp: boolean): number {
    const { scale, leap } = this.song;
    const isIn = (key: number) => scale.includes(((key % 12) + 12) % 12);
    const tone = this.toneAt(bar, first);
    let key = [0, -1, 1].map((off) => tone + off).find(isIn) ?? tone;
    for (let left = place % 2 ? leap : 0; left > 0; ) if (isIn((key += isUp ? 1 : -1))) left--;
    return key;
  }
}

function roleOf(beat: number, hasBack: boolean): Role {
  if (beat % 1) return 'push';
  if (beat % 2) return 'back';
  // Without a turn on the second and fourth beat, the third one answers the first.
  return beat && !hasBack ? 'back' : 'down';
}

/** What is written for a step: the last note that began until then. */
export const noteAt = <T extends { step: number }>(notes: T[], step: number): T => notes.findLast((note) => note.step <= step + 0.01) ?? notes[0];
