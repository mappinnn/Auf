import { range, repeat } from '../notation';
import type { TideSong } from '../song';
import { layer } from '../sounds/basics';
import { crackSnare, crispHat, hardKick, kick } from '../sounds/drums';
import { bendingLead, blast, breath, glass, odd, riser, saws, voice } from '../sounds/synths';
import { clock, every, talk, type Riff } from './riffs';

const TUNE = 'C5/3 C5/3 Db5/2 C5/4 Ab4/4 | Gb4/3 Ab4/3 Gb4/2 F4/8 | C5/3 C5/3 Db5/2 Eb5/4 C5/4 | Db5/3 C5/3 Gb4/2 F4/8';
const CHORDS = 'F3+Ab3+C4/16 | Gb3+Bb3+Db4/8 F3+Ab3+C4/8 | F3+Ab3+C4/16 | Gb3+Bb3+Db4/8 F3+Ab3+C4/8';
const ROOT = 41;
const MURMUR: Riff = [[0, 3, 0, 'oa'], [4, 1.6, 0, 'ae'], [6, 1.6, 3, 'ei'], [10, 1.6, 0, 'oa'], [12, 3.6, 1, 'aie', 3]];
const ANSWER: Riff = [[0, 3, 0, 'oa'], [4, 1.6, 0, 'ae'], [6, 1.6, 7, 'ie'], [10, 1.6, 10, 'ia'], [12, 1.6, 8, 'ea'], [14, 1.6, 1, 'ou']];
const GROWL: Riff = [[0, 3.6, 0, 'ai', 4], [4, 1.6, 3, 'ae'], [6, 1.6, 0, 'ea'], [10, 1.6, 0, 'ua'], [12, 3.6, 1, 'uai', 6]];
const STUTTER: Riff = [[0, 1.6, 0, 'oa'], [2, 1.6, 0, 'ae'], [4, 3.2, 5, 'aei', 3], [8, 1.6, 8, 'ia'], [10, 1.6, 7, 'ea'], [12, 1.6, 3, 'oa'], [14, 1.6, 1, 'ue']];

/** Slow, dark and heavy, in F: a synth that talks, a tune of glass, and somebody who breathes in the dark. */
export const blindfold: TideSong = {
  id: 'blindfold',
  name: 'Blindfold',
  bpm: 102,
  seed: 101,
  gain: -17.5,
  drive: 1.5,
  parts: { intro: [0, 8], groove: [8, 12], drop: [12, 16], quiet: [16, 20], last: [20, 28], end: [28, 29] },
  theme: [12, 16],
  turn: { channel: 'glass', make: (key) => layer(glass(key, 0.3, { ratio: 3.01, depth: 2.4, decay: 4 }), saws([key], 0.1, { pluck: 11, bright: 4200, dull: 400 }), 0.55, 0.8) },
  channels: {
    kick: { gain: 3 },
    snare: { gain: 5.5, rooms: { plate: 0.14 } },
    hat: { gain: 8, pan: 0.2 },
    tick: { gain: 11, pan: -0.45, rooms: { plate: 0.2 } },
    odd: { gain: 1.5, echo: { sixteenths: 3, back: 0.4, gain: 0.35 }, rooms: { hall: 0.15 } },
    bass: { gain: 7.5, duck: { under: 'kick', depth: 0.7, seconds: 0.2 } },
    sub: { gain: 1, duck: { under: 'kick', depth: 0.85, seconds: 0.2 } },
    glass: { gain: 4.5, isTune: true, echo: { sixteenths: 3, back: 0.45, gain: 0.3 }, rooms: { hall: 0.3 }, duck: { under: 'kick', depth: 0.4, seconds: 0.22 }, cut: [[0, 900], [4, 9000]] },
    lead: { gain: -0.5, isTune: true, echo: { sixteenths: 3, back: 0.35, gain: 0.22 }, rooms: { plate: 0.2 }, duck: { under: 'kick', depth: 0.4, seconds: 0.2 } },
    pad: { gain: 2, rooms: { hall: 0.4 }, duck: { under: 'kick', depth: 0.6, seconds: 0.35 }, cut: [[0, 300], [8, 2600], [16, 500], [20, 3000]] },
    voice: { gain: 0, pan: 0.1, echo: { sixteenths: 3, back: 0.45, gain: 0.35 }, rooms: { plate: 0.25 } },
    breath: { gain: 3, isAbove: true },
    heart: { gain: 3, rooms: { hall: 0.08 } },
    boom: { gain: 2.5, rooms: { hall: 0.2 } },
    rise: { gain: 0.5, rooms: { plate: 0.15 } },
  },
  write(s) {
    const [kicks, snares] = [s.pool(1, () => hardKick({ deep: 46, long: 0.26, drive: 3.5 })), s.pool(2, () => crackSnare({ tune: 175, long: 0.2 }))];
    const [hats, open, hearts] = [s.pool(4, () => crispHat()), s.pool(2, () => crispHat({ long: 0.14 })), s.pool(2, () => kick({ deep: 42, long: 0.3, click: 0.03 }))];
    const ticks = clock(s);
    const tune = (from: number, text: string, { up = 0, volume = 1 } = {}) =>
      s.notes('glass', from, text, (keys, long, note) => layer(glass(keys[0], Math.min(long, 0.4), { ratio: 3.01, depth: 2.4, decay: 4 }), saws(keys, 0.1, { pluck: 11, bright: 4200, dull: 400 }), 0.55, note.volume), { up, volume });
    const pad = (from: number, text: string) => s.notes('pad', from, text, (keys, long, { volume }) => saws(keys, long, { volume, attack: 0.3, tail: 0.4, bright: 2800, detune: 0.2 }));
    const say = (from: number, riffs: Riff[], drive?: number) => riffs.forEach((riff, i) => talk(s, from + i, ROOT, riff, { drive }));
    const drums = (bars: number[], isBusy: boolean) => {
      s.beat('kick', bars, 'X......xX.......', kicks);
      s.beat('snare', bars, '....X.......X...', snares);
      s.beat('hat', bars, isBusy ? 'xoxoxoXoxoxoxoXo' : 'x.x.x.x.x.x.x.x.', hats);
      s.beat('hat', bars, '..........x.....', open);
    };
    const strange = (bars: number[]) => {
      for (const bar of bars) for (const step of [7, 11, 13]) s.put('odd', bar, step, () => odd((['drip', 'ping', 'zap'] as const)[(bar + step) % 3]), { pan: ((bar * 7 + step * 3) % 9) / 6 - 0.7, volume: 0.8 });
    };
    const breathe = (bar: number, step: number, seconds: number, pan: number, isOut = false) => s.put('breath', bar, step, () => breath(seconds, isOut), { pan });

    // In the dark
    s.put('boom', 0, 0, () => blast(29, 3.2));
    tune(0, repeat(TUNE, 2));
    s.beat('heart', range(0, 4), 'X..o............', hearts);
    for (const bar of range(2, 8)) ticks(bar, every(4));
    breathe(1, 10, 0.9, -0.5);
    breathe(3, 10, 0.9, 0.5);

    // It comes closer
    pad(4, CHORDS);
    s.beat('heart', range(4, 7), 'X..o....X..o....', hearts);
    s.beat('hat', range(4, 7), 'x.x.x.x.x.x.x.x.', hats);
    s.notes('voice', 5, 'r/8 C4/6 r/2', ([key], long) => voice(key, long, { word: 'oa', bend: -1 }));
    s.sweep('rise', 6, 0, 28, (long, share) => riser(53, long, { share }));
    s.roll('snare', 7, [0, 12], snares, { every: (step) => (step < 8 ? 2 : 1), start: 0.15, end: 0.7 });
    s.trick('gone', 7, 12, 4);
    s.put('breath', 7, 12, (long) => breath(long(4)), { volume: 1.5 });

    // It talks
    s.put('boom', 8, 0, () => blast(29, 2));
    say(8, [MURMUR, ANSWER, MURMUR, ANSWER, MURMUR, ANSWER, MURMUR, STUTTER]);
    drums(range(8, 16), false);
    strange(range(8, 15));
    tune(12, TUNE, { volume: 0.9 });
    s.roll('snare', 11, [14, 16], snares, { every: 0.5, start: 0.3, end: 0.6 });
    s.trick('hang', 11, 12, 2, 0.5);
    s.trick('stop', 15, 10, 6);

    // Hold still
    s.put('boom', 16, 0, () => blast(30, 3));
    tune(16, 'C5/6 C5/6 Db5/4 | C5/8 Ab4/8 | Gb4/6 Ab4/6 Gb4/4 | F4/10 r/6', { up: 12 });
    pad(16, 'F3+Gb3+C4/16 | F3+Gb3+C4/16 | Gb3+A3+C4+Eb4/16 | Gb3+A3+C4+Eb4/10 r/6');
    s.beat('heart', [16, 17], 'X..o....X..o....', hearts);
    s.beat('heart', 18, 'X..oX..oX..oX..o', hearts);
    s.beat('heart', 19, 'X.oX.oX.oX......', hearts);
    ticks(16, every(4));
    ticks(17, every(4));
    ticks(18, every(2));
    ticks(19, every(1, 10));
    breathe(16, 8, 0.8, 0.6);
    breathe(17, 8, 0.9, -0.6, true);
    s.sweep('rise', 18, 0, 26, (long, share) => riser(53, long, { up: 25, share }));
    s.trick('gone', 19, 10, 6);
    s.put('breath', 19, 11, (long) => breath(long(5)), { volume: 1.6 });

    // It sees you
    s.put('boom', 20, 0, () => blast(29, 2));
    say(20, [GROWL, STUTTER, GROWL, ANSWER, GROWL, STUTTER, GROWL, STUTTER], 6.5);
    drums(range(20, 28), true);
    s.beat('kick', [21, 23, 25, 27], '..x...x.........', kicks);
    strange(range(20, 28));
    s.line('lead', 20, repeat(TUNE, 2), (notes, long) => bendingLead(notes, long, { drive: 1.4 }), { gap: 0.8 });
    tune(24, TUNE, { up: 12 });
    pad(20, repeat(CHORDS, 2));
    for (const bar of [21, 23, 25, 27]) s.notes('voice', bar, 'r/8 C5/1 C5/1 r/2 Ab4/2 F4/2', ([key], long) => voice(key, long, { word: 'ea', hard: 0.5 }));
    s.trick('hang', 23, 12, 4);

    // Gone
    s.put('boom', 28, 0, () => blast(29, 3.2));
    s.put('kick', 28, 0, kicks());
    tune(28, 'r/4 C5/3 C5/3 Db5/2 C5/4');
    s.put('breath', 28, 14, () => breath(0.9, true));
  },
};
