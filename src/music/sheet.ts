import { range, read, SIXTEENTHS } from './notation';
import { isRace, RACE, type Song, type Trick } from './song';
import { bothSides, count, noise, random, withSeed, type LineNote, type Share, type Sound } from './sounds/basics';

/** Tells how many seconds so many sixteenths last, from the start of a sound on. */
export type Long = (sixteenths: number) => number;
/** Makes a sound, but only when somebody wants to hear it. */
export type Take = (long: Long) => Sound;

/** One sound at one place. */
export interface Hit {
  channel: string;
  bar: number;
  step: number;
  /** Seconds, because nobody plays exactly on the beat. */
  late: number;
  volume: number;
  pan: number;
  take: Take;
  seed: number;
}

/** A note that somebody could sing along to. */
export interface Sung {
  channel: string;
  bar: number;
  step: number;
  long: number;
  keys: number[];
}

interface Options {
  volume?: number;
  pan?: number;
  /** Exactly on the beat, like a machine. */
  isExact?: boolean;
}
interface NoteOptions extends Options {
  /** Semitones. */
  up?: number;
  /** The part of its time that a note sounds. */
  gap?: number;
}

/** What a player knows about a note. */
export interface Note {
  volume: number;
  step: number;
  long: number;
}

/** Letters of a pattern: X is loud, x is normal and o is soft. */
const LOUD: Record<string, number> = { X: 1, x: 0.75, o: 0.36 };
/** A short note lasts this part of its time. */
const SHORT = 0.42;
/** Seconds in which one piece of a long sound goes over into the next. */
const SEAM = 0.01;
const newSeed = () => Math.floor(random() * 2 ** 32);

/** Fades a piece of a long sound in and out where another piece joins. */
function seam(sound: Sound, [from, to]: Share): Sound {
  const long = count(SEAM);
  for (const side of new Set(bothSides(sound))) {
    for (let i = 0; i < long; i++) {
      if (from > 0) side[i] *= i / long;
      if (to < 1) side[side.length - 1 - i] *= i / long;
    }
  }
  return sound;
}

/** Everything the players of a song do. Nothing sounds yet: every hit only knows how its sound is made. */
export class Sheet {
  readonly hits: Hit[][] = [];
  readonly tricks: Trick[] = [];
  readonly sung: Sung[] = [];
  /** How much faster or slower than written the song has to be, to last exactly as long as the game. */
  private fit = 1;

  constructor(
    readonly song: Song,
    isHalf = false,
  ) {
    if (isRace(song)) this.fit = this.secondsTo(song.end) / RACE;
    withSeed(song.seed, () => song.write(this, isHalf));
  }

  // Time

  /** Beats per minute in a bar. */
  speed(bar: number): number {
    const { song } = this;
    if (!isRace(song)) return song.bpm;
    const { bars, isEven } = song.course;
    const i = Math.max(0, bars.findLastIndex(([from]) => from <= bar));
    const [[from, bpm], next] = [bars[i], bars[i + 1]];
    return this.fit * (next && isEven ? bpm + ((next[1] - bpm) * (bar - from)) / (next[0] - from) : bpm);
  }

  secondsOf(bar: number): number {
    return 240 / this.speed(bar);
  }

  /** Seconds from the start of the song to the start of a bar. */
  secondsTo(bar: number, from = 0): number {
    return range(from, Math.max(from, bar)).reduce((sum, one) => sum + this.secondsOf(one), 0);
  }

  /** Seconds from the start of a bar to a place in it, or in one after it. */
  secondsAt(from: number, bar: number, step: number): number {
    const whole = bar + Math.floor(step / SIXTEENTHS);
    return this.secondsTo(whole, from) + ((step % SIXTEENTHS) / SIXTEENTHS) * this.secondsOf(whole);
  }

  // What the players do

  put(channel: string, bar: number, step: number, take: Take, { volume = 1, pan = 0, isExact = false }: Options = {}): void {
    if (!this.song.channels[channel]) throw new Error(`${this.song.name} has no ${channel}`);
    const loose = isExact ? 0 : (this.song.loose ?? 0);
    const late = loose * (noise() * 0.7 + noise() * 0.5);
    const uneven = loose ? 1 + noise() * 0.06 : 1;
    const whole = bar + Math.floor(step / SIXTEENTHS);
    (this.hits[whole] ??= []).push({ channel, bar: whole, step: step % SIXTEENTHS, late, volume: volume * uneven, pan, take, seed: newSeed() });
  }

  /** A few takes of the same hit, played in turn, so that no two hits in a row are the same. */
  pool(size: number, make: () => Sound): () => Take {
    const takes = Array.from({ length: size }, (): Take => {
      const seed = newSeed();
      let made: Sound | null = null;
      return () => (made ??= withSeed(seed, make));
    });
    let i = 0;
    return () => takes[i++ % size];
  }

  /** Hits from a pattern such as "X..xo...", for one bar or for several. */
  beat(channel: string, bars: number | number[], pattern: string, take: (step: number) => Take, options: Options = {}): void {
    for (const bar of [bars].flat()) {
      [...pattern].forEach((letter, step) => {
        if (letter !== '.') this.put(channel, bar, step, take(step), { volume: LOUD[letter], ...options });
      });
    }
  }

  /** Hits that get louder. */
  roll(channel: string, bar: number, [from, to]: [number, number], take: (step: number) => Take, { every = 1, start = 0.3, end = 1 }: { every?: number | ((step: number) => number); start?: number; end?: number } = {}): void {
    for (let step = from; step < to; step += typeof every === 'number' ? every : every(step)) {
      this.put(channel, bar, step, take(step), { volume: start + ((end - start) * (step - from)) / (to - from) });
    }
  }

  /** Written notes, each one played for itself. */
  notes(channel: string, from: number, text: string, make: (keys: number[], long: number, note: Note) => Sound, { up = 0, gap = 0.92, ...options }: NoteOptions = {}): void {
    read(text).forEach((notes, i) => {
      for (const { step, long, keys, volume, isShort } of notes) {
        const moved = keys.map((key) => key + up);
        this.sung.push({ channel, bar: from + i, step, long: isShort ? long * SHORT : long, keys: moved });
        this.put(channel, from + i, step, (seconds) => make(moved, seconds(long) * (isShort ? SHORT : gap), { volume, step, long }), options);
      }
    });
  }

  /** A tune that is already played together with something else. */
  sing(channel: string, from: number, text: string): void {
    read(text).forEach((notes, i) => {
      for (const { step, long, keys } of notes) this.sung.push({ channel, bar: from + i, step, long, keys });
    });
  }

  /**
   * Written notes that somebody plays in one go, bar by bar. Whoever slides into a bar doesn't stop before it.
   *
   * @param make gets the notes, how many seconds they last, and which part of the whole line they are, from 0 to 1
   */
  line(channel: string, from: number, text: string, make: (notes: LineNote[], long: number, share: Share) => Sound, { up = 0, gap = 0.97, volume = 1, pan = 0 }: NoteOptions = {}): void {
    const bars = read(text);
    const all = bars.flatMap((notes, i) => notes.map((note) => ({ ...note, at: i * SIXTEENTHS + note.step })));
    const loudest = Math.max(...all.map((note) => note.volume));
    const goes: (typeof all)[] = [];
    all.forEach((note, i) => {
      this.sung.push({ channel, bar: from + Math.floor(note.at / SIXTEENTHS), step: note.step, long: note.isShort ? note.long * SHORT : note.long, keys: note.keys.map((key) => key + up) });
      const isNew = !i || (!note.isTied && Math.floor(note.at / SIXTEENTHS) !== Math.floor(all[i - 1].at / SIXTEENTHS));
      if (isNew) goes.push([]);
      goes.at(-1)!.push(note);
    });
    for (const go of goes) {
      const [{ at: first }, last] = [go[0], go.at(-1)!];
      const end = last.at + last.long;
      const take: Take = (seconds) => {
        const notes = go.map(({ at, long, keys, isShort, isTied, volume }, i): LineNote => {
          const next = go[i + 1];
          const sounds = next?.isTied ? next.at - at : long * (isShort ? SHORT : gap);
          return { at: seconds(at - first), long: seconds(at - first + sounds) - seconds(at - first), key: keys[0] + up, volume, isTied };
        });
        return make(notes, seconds(end - first) + 0.25, [first / (bars.length * SIXTEENTHS), end / (bars.length * SIXTEENTHS)]);
      };
      const loud = Math.max(...go.map((note) => note.volume)) / loudest;
      this.put(channel, from + Math.floor(first / SIXTEENTHS), first % SIXTEENTHS, take, { volume: volume * loud, pan, isExact: true });
    }
  }

  /**
   * A sound that takes many bars, such as a siren. It comes in one piece for each bar, so the song can go on from any
   * of them.
   *
   * @param make gets the seconds of its piece and where it lies in the whole sound, from 0 to 1
   */
  sweep(channel: string, bar: number, step: number, sixteenths: number, make: (long: number, share: Share) => Sound, options: Options = {}): void {
    for (let at = 0; at < sixteenths; ) {
      const [here, from] = [(step + at) % SIXTEENTHS, at];
      const long = Math.min(SIXTEENTHS - here, sixteenths - from);
      const share: Share = [from / sixteenths, (from + long) / sixteenths];
      this.put(channel, bar, step + from, (seconds) => seam(make(seconds(long) + (share[1] < 1 ? SEAM : 0), share), share), { ...options, isExact: true });
      at += long;
    }
  }

  trick(kind: Trick['kind'], bar: number, step: number, sixteenths: number, slice = 1): void {
    this.tricks.push({ kind, bar, step, sixteenths, slice });
  }

  // What a turn sounds like

  /** A tone for a turn: the one that the tune has at a place, or had last if it still fits to the chord. */
  toneAt(bar: number, step: number, isTheme = false): number | null {
    const now = bar * SIXTEENTHS + step + 0.01;
    const startOf = (note: Sung) => note.bar * SIXTEENTHS + note.step;
    let last: Sung | null = null;
    const chord: number[] = [];
    for (const note of this.sung) {
      const start = startOf(note);
      if (start > now) continue;
      if (this.song.channels[note.channel].isTune) {
        if (!last || start >= startOf(last)) last = note;
      } else if (start + note.long > now) chord.push(...note.keys);
    }
    const theme = isTheme || isRace(this.song) ? undefined : this.song.theme;
    if (theme && (!last || startOf(last) + SIXTEENTHS < now)) {
      const [from, to] = theme;
      return this.toneAt(from + ((((bar - from) % (to - from)) + to - from) % (to - from)), step, true);
    }
    if (!last) return null;
    const key = Math.max(...last.keys);
    const isIn = (one: number) => chord.some((other) => (one - other) % 12 === 0);
    if (!chord.length || isIn(key) || startOf(last) + last.long > now) return key;
    return [1, -1, 2, -2, 3, -3].map((up) => key + up).find(isIn) ?? key;
  }

  /** Every tone that a turn can have, on any half of a beat. */
  get tones(): number[] {
    const all = range(0, this.hits.length).flatMap((bar) => range(0, SIXTEENTHS / 2).map((half) => this.toneAt(bar, half * 2)));
    return [...new Set(all)].filter((key) => key !== null);
  }
}
