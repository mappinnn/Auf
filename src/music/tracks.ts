import type { Band } from './band';
import type { Section } from './score';
import { chordAt, noteAt, TUNES, type HookNote, type Tune } from './tunes';

/** One sixteenth of the song. */
export interface Step {
  /** Seconds on the clock of the speakers. */
  at: number;
  /** Seconds that it lasts. */
  long: number;
  /** Bars since this part of the song began. */
  bar: number;
  /** From 0 to 15. */
  step: number;
  /** The same for the bar that leads up to a louder part, -1 outside of it. */
  up: number;
  /** From 0 to 1: the longer the streak, the more the band plays. */
  energy: number;
  /** From 0 to 1 over a solve. */
  part: number;
  section: Exclude<Section, 'home'>;
  /** The part began with this bar. */
  isNew: boolean;
  /** How many keys higher the song is played. */
  lift: number;
}

/** A turn that lies on the way. */
export interface Note {
  at: number;
  long: number;
  pitch: number;
  /** The note before it, for tunes that glide. */
  before: number;
  energy: number;
  /** Turns of the right side sound from the right. */
  pan: number;
  /** Counter-clockwise. */
  isBack: boolean;
}

export interface Track {
  name: string;
  /** Beats per minute at which it sounds right. */
  range: [number, number];
  melody: Tune;
  /** How far every second sixteenth is late. */
  swing?: number;
  /** How much louder or quieter than the others it has to be. */
  level?: number;
  /** Turns the player's turn into sound. */
  tune(band: Band, note: Note): void;
  play(band: Band, step: Step): void;
  /** The cube is solved. */
  end(band: Band, at: number, lift: number): void;
}

const has = (pattern: string, step: number) => pattern[step % pattern.length] === 'x';

/** Into a louder part: drums that come faster and faster, and a gap right before the first turn. */
function leadUp(band: Band, { at, long, up: step }: Step, volume: number): void {
  if (step === 0) band.rise(at, long * 15, volume * 0.55);
  const isHit = step < 8 ? step % 4 === 0 : step < 12 ? step % 2 === 0 : step < 15;
  if (isHit) band.snare(at, { volume: volume * (0.35 + step * 0.045), room: 0.15 });
  if (step === 12 || step === 13) band.snare(at + long / 2, { volume: volume * 0.7 });
}

/** And the moment when it is there. */
function arrive(band: Band, at: number, volume: number): void {
  band.impact(at, volume);
  band.crash(at, { volume: volume * 0.3 });
}

/** What the song needs to know about its place: where it is loud, its chord, and the note of the hook. */
function placeOf(tune: Tune, { section, up, bar, step, lift }: Step) {
  const [low, ...high] = chordAt(tune, bar).map((pitch) => pitch + lift);
  const note = noteAt(tune, bar, step);
  const isDrop = section === 'drop' || section === 'last';
  const isRest = section === 'quiet';
  const isGap = up >= 14;
  return { low, high, isDrop, isRest, isGap, isIntro: section === 'intro', isOn: !isGap && !isRest && section !== 'intro', hook: note && ([note[0], note[1] + lift, note[2]] satisfies HookNote) };
}
/** The tones of a chord, one after the other, up and up again. */
const climb = (chord: number[], i: number) => chord[i % chord.length] + 12 * (Math.floor(i / chord.length) % 2);

/** A sunny afternoon with a disco bass, a guitar that can't keep still, and somebody who whistles. */
const sugarCube: Track = {
  name: 'Sugar Cube',
  range: [94, 134],
  melody: TUNES.sugar,
  tune(band, { at, long, pitch, pan, isBack }) {
    band.chop(at, pitch, long * 1.1, { volume: 0.3, room: 0.25, echo: 0.3, pan }, isBack ? ['eh', 'ah'] : ['ah', 'oh'], 1.12, band.lead);
    band.mallet(at, pitch + 12, { volume: 0.13, room: 0.3, pan }, band.lead);
  },
  play(band, now) {
    const { at, long, bar, step, up, energy, section, isNew, lift } = now;
    const { low, high, isDrop, isRest, isGap, isIntro, isOn, hook } = placeOf(TUNES.sugar, now);
    if (step === 0 && isNew && !isIntro) arrive(band, at, isDrop ? 0.5 : 0.32);
    if (up >= 0) leadUp(band, now, 0.24);
    if (isOn) {
      if (step % 4 === 0) {
        band.kick(at, { volume: 0.86 }, 50);
        band.duck(at, 0.42, long * 2.8);
      }
      if (step % 8 === 4 && up < 0) {
        band.clap(at, { volume: 0.3, room: 0.25 });
        band.snap(at, { volume: 0.2, pan: 0.2 });
      }
      if (step % 4 === 2) band.hat(at, { volume: 0.13 }, 0.1);
    }
    if (!isGap) band.shaker(at, { volume: step % 4 === 2 ? 0.07 : 0.035 });
    if (isRest && step % 8 === 4) band.snap(at, { volume: 0.3 });
    // The bass jumps up and down an octave and runs into the next chord.
    const line: Record<number, number> = { 0: 0, 2: 12, 3: 0, 6: 12, 7: 7, 8: 0, 10: 12, 11: 0, 13: 7, 14: 10, 15: 12 };
    if (step in line && !isGap && (isOn || step < 8)) band.slap(at, low + line[step], long * (step % 4 === 0 ? 1.3 : 0.75), { volume: isOn ? 0.21 : 0.16 }, isOn ? 1100 + energy * 700 : 480);
    if (has('..x..x.x..x..xx.', step) && !isGap) band.brush(at, high, long * (step === 2 ? 1.1 : 0.45), { volume: isRest || isIntro ? 0.075 : 0.1 });
    if (step === 0) band.pad(at, high, long * 15.4, { volume: isOn ? 0.024 : 0.045, room: 0.6 }, 1500, 0.2);
    if (isDrop && step === 0) band.wide(at, high, long, bar % 2 ? 'x--x--x-.x-x--x-' : 'x--x--x---x-x---', { volume: 0.028 + energy * 0.008, room: 0.3 }, 3600);
    // Strings run up at the end of every second line.
    if (isDrop && bar % 4 === 3 && step >= 8) band.strings(at, [climb(high, step - 8) + 12], long * 1.1, { volume: 0.05, room: 0.5 }, 4200, 0.02);
    if (hook) {
      const [, pitch, length] = hook;
      band.whistle(at, pitch + (isDrop ? 12 : 0), long * length * 0.86, { volume: isDrop ? 0.09 : 0.13, room: 0.35, echo: 0.25, pan: -0.12 }, band.hook);
      if (!isRest) band.pluck(at, pitch, long * length * 0.8, { volume: isDrop ? 0.17 : 0.14, room: 0.2, echo: 0.2, pan: 0.15 }, 3600 + energy * 2000, band.hook);
      if (section === 'last') band.chop(at, pitch, long * length * 0.7, { volume: 0.11, room: 0.4, pan: 0.35 }, ['ah', 'eh'], 1.12, band.hook);
    }
    if (isOn && has(bar % 2 ? '.........x..x...' : '...............x', step)) band.drop(at, 84 + lift, { volume: 0.12, pan: 0.5, echo: 0.3 });
    if (isDrop && step === 0 && bar % 4 === 2) band.hey(at, { volume: 0.2 }, 60 + lift);
    if (isOn && bar % 4 === 3 && step >= 13) band.tom(at, [220, 165, 123][step - 13], { volume: 0.3, pan: (step - 14) / 3 });
  },
  end(band, at, lift) {
    arrive(band, at, 0.5);
    band.slap(at, 36 + lift, 0.7, { volume: 0.4 });
    band.wide(at, [60, 64, 67, 71, 74].map((pitch) => pitch + lift), 0.2, 'x-----------', { volume: 0.04, room: 0.7 }, 5200, band.out);
    band.hey(at, { volume: 0.32 }, 60 + lift);
    [72, 76, 79, 83, 84, 88, 91].forEach((pitch, i) => band.mallet(at + i * 0.07, pitch + lift, { volume: 0.2, room: 0.5, echo: 0.4, pan: i / 3 - 1 }, band.out));
  },
};

/** Warm sand, wooden bars and a beat that sways from side to side. */
const coconutCorners: Track = {
  name: 'Coconut Corners',
  range: [82, 120],
  melody: TUNES.coconut,
  tune(band, { at, long, pitch, pan, isBack }) {
    band.mallet(at, pitch, { volume: 0.36, room: 0.25, echo: 0.25, pan }, band.lead);
    band.chop(at, pitch, long * 1.2, { volume: 0.2, room: 0.3, echo: 0.35, pan }, isBack ? ['oo', 'eh'] : ['oh', 'ah'], 1.05, band.lead);
  },
  play(band, now) {
    const { at, long, bar, step, up, energy, section, isNew, lift } = now;
    const { low, high, isDrop, isRest, isGap, isIntro, isOn, hook } = placeOf(TUNES.coconut, now);
    if (step === 0 && isNew && !isIntro) arrive(band, at, isDrop ? 0.48 : 0.3);
    if (up === 0) band.rise(at, long * 15, 0.12);
    if (up >= 8 && up < 14 && up % 2 === 0) band.conga(at, 200 + up * 14, { volume: 0.26 });
    const half = step % 8;
    if (isOn) {
      if (step % 4 === 0) {
        band.kick(at, { volume: 0.9 }, 47);
        band.duck(at, 0.36, long * 2.6);
      }
      if (half === 3 || half === 6) band.snare(at, { volume: half === 6 ? 0.34 : 0.26, room: 0.18, pan: 0.1 });
      if (half === 6 && isDrop) band.clap(at, { volume: 0.24, room: 0.3 });
      if (has('..x...x...x..xx.', step)) band.hat(at, { volume: 0.1 }, 0.05);
    }
    if (!isGap) band.shaker(at, { volume: step % 2 ? 0.05 : 0.085, pan: -0.35 });
    if (isRest && (half === 3 || half === 6)) band.snap(at, { volume: 0.26, pan: half === 3 ? -0.2 : 0.2 });
    if (isDrop && has('.x..x.x..x..x.xx', step)) band.conga(at, [250, 320, 190][(step + bar) % 3], { volume: 0.13 + energy * 0.05, pan: 0.45 });
    // The bass sways with the drums.
    if (!isGap && has(isOn ? 'x..x..x.x..x..x.' : 'x.......x.......', step)) {
      const up5 = half === 6 ? 7 : 0;
      band.sub(at, low + (low < 38 ? 12 : 0) + up5, long * (isOn ? 2.1 : 6.5), isOn ? 0.27 : 0.22);
      if (isOn) band.bass(at, low + (low < 38 ? 12 : 0) + up5, long * 1.6, { volume: 0.1 }, 620 + energy * 400, 3);
    }
    if (!isGap && has('x..x..x...x..x..', step)) band.keys(at, high, long * 1.5, { volume: isOn ? 0.045 : 0.06, room: 0.3, echo: 0.15, pan: step % 2 ? 0.25 : -0.2 });
    if (step === 0) band.pad(at, high, long * 15.6, { volume: isOn ? 0.022 : 0.042, room: 0.7 }, 1300, 0.4);
    if (hook) {
      const [, pitch, length] = hook;
      band.mallet(at, pitch, { volume: isDrop ? 0.34 : 0.4, room: 0.3, echo: 0.2, pan: 0.15 }, band.hook);
      if (!isRest) band.pluck(at, pitch, long * length * 0.7, { volume: 0.11, room: 0.25, echo: 0.2, pan: -0.15 }, 4200 + energy * 1800, band.hook);
      if (isDrop || isRest) band.whistle(at, pitch + (isDrop ? 12 : 0), long * length * 0.9, { volume: 0.13, room: 0.4, echo: 0.3, pan: -0.2 }, band.hook);
      if (section === 'last') band.kalimba(at, pitch + 12, { volume: 0.12, pan: 0.4 }, band.hook);
    }
    // Voices answer from the other side of the bay.
    const answer = ['....x..x........', '..........x..x..'][bar % 2];
    if (isDrop && has(answer, step)) band.chop(at, high[(step + bar) % 3 + 1] + 12, long * 1.6, { volume: 0.13, room: 0.5, echo: 0.4, pan: step < 8 ? -0.6 : 0.6 }, ['oh', 'eh'], 1.08);
    if (isOn && step === 15 && bar % 2) band.drop(at, 79 + lift, { volume: 0.16, pan: -0.5, echo: 0.35 });
    if (!isOn && !isGap && step % 6 === 5) band.drop(at, climb(high, step + bar) + 12, { volume: 0.09, pan: step / 8 - 1, echo: 0.4 });
  },
  end(band, at, lift) {
    arrive(band, at, 0.45);
    band.sub(at, 43 + lift, 1.4, 0.4);
    band.keys(at, [55, 59, 62, 66, 69].map((pitch) => pitch + lift), 2.6, { volume: 0.1, room: 0.6 }, band.out);
    [67, 71, 74, 79, 83, 86, 91].forEach((pitch, i) => band.mallet(at + i * 0.08, pitch + lift, { volume: 0.26, room: 0.5, echo: 0.35, pan: i / 3 - 1 }, band.out));
    band.chop(at + 0.08, 79 + lift, 0.7, { volume: 0.22, room: 0.7, echo: 0.4 }, ['oh', 'ah'], 1.05, band.out);
  },
};

/** Far too much sugar: a tiny voice, a bass that bounces, and chords as wide as the screen. */
const bubblegumTurbo: Track = {
  name: 'Bubblegum Turbo',
  level: 1.45,
  range: [116, 184],
  melody: TUNES.bubblegum,
  tune(band, { at, long, pitch, pan, isBack }) {
    band.chop(at, pitch, long * 1.2, { volume: 0.32, room: 0.25, echo: 0.3, pan }, isBack ? ['ee', 'ah'] : ['ah', 'ee'], 1.3, band.lead, -5);
    band.pluck(at, pitch + 12, long, { volume: 0.07, room: 0.2, echo: 0.3, pan }, 7000, band.lead);
  },
  play(band, now) {
    const { at, long, bar, step, up, energy, part, section, isNew, lift } = now;
    const { low, high, isDrop, isRest, isGap, isIntro, isOn, hook } = placeOf(TUNES.bubblegum, now);
    if (step === 0 && isNew && !isIntro) arrive(band, at, isDrop ? 0.55 : 0.34);
    if (up >= 0) leadUp(band, now, 0.28);
    if (isOn) {
      if (step % 4 === 0) {
        band.kick(at, { volume: 0.95 }, 52);
        band.duck(at, 0.58, long * 3);
      }
      if (step % 8 === 4 && up < 0) band.clap(at, { volume: 0.36, room: 0.22 });
      if (step % 4 === 2) band.hat(at, { volume: 0.15 }, 0.09);
      band.hat(at, { volume: 0.045, pan: -0.25 }, 0.02);
      // Between the kicks, the ball bounces.
      if (step % 4 === 2) band.donk(at, low + 12, long * 1.3, { volume: 0.34 });
      if (step % 4 === 3 && isDrop) band.donk(at, low + (step === 15 ? 19 : 24), long * 0.7, { volume: 0.16 });
      if (step % 4 !== 0) band.sub(at, low, long * 0.8, 0.2);
    }
    if (!isOn && !isGap && step % 8 === 0) band.sub(at, low, long * 7, 0.24);
    if (isRest && step % 8 === 4) band.snap(at, { volume: 0.32 });
    if (step === 0) band.wide(at, high, long, isOn ? (isDrop ? 'x.xxx.xxx.xxx.xx' : 'x..x..x..x..x.x.') : 'x---------------', { volume: isDrop ? 0.036 + energy * 0.008 : isOn ? 0.026 : 0.017, room: 0.3 }, isOn ? 2800 + part * 1600 + energy * 1600 : 900 + part * 900);
    // A little arpeggio that never stops.
    if (!isGap) band.pluck(at, climb(high, step + (step > 7 ? 1 : 0)) + 12, long * 0.6, { volume: isOn ? 0.036 : 0.05, room: 0.2, echo: 0.3, pan: Math.sin(step * 1.2) * 0.6 }, 1800 + part * 2600 + energy * 1500);
    if (hook) {
      const [, pitch, length] = hook;
      band.chop(at, pitch, long * length * 0.72, { volume: isDrop ? 0.13 : isRest ? 0.18 : 0.15, room: 0.3, echo: 0.22, pan: -0.1 }, step % 4 ? ['ee', 'ah'] : ['ah', 'eh'], 1.3, band.hook, -4);
      if (isDrop) band.glide(at, pitch, long * length * 0.7, { volume: 0.07, room: 0.3, echo: 0.2, pan: 0.2 }, 5200, band.hook);
    }
    // The tape gets stuck for a moment.
    if (isOn && bar % 4 === 3 && step >= 12 && up < 0) for (const late of [0, 0.5]) band.chop(at + long * late, high[1] + 12 + (step - 12) * 2, long * 0.3, { volume: 0.13, room: 0.1, echo: 0, pan: late - 0.25 }, ['ah', 'ah'], 1.35);
    if (isDrop && step === 8 && bar % 2) band.hey(at, { volume: 0.17 }, 66 + lift);
    if (section === 'last' && step % 2 === 0) band.bell(at, climb(high, step / 2) + 24, 0.3, { volume: 0.022, room: 0.4, echo: 0.3, pan: step % 4 ? 0.6 : -0.6 }, 2);
  },
  end(band, at, lift) {
    arrive(band, at, 0.6);
    band.boom(at, 33 + lift, 1.3, 0.4);
    band.wide(at, [57, 61, 64, 69, 73, 76].map((pitch) => pitch + lift), 0.2, 'x-------------', { volume: 0.042, room: 0.8 }, 6500, band.out);
    [81, 85, 88, 93].forEach((pitch, i) => band.chop(at + i * 0.1, pitch + lift, 0.16 + i * 0.12, { volume: 0.2, room: 0.6, echo: 0.4, pan: i / 2 - 0.7 }, ['ah', 'ee'], 1.3, band.out));
  },
};

/** A club in a basement at two in the morning. The drums stumble, but never fall. */
const twoStepTwist: Track = {
  name: 'Two-Step Twist',
  level: 1.2,
  range: [100, 152],
  swing: 0.2,
  melody: TUNES.twist,
  tune(band, { at, long, pitch, pan, isBack }) {
    band.chop(at, pitch, long * 1.3, { volume: 0.3, room: 0.3, echo: 0.38, pan }, isBack ? ['oo', 'ah'] : ['ah', 'oo'], 1.1, band.lead);
    band.organ(at, pitch, long * 0.8, { volume: 0.09, room: 0.2, pan }, band.lead);
  },
  play(band, now) {
    const { at, long, bar, step, up, energy, section, isNew, lift } = now;
    const { low, high, isDrop, isGap, isIntro, isOn, hook } = placeOf(TUNES.twist, now);
    if (step === 0 && isNew && !isIntro) arrive(band, at, isDrop ? 0.5 : 0.32);
    if (up >= 0) leadUp(band, now, 0.22);
    if (isOn) {
      if (has(bar % 2 ? 'x.........x....x' : 'x......x..x.....', step)) {
        band.kick(at, { volume: 0.95 }, 48);
        band.duck(at, 0.45, long * 2.4);
      }
      if (step % 8 === 4) {
        band.snare(at, { volume: 0.32, room: 0.12 });
        band.clap(at, { volume: 0.24, room: 0.22 });
      }
      if (has('...x..x....x.x..', step)) band.rim(at, { volume: 0.14, pan: 0.35, room: 0.15 });
      if (has('..x.x.x...x.x.x.', step)) band.hat(at, { volume: 0.13 }, step % 8 === 2 ? 0.1 : 0.03);
      if (step % 2) band.hat(at, { volume: 0.06, pan: -0.3 }, 0.02);
    } else if (!isGap) {
      if (step % 2 === 0) band.shaker(at, { volume: 0.06 });
      if (step % 8 === 4) band.snap(at, { volume: 0.3 });
    }
    // The organ talks in between the drums.
    const words: Record<number, number> = { 0: 0, 3: 0, 5: 12, 6: 10, 8: 7, 11: 0, 14: 12 };
    if (isOn && step in words) band.organ(at, low + words[step] + (low < 38 ? 12 : 0), long * (step === 0 ? 2.2 : 1.1), { volume: 0.26 });
    if (!isOn && !isGap && step === 0) band.sub(at, low + (low < 38 ? 12 : 0), long * 13, 0.24);
    if (!isGap && has('..x....x..x..x..', step)) band.keys(at, high, long * 1.5, { volume: isOn ? 0.056 : 0.066, room: 0.35, echo: 0.2, pan: step > 7 ? 0.2 : -0.2 });
    if (step === 0) band.pad(at, high, long * 15.6, { volume: isOn ? 0.026 : 0.045, room: 0.8 }, 1500, 0.5);
    if (isDrop && has('x..x..x.........', step)) band.stab(at, high.map((pitch) => pitch + 12), long * 0.8, { volume: 0.02, room: 0.3, echo: 0.3, pan: 0.3 }, 3200 + energy * 1800);
    if (hook) {
      const [, pitch, length] = hook;
      band.chop(at, pitch, long * length * 0.8, { volume: isDrop ? 0.15 : 0.165, room: 0.4, echo: 0.34, pan: -0.15 }, step % 8 < 4 ? ['oo', 'ah'] : ['ah', 'eh'], 1.12, band.hook);
      if (isDrop) band.pluck(at, pitch + 12, long * length * 0.6, { volume: 0.05, room: 0.3, echo: 0.3, pan: 0.3 }, 4600, band.hook);
      if (section === 'last') band.strings(at, [pitch], long * length, { volume: 0.045, room: 0.7 }, 3600, 0.03, band.hook);
    }
    if (isOn && step === 9 && bar % 2) band.drop(at, 81 + lift, { volume: 0.13, pan: 0.5, echo: 0.4 });
  },
  end(band, at, lift) {
    arrive(band, at, 0.5);
    band.organ(at, 48 + lift, 1.1, { volume: 0.4 }, band.out);
    band.keys(at, [55, 59, 62, 64, 71].map((pitch) => pitch + lift), 2.8, { volume: 0.12, room: 0.7, echo: 0.3 }, band.out);
    [76, 79, 83, 86].forEach((pitch, i) => band.chop(at + i * 0.14, pitch + lift, 0.2 + i * 0.1, { volume: 0.2, room: 0.6, echo: 0.45, pan: i / 2 - 0.7 }, ['oo', 'ah'], 1.12, band.out));
  },
};

/** Five kicks in a bar, trumpets, and friends who shout. */
const jerseyFlip: Track = {
  name: 'Jersey Flip',
  range: [100, 160],
  melody: TUNES.jersey,
  tune(band, { at, long, pitch, pan, isBack }) {
    band.chop(at, pitch, long * 0.9, { volume: 0.28, room: 0.2, echo: 0.25, pan }, isBack ? ['eh', 'oh'] : ['oh', 'eh'], 1.18, band.lead, isBack ? 3 : -3);
    band.kalimba(at, pitch, { volume: 0.2, room: 0.3, echo: 0.2, pan }, band.lead);
  },
  play(band, now) {
    const { at, long, bar, step, up, energy, section, isNew, lift } = now;
    const { low, high, isDrop, isGap, isIntro, isOn, hook } = placeOf(TUNES.jersey, now);
    if (step === 0 && isNew && !isIntro) arrive(band, at, isDrop ? 0.55 : 0.34);
    if (up >= 0) leadUp(band, now, 0.26);
    const root = low + (low < 40 ? 0 : -12);
    if (isOn) {
      if (has('x...x...x..x..x.', step)) {
        band.kick(at, { volume: step % 4 ? 0.85 : 0.98 }, 50);
        band.duck(at, 0.5, long * 2.2);
      }
      if (has('x.......x..x....', step)) band.boom(at, root, long * (step ? 2.6 : 5), isDrop ? 0.34 : 0.25);
      if (step % 8 === 4 && up < 0) {
        band.clap(at, { volume: 0.32, room: 0.18 });
        band.snap(at, { volume: 0.2 });
      }
      if (step % 2 === 0) band.hat(at, { volume: step % 4 === 2 ? 0.12 : 0.06 }, 0.03);
      if (bar % 2 && step >= 13) band.hat(at + long / 2, { volume: 0.07, pan: -0.3 }, 0.02);
      // Something that squeaks. It is part of the style.
      if (has('..x...x...x..x..', step)) band.drop(at, 86 + lift + (step % 4), { volume: 0.13, pan: step % 4 ? 0.4 : -0.4, room: 0.1 });
    } else if (!isGap) {
      if (step === 0) band.sub(at, root + 12, long * 13, 0.24);
      if (step % 8 === 4) band.clap(at, { volume: 0.16, room: 0.4 });
      if (step % 2 === 0) band.shaker(at, { volume: 0.05 });
    }
    if (isOn && has(bar % 2 ? 'x..x..x.........' : 'x..x..x...x.....', step)) band.brass(at, high, long * 1.2, { volume: isDrop ? 0.062 : 0.042, room: 0.25, pan: 0.1 }, 3000 + energy * 2500);
    if (!isOn && !isGap && has('x..x..x...x..x..', step)) band.keys(at, high, long * 1.6, { volume: 0.058, room: 0.4, echo: 0.2 });
    if (step === 0) band.pad(at, high, long * 15.6, { volume: isOn ? 0.02 : 0.034, room: 0.7 }, 1500, 0.3);
    if (hook) {
      const [, pitch, length] = hook;
      band.whistle(at, pitch, long * length * 0.8, { volume: isDrop ? 0.12 : 0.14, room: 0.3, echo: 0.2, pan: -0.15 }, band.hook);
      band.kalimba(at, pitch, { volume: isDrop ? 0.14 : 0.11, room: 0.3, pan: 0.2 }, band.hook);
      if (isDrop) band.chop(at, pitch, long * length * 0.6, { volume: 0.12, room: 0.3, echo: 0.2, pan: 0.3 }, ['oh', 'eh'], 1.2, band.hook);
    }
    if (isDrop && (step === 6 || step === 14) && bar % 2 === 1) band.hey(at, { volume: 0.2 }, 60 + lift);
    if (section === 'last' && step % 4 === 2) band.bell(at, climb(high, step / 2 + bar) + 24, 0.3, { volume: 0.022, room: 0.5, echo: 0.3, pan: 0.5 }, 2);
  },
  end(band, at, lift) {
    arrive(band, at, 0.6);
    band.boom(at, 32 + lift, 1.3, 0.45);
    band.brass(at, [56, 60, 63, 68, 72].map((pitch) => pitch + lift), 0.7, { volume: 0.09, room: 0.5 }, 5200);
    band.hey(at, { volume: 0.34 }, 60 + lift);
    [68, 72, 75, 80, 84, 87].forEach((pitch, i) => band.kalimba(at + i * 0.075, pitch + lift, { volume: 0.18, room: 0.5, echo: 0.35, pan: i / 3 - 0.8 }, band.out));
  },
};

/** Quick drums, a soft voice, and the lights of a town far below. */
const rooftopSlice: Track = {
  name: 'Rooftop Slice',
  range: [72, 97],
  melody: TUNES.rooftop,
  tune(band, { at, long, pitch, pan, isBack }) {
    band.chop(at, pitch, long * 1.5, { volume: 0.3, room: 0.4, echo: 0.35, pan }, isBack ? ['oo', 'eh'] : ['ah', 'oo'], 1.15, band.lead);
    band.bell(at, pitch + 12, 0.7, { volume: 0.07, room: 0.5, echo: 0.3, pan }, 2, band.lead);
  },
  play(band, now) {
    const { at, long, bar, step, up, energy, part, section, isNew, lift } = now;
    const { low, high, isDrop, isRest, isGap, isIntro, isOn, hook } = placeOf(TUNES.rooftop, now);
    if (step === 0 && isNew && !isIntro) arrive(band, at, isDrop ? 0.5 : 0.32);
    if (up >= 0) leadUp(band, now, 0.24);
    const half = step % 8;
    if (isOn) {
      if (half === 0 || half === 5 || (step === 11 && bar % 2)) {
        band.kick(at, { volume: half === 0 ? 0.92 : 0.74 }, 50);
        band.duck(at, 0.36, long * 1.6);
      }
      if (half === 2 || half === 6) {
        band.snare(at, { volume: 0.38, room: 0.14 });
        band.clap(at, { volume: 0.1, room: 0.2 });
      }
      if (has('...x...x.x.x...x', step)) band.snare(at + long / 2, { volume: 0.055 + energy * 0.04, pan: 0.2 });
      band.hat(at, { volume: half % 2 ? 0.07 : 0.12 }, 0.03);
      band.hat(at + long / 2, { volume: isDrop ? 0.06 : 0.035, pan: -0.25 }, 0.02);
      if (section === 'last' && step % 2 === 0) band.ride(at, { volume: 0.06 });
    } else if (!isGap) {
      if (step % 2 === 0) band.hat(at, { volume: 0.06 }, 0.03);
      if (half === 4) band.snap(at, { volume: 0.28 });
    }
    // A bass that glides from note to note.
    const root = low + (low < 38 ? 12 : 0);
    if (isOn && has('x....x..x.x..x..', step)) {
      const pitch = root + (step === 13 ? 7 : step === 10 ? 12 : 0);
      band.sub(at, pitch, long * (step === 0 ? 4 : 2), 0.26);
      band.reese(at, pitch, long * (step === 0 ? 4 : 1.8), 0.1, 420 + energy * 400 + part * 240);
    }
    if (!isOn && !isGap && step === 0) band.sub(at, root, long * 13, 0.26);
    if (step === 0) band.pad(at, high, long * 15.6, { volume: isOn ? 0.036 : 0.055, room: 0.8 }, 1300 + part * 900, 0.5);
    if (!isGap && has('x..x..x.x..x..x.', step)) band.keys(at, [climb(high, step + bar * 3) + 12], long * 1.5, { volume: 0.06, room: 0.4, echo: 0.4, pan: step % 2 ? 0.45 : -0.45 });
    if (!isGap && (step === 0 || step === 7)) band.keys(at, high, long * 3, { volume: 0.045, room: 0.4 });
    if (isDrop && step === 0) band.wide(at, high, long, bar % 2 ? 'x---x--x--x-x---' : 'x-----x---x-----', { volume: 0.022 + energy * 0.008, room: 0.4 }, 3400);
    if (hook) {
      const [, pitch, length] = hook;
      band.chop(at, pitch, long * length * 0.82, { volume: isRest ? 0.24 : 0.2, room: 0.45, echo: 0.3, pan: -0.1 }, step % 8 < 4 ? ['oo', 'ah'] : ['ah', 'oo'], 1.15, band.hook);
      if (isDrop || isIntro) band.bell(at, pitch + 12, 0.24 * length, { volume: 0.045, room: 0.5, echo: 0.3, pan: 0.25 }, 2, band.hook);
    }
    if (isOn && step === 14 && bar % 2) band.drop(at, 83 + lift, { volume: 0.12, pan: 0.5, echo: 0.4 });
  },
  end(band, at, lift) {
    arrive(band, at, 0.55);
    band.sub(at, 47 + lift, 1.6, 0.4);
    band.pad(at, [59, 63, 66, 70, 73].map((pitch) => pitch + lift), 3.2, { volume: 0.08, room: 0.9 }, 3000, 0.03, band.out);
    [71, 75, 78, 83, 87, 90].forEach((pitch, i) => band.bell(at + i * 0.09, pitch + lift, 1.8, { volume: 0.09, room: 0.8, echo: 0.4, pan: i / 3 - 0.8 }, 2, band.out));
    band.chop(at + 0.05, 78 + lift, 0.9, { volume: 0.22, room: 0.8, echo: 0.4 }, ['oo', 'ah'], 1.15, band.out);
  },
};

export const TRACKS: Track[] = [sugarCube, coconutCorners, bubblegumTurbo, twoStepTwist, jerseyFlip, rooftopSlice];
