import { range } from '../notation';
import type { TideSong } from '../song';
import { layer, struck, turned, type LineNote } from '../sounds/basics';
import { cello, flute, violins } from '../sounds/bows';
import { clappers, crackSnare, crash, crispHat, hardKick, impact, pon, swell, tom } from '../sounds/drums';
import { rain } from '../sounds/places';
import { choir } from '../sounds/players';
import { harp, shamisen } from '../sounds/plucked';
import { hero, reese, riser, saws, sub, warm } from '../sounds/synths';
import { BREATH, shout } from '../sounds/voices';
import { barIn, belowOf, chordIn, FORM, grownIn, isBrink, isDip, isGrown, isHigh, isHole, isRising, moved, rollUp, towards, type Chord, type Chords } from './form';
import { calmIn, climb, isBackbeat, one, restOf, ringOf, steps } from './turns';

/** Eight bars of a dance, and four in which the whole procession starts to run. */
const VERSE = 'E5/3 F5/1 E5/2 C5/2 B4/4 A4/2 B4/2 | A4/3 B4/1 C5/2 B4/2 A4/4 E5/4 | F5/3 E5/1 C5/2 A4/2 C5/4 E5/2 F5/2 | E5/2 C5/2 B4/2 A4/2 B4/8 | A5/3 B5/1 A5/2 F5/2 D5/4 F5/2 A5/2 | E5/3 F5/1 E5/2 C5/2 A4/4 C5/2 E5/2 | F5/3 E5/1 F5/2 A5/2 C6/4 B5/2 A5/2 | B5/3 C6/1 B5/2 G#5/2 E5/2 F5/2 G#5/2 B5/2 | D5/3 E5/1 F5/2 A5/2 D6/4 C6/2 A5/2 | C6/3 B5/1 A5/2 E5/2 A5/4 C6/4 | D6/3 C6/1 Bb5/2 F5/2 Bb5/4 D6/4 | E6/2 D6/2 B5/2 G#5/2 B5/4 E6/4';
const CHORUS = 'E6/3 F6/1 E6/2 C6/2 A5/4 C6/4 | B5/3 C6/1 B5/2 A5/2 E5/4 B5/4 | C6/3 E6/1 C6/2 B5/2 A5/4 E6/4 | E6/6 F6/2 E6/2 C6/2 B5/4 | E6/3 F6/1 E6/2 C6/2 A5/4 C6/4 | A5/2 B5/2 C6/2 E6/2 F6/4 E6/4 | F6/3 E6/1 D6/2 Bb5/2 F5/4 Bb5/4 | B5/4 C6/4 B5/4 G#5/4';
/** The second time, the sun wins against the rain for a moment. */
const HIGHER = 'E6/3 F6/1 E6/2 C6/2 A5/4 C6/4 | D6/3 E6/1 D6/2 B5/2 G5/4 D6/4 | E6/3 G6/1 E6/2 B5/2 G5/4 B5/4 | C6/6 B5/2 A5/4 E6/4 | F6/3 G6/1 F6/2 D6/2 A5/4 D6/4 | E6/2 D6/2 C6/2 E6/2 A6/4 E6/4 | F6/3 E6/1 D6/2 Bb5/2 F5/4 D6/4 | E6/4 D6/4 B5/4 G#5/4';
/** Lanterns between the trees. Whoever watches them must not be seen. */
const ALONE = 'A5/8 F5/8 | E5/8 C5/8 | D5/8 F5/8 | C5/4 A5/4 G5/8';
const CALM = 'Bb5/8 G5/8 | A5/8 F5/8 | D5/4 F5/4 Bb5/8 | A#5/8 C#6/8';
const BELOW = 'C4/8 F3/8 | B3/8 E4/8 | C4/8 E4/8 | B3/16 | A3/8 C4/8 | E4/8 C4/8 | D4/8 F4/8 | E4/8 D4/8';
const BELOW_HIGHER = 'A3/8 C4/8 | B3/8 D4/8 | G4/8 B3/8 | A3/8 E4/8 | D4/8 F4/8 | E4/8 C4/8 | D4/8 F4/8 | G#3/8 E4/8';
/** Two fiddles between the tune and the cello. */
const ABOVE = 'C5/8 F5/8 | B4/16 | G4/8 E5/8 | E5/8 C5/8 | A4/16 | C5/8 E5/8 | D5/8 Bb4/8 | G#4/8 D5/8';

const [E5, Am, F, Dm, E7, Bb, Fs7, G, Em, AmC, Gm]: Chord[] = [[28, [59, 64, 71]], [33, [57, 60, 64]], [29, [57, 60, 65]], [26, [57, 62, 65]], [28, [56, 62, 64]], [34, [58, 62, 65]], [30, [58, 61, 64]], [31, [59, 62, 67]], [28, [59, 64, 67]], [36, [57, 60, 64]], [31, [58, 62, 67]]];
const SUN = [F, G, Em, Am, Dm, AmC, Bb, E7].map((chord) => [chord]);
const CHORDS: Chords = {
  groove: [E5, Am, F, E5, Dm, Am, F, E7, Dm, Am, Bb, E7].map((chord) => [chord]),
  drop: [...[F, E5, Am, E5, F, Am, Bb, E7].map((chord) => [chord]), ...SUN],
  quiet: [Dm, Am, Bb, F, Gm, Dm, Bb, Fs7].map((chord) => [chord]),
  last: SUN.map(([chord]) => [moved(chord, 2)]),
};

/** Rain while the sun shines: somewhere in the woods, the foxes are getting married. A shamisen, a flute, and very fast drums. */
export const foxwedding: TideSong = {
  id: 'foxwedding',
  name: 'Fox Wedding',
  bpm: 176,
  seed: 431,
  gain: -20.6,
  drive: 0.3,
  parts: FORM,
  channels: {
    sham: { gain: 4.5, isTune: true, pan: -0.1, rooms: { room: 0.22, plate: 0.1 } },
    flute: { gain: 2, isTune: true, rooms: { hall: 0.32 }, echo: { sixteenths: 3, back: 0.47, gain: 0.16 } },
    shadow: { gain: -1, pan: 0.2, rooms: { hall: 0.25 } },
    fiddle: { gain: 4.5, pan: 0.3, rooms: { hall: 0.4 } },
    cello: { gain: 0, pan: -0.3, rooms: { hall: 0.35 } },
    strum: { gain: 0.5, pan: -0.35, rooms: { room: 0.25 } },
    koto: { gain: 3, pan: 0.35, rooms: { hall: 0.4 }, echo: { sixteenths: 3, back: 0.47, gain: 0.22 } },
    woods: { gain: 10 },
    haze: { gain: 3.5, rooms: { hall: 0.45 }, duck: { under: 'kick', depth: 1.8, seconds: 0.3 }, cut: [[4, 700], [12, 1500], [16, 8000], [31.9, 14000], [32, 800], [38, 2600], [40, 14000]] },
    far: { gain: 3, rooms: { hall: 0.4 } },
    people: { gain: 1, rooms: { club: 0.25, plate: 0.12 } },
    pon: { gain: -1, pan: 0.4, rooms: { hall: 0.3 } },
    wood: { gain: 0, rooms: { hall: 0.35 } },
    low: { gain: -1, duck: { under: 'kick', depth: 1.3, seconds: 0.24 } },
    sub: { gain: -2 },
    boom: { gain: 1, rooms: { canyon: 0.2 } },
    taiko: { gain: 2, rooms: { hall: 0.2 } },
    kick: { gain: 2 },
    snare: { gain: 1.5, rooms: { club: 0.16 } },
    hat: { gain: 3, pan: 0.25 },
    crash: { gain: -2, rooms: { hall: 0.2 } },
    riser: { gain: 0 },
  },
  write(s) {
    const pick = ([key]: number[], long: number) => shamisen(key, Math.min(long, 0.6));
    s.sweep('woods', 0, 0, 51 * 16, (long) => rain(long));
    // Two pieces of wood, faster and faster. Then everybody shouts, and it begins.
    for (const step of [0, 5, 9, 12, 14, 15]) s.put('wood', 0, step, clappers, { volume: 0.5 + step / 30 });
    s.put('taiko', 0, 0, () => tom(31, 0.7), { volume: 0.8 });
    s.put('haze', 0, 0, (long) => warm([45, 52, 57], long(31), { from: 260, to: 900, attack: 0.8 }), { volume: 0.7 });
    s.put('people', 1, 0, () => shout('yo', 57, 64, 0.95, 5), { volume: 0.9 });
    s.put('people', 1, 11, () => shout('ha', 66, 62, 0.2, 5));
    s.put('taiko', 1, 12, () => tom(33, 0.6));
    s.put('wood', 1, 12, clappers);
    s.notes('sham', 2, 'E5/3 F5/1 E5/2 C5/2 B4/4 A4/2 B4/2 | A5/2 B5/2 C6/2 B5/2 A5/1 F5/1 E5/1 C5/1 B4/1 A4/1 F4/1 E4/1', pick);
    for (const [bar, step] of [[2, 0], [2, 3], [2, 6], [2, 10], [3, 0], [3, 3], [3, 6]]) s.put('taiko', bar, step, () => tom(step % 6 ? 38 : 33, 0.4), { volume: 0.8, pan: step % 6 ? 0.3 : -0.2 });
    s.roll('taiko', 3, [8, 16], s.pool(3, () => tom(40, 0.24)), { every: 1, start: 0.3, end: 0.9 });
    for (const step of [0, 8]) s.put('low', 2, step, (long) => reese(28, long(7.5), { from: 300, to: 1100 }), { volume: 0.7 });
    s.sweep('riser', 2, 0, 32, (long, share) => riser(40, long, { up: 12, share }), { volume: 0.7 });

    const wind = (notes: LineNote[], seconds: number) => layer(flute(notes, seconds), hero(notes, seconds, { bright: 4800, over: 0.2, under: 0.3 }), 0.42);
    const under = (notes: LineNote[], seconds: number) => hero(notes.map((note) => ({ ...note, key: note.key - 12 })), seconds, { bright: 3800, over: 0.2, under: 0.1 });
    const low = (notes: LineNote[], seconds: number) => cello(notes, seconds, { from: -0.6 });
    const fiddles = (notes: LineNote[], seconds: number) => violins(notes, seconds, { players: 2, from: -0.9, bright: 0.8 });
    s.notes('sham', 4, VERSE, pick);
    s.notes('shadow', 4, VERSE, ([key], long) => shamisen(key - 12, Math.min(long, 0.5), { slap: 0.5 }), { volume: 0.5 });
    // From the other side of the valley, a flute answers.
    s.line('koto', 6, 'r/8 C6/4 A5/4 | r/8 G#5/8 | r/8 A5/4 D6/4 | r/8 E6/8', (notes, seconds) => flute(notes, seconds, { air: 1.3 }), { volume: 0.7 });
    s.line('cello', 8, 'D4/8 F4/8 | C4/8 E4/8 | A3/8 F3/8 | B3/8 D4/8 | F4/8 D4/8 | C4/8 E4/8 | D4/8 F4/8 | E4/8 G#3/4 r/4', low, { volume: 0.8 });
    const chorus = (from: number, text: string, below: string, up = 0) => {
      s.notes('sham', from, text, pick, { up });
      s.line('flute', from, text, wind, { up });
      s.line('shadow', from, text, under, { up });
      s.line('cello', from, below, low, { up });
    };
    chorus(16, CHORUS, BELOW);
    chorus(24, HIGHER, BELOW_HIGHER);
    chorus(40, HIGHER, BELOW_HIGHER, 2);
    s.line('fiddle', 24, ABOVE, fiddles);
    s.line('fiddle', 40, ABOVE, fiddles, { up: 2 });
    s.line('flute', 32, `${ALONE} | ${CALM}`, (notes, seconds) => flute(notes, seconds, { air: 1.4 }));
    s.line('cello', 32, 'F3/8 A3/8 | C4/8 A3/8 | F3/8 Bb3/8 | A3/8 C4/8 | G3/8 Bb3/8 | D4/8 A3/8 | Bb3/8 D4/8 | C#4/8 r/8', low, { volume: 0.9 });
    s.line('fiddle', 36, 'D5/8 Bb4/8 | F5/8 D5/8 | F5/8 D5/8 | E5/8 r/8', fiddles, { volume: 0.7 });
    for (const [bar, key] of [[7, 76], [11, 80], [35, 81]]) s.put('far', bar, 8, (long) => turned(harp(key, long(8)), long(8)), { volume: 0.6 });
    for (const bar of [4, 16, 20, 24, 28, 32, 40, 44]) s.put('crash', bar, 0, () => crash(0.8));
    for (const bar of [23, 39]) s.put('crash', bar, 4, (long) => swell(long(10)), { volume: 1.2 });
    s.sweep('riser', 38, 0, 32, (long, share) => riser(42, long, { up: 12, share }));

    // The end belongs to the wood and the rain again.
    for (const [bass, step] of [[36, 0], [36, 8]]) {
      s.put('low', 48, step, (long) => reese(bass, long(7.6), { from: 1500, to: 400, drive: 3 }));
      s.put('sub', 48, step, (long) => sub(bass, long(7.6)));
      s.put('taiko', 48, step, () => tom(33, 0.5));
    }
    s.beat('kick', 48, 'x.........x.....', s.pool(1, () => hardKick({ long: 0.24, drive: 3 })));
    s.beat('snare', 48, '....x.......x.xx', s.pool(3, () => crackSnare()));
    s.line('flute', 48, 'E6/3 G6/1 E6/2 C6/2 G5/4 C6/4 | B5/4 r/12 | r/16', wind);
    s.line('cello', 48, 'G3/8 E4/8 | B3/4 r/12 | r/16', low);
    s.notes('strum', 48, 'C5/2 E5/2 G5/2 C6/2 C5/2 E5/2 G5/2 C6/2 | B4+F#5+B5/4 r/12 | r/16', (keys, long) => keys.map((key) => shamisen(key, long)).reduce((sum, next) => (next.forEach((x, i) => (sum[i] += x * 0.6)), sum)), { volume: 1.6 });
    s.put('low', 49, 0, (long) => reese(35, long(4), { from: 1800, to: 300, drive: 3 }));
    s.put('taiko', 49, 0, () => tom(31, 0.7));
    s.put('boom', 49, 0, () => impact(1.8), { volume: 0.7 });
    s.put('people', 49, 4, () => shout('yo', 59, 66, 0.55, 5), { volume: 0.9 });
    s.put('people', 49, 11, () => shout('ha', 66, 62, 0.22, 5));
    s.put('taiko', 49, 12, () => tom(33, 0.7));
    s.put('wood', 49, 12, clappers);
    s.put('wood', 50, 8, clappers, { volume: 0.5 });
  },
  scale: [4, 5, 9, 11, 0],
  leap: 1,
  open: 1.3,
  /** Every turn hits a string and a drum at once. In a trigger, everybody shouts along. */
  arrange(band) {
    /** The dance is quieter than the feast. */
    const DANCE = 0.8;
    const kicks = band.takes('kick', 1, () => hardKick({ long: 0.24, drive: 3 }));
    const snares = band.takes('snare', 3, () => crackSnare({ tune: 192, long: 0.16 }));
    const hats = band.takes('hat', 4, () => crispHat({ long: 0.03 }));
    const deep = (low: number) => (low < 29 ? low + 12 : low);
    return {
      back({ bar, part }) {
        const [[low, keys]] = barIn(CHORDS, bar, part);
        const isBig = isHigh(part);
        const isFull = isGrown(bar);
        const grown = grownIn(bar, part);
        band.keep(['sham', 'flute'], part === 'quiet' ? 0.7 : isBig ? 0.68 : 0.66);
        band.keep(['riser', 'far'], 1);
        band.keep('shadow', isBig ? 0.68 : 0.9);
        band.keep('koto', part === 'groove' ? 0.8 : 1);
        band.keep('cello', isHole(bar) ? 0 : isBig ? 0.72 : 0.75);
        band.keep('fiddle', isBig ? 0.58 : 0.6);
        band.keep('woods', isBig ? 0.4 : part === 'quiet' ? 1.1 : 0.8);
        band.keep('crash', 0.4);
        const until = isBrink(bar) ? 12 : 16;
        // The drummers and the crowd are alone.
        if (isHole(bar)) {
          steps('x..x..x.x..xx.x.', (step) => band.put('taiko', step, `war ${step % 3 > 0}`, () => tom(step % 3 ? 38 : 33, 0.3), { volume: 0.4, pan: step % 3 ? 0.35 : -0.3 }));
          for (const [step, word] of [[4, 'ho'], [12, 'yo']] as [number, string][]) band.put('people', step, `all ${word}`, () => shout(word, 57, 62, 0.25, 6), { volume: 0.8, late: -BREATH });
          return;
        }
        // Mist between the trees. It opens when the sun comes out.
        band.note('haze', 0, until - 0.4, `mist ${low} ${keys} ${isBig}`, (seconds) => warm(isBig ? [...keys, keys[0] + 12] : [keys[0] - 12, ...keys], seconds, isBig ? { from: 1200, to: 3200, attack: 0.04 } : { from: 380, to: 1000 }), { volume: isBig ? 0.55 : part === 'quiet' ? 0.6 : 0.42 + grown * 0.2 });
        band.note('sub', 0, until - 0.4, `ground ${low}`, (seconds) => sub(deep(low), seconds), { volume: part === 'quiet' ? 0.36 : 0.4 });
        if (part === 'quiet') {
          // A procession, far away: the drum, the bell, the feet. And drops from the leaves.
          for (const [step, i] of [[0, 0], [3, 1], [6, 2], [8, 3], [11, 2], [14, 1]]) if (step < until) band.note('koto', step, 4, `koto ${[...keys, keys[0] + 12][i]}`, (seconds) => harp([...keys, keys[0] + 12][i] + 12, seconds), { volume: 0.42 + grown * 0.15 });
          band.note('far', 0, until - 0.4, `they ${keys[1]}`, (seconds) => choir([keys[0], keys[1]], seconds, { players: 3, attack: 0.25, vowel: 'oo' }), { volume: 0.34 + grown * 0.2 });
          for (const step of bar % 2 ? [6, 14, 15] : [6]) if (step < until) band.put('pon', step, 'pon', () => pon(62), { volume: 0.6 });
          if (bar < 38) for (const step of [0, 6, 8]) band.put('far', step, 'march', () => tom(31, 0.6), { volume: step === 6 ? 0.36 : 0.6 });
          return rollUp(bar, (step, volume) => band.put('taiko', step, 'build', () => tom(40, 0.24), { volume }));
        }
        const wide = isBig ? (isFull ? 1900 : 1500) : 700 + grown * 500;
        band.note('low', 0, until - 0.4, `ground ${low} ${Math.round(wide / 200)}`, (seconds) => reese(deep(low), seconds, { from: 240, to: wide, turns: isBig ? 4 : 2, drive: 3 }), { volume: isBig ? (isFull ? 0.55 : 0.45) : 0.2 });
        if (!isBrink(bar) && isBig) { const next = towards(CHORDS, bar, part); band.note('low', 14, 1.8, `next ${next}`, (seconds) => reese(deep(next), seconds, { from: 1500, to: 400, drive: 3 }), { volume: 0.4 }); }
        // The second chorus: people hold a chord, and another shamisen never rests.
        if (isFull) band.note('far', 0, 15.6, `they ${keys[1]} loud`, (seconds) => choir([keys[1], keys[2]], seconds, { players: 3, attack: 0.08 }), { volume: 0.42 });
        if (isBig) range(0, 16).forEach((step) => {
          if (!isFull && step % 4 !== 2) return;
          const key = keys[[0, 1, 2, 1][Math.floor(step / 4)]] + (step % 4 === 3 ? 12 : 0);
          band.note('strum', step, 1, `strum ${key}`, (seconds) => shamisen(key, seconds, { slap: 0.7 }), { volume: [0.3, 0.17, 0.24, 0.2][step % 4], pan: isFull && step % 2 ? 0.8 : 0 });
        });
        // For one bar, the drummers are alone with the crowd.
        if (isDip(bar)) {
          steps('x.xxx.xxx.xxxxxx', (step) => band.put('taiko', step, `war ${step % 3 > 0}`, () => tom(step % 3 ? 38 : 33, 0.3), { volume: 0.22 + step / 60, pan: step % 3 ? 0.35 : -0.3 }));
          for (const [step, word] of [[4, 'ho'], [12, 'yo']] as [number, string][]) band.put('people', step, `all ${word}`, () => shout(word, 57, 62, 0.25, 6), { volume: 0.8, late: -BREATH });
          return;
        }
        const drums = isBig ? 1 : isRising(bar) ? 0.5 : 0.62;
        steps(isRising(bar) ? 'x.......x.......' : bar % 4 === 3 ? 'x.....x...x..x..' : 'x.........x.....', (step) => step < until && kicks('kick', step, { volume: 0.4 * drums }));
        if (isRising(bar)) steps(bar > 13 ? '....x..o.o..x.oo' : '....x.......x..o', (step, volume) => step < until && snares('snare', step, { volume: volume * (0.2 + (bar - 12) * 0.04) }));
        else steps(bar % 8 === 7 ? '....x..o.o.oxoxx' : bar % 2 ? '....x.oo.o..x..o' : '....x..o.oo.x..o', (step, volume) => snares('snare', step, { volume: (step % 8 === 4 ? 0.38 : volume * 0.26) * drums }));
        range(0, until).forEach((step) => hats('hat', step, { volume: [0.62, 0.24, 0.45, 0.3][step % 4] * drums }));
        // Before the chorus, more drums join in with every bar.
        steps(isRising(bar) ? ['x..x..x.x..x..x.', 'x..x..x.x..xx.x.', 'x.xx.xx.x.xx.xxx', 'xxxxxxxxxxxx....'][bar - 12] : bar % 2 ? 'x..x..x.x..xxxxx' : 'x..x..x.x..x..x.', (step) => step < until && band.put('taiko', step, `war ${step % 3 > 0}`, () => tom(step % 3 ? 38 : 33, 0.3), { volume: (step ? 0.15 : 0.24) * (isRising(bar) ? 1.2 + (bar - 12) * 0.3 : isBig ? 1 : 0.75), pan: step % 3 ? 0.35 : -0.3 }));
        if (isBrink(bar)) for (const step of [12, 14]) band.put('wood', step, 'wood', clappers, { volume: 0.7 });
        // Somebody at the side cheers them on.
        else if (bar % 2) band.put('people', bar % 4 === 1 ? 14 : 12, `call ${bar % 4}`, () => (bar % 4 === 1 ? shout('ha', 64, 62, 0.13) : shout('yo', 57, 62, 0.3)), { volume: isBig ? 0.55 : 0.4, late: -BREATH, pan: bar % 4 === 1 ? 0.5 : -0.5 });
      },
      turn(spot, bar) {
        const { step, trigger, isLast, key } = spot;
        const { part } = bar;
        const [low, keys] = chordIn(barIn(CHORDS, bar.bar, part), step);
        const calm = part === 'groove' ? DANCE : calmIn(bar, 0.68);
        const [ring, rest] = [ringOf(spot, bar), restOf(band, bar.bar, spot)];
        const isQuick = trigger !== null && !isLast;
        const isBig = isHigh(part);
        const tone = trigger === null ? key : climb(keys, trigger, isLast);
        band.keep('crash', 1);
        band.note('sham', step, Math.min(ring, 5), `hit ${tone}`, (seconds) => layer(layer(shamisen(tone, seconds, { slap: 0.65 }), shamisen(tone - 12, seconds, { slap: 0.6 }), 0.5), saws([tone], seconds, { bright: 4200, dull: 900, pluck: 9, tail: 0.05 }), 0.5), { volume: calm * 1.4 });
        if (part !== 'groove') band.note('flute', step, rest, `blow ${tone} ${isBig ? belowOf(tone, keys) : 0}`, (seconds) => struck((isBig ? layer(layer(flute(one(tone, seconds), seconds + 0.07), hero(one(tone, seconds), seconds + 0.07, { bright: 6000, over: 0.3, under: 0.3 }), 0.55), hero(one(belowOf(tone, keys), seconds), seconds + 0.07, { bright: 4200 }), 0.24) : flute(one(tone, seconds), seconds + 0.07)), { to: 0.6, fall: 0.14 }), { volume: calm });
        band.note('sub', step, ring, `sub ${low}`, (seconds) => sub(deep(low), seconds), { volume: calm });
        if (part === 'quiet') {
          band.note('koto', step, Math.max(ring, 4), `pluck ${tone}`, (seconds) => harp(tone, seconds), { volume: 0.7 });
          band.put('pon', step, 'pon', () => pon(62));
          return void band.put('taiko', step, 'far', () => tom(33, 0.5), { volume: 0.55 });
        }
        band.note('low', step, Math.min(ring, 8), `blow ${low}`, (seconds) => struck(reese(deep(low), seconds, { from: 1900, to: 320, turns: 0.5, drive: 3.8 })), { volume: isBig ? 1 : 0.45 });
        // The chorus lands with its whole weight.
        if (spot === bar.spots[0] && (bar.bar === 16 || bar.bar === 40)) band.put('boom', step, 'boom', () => impact());
        if (isQuick) {
          band.put('people', step, `count ${trigger}`, () => shout('ho', 60 + trigger * 2, 58 + trigger * 2, 0.11), { volume: 0.8, late: -BREATH });
          band.put('taiko', step, `run ${trigger}`, () => tom(42 - trigger * 3, 0.3), { pan: (trigger - 1) * 0.5 });
          return void kicks('kick', step, { volume: 0.6 });
        }
        if (isLast) band.put('people', step, 'top', () => shout('ha', 67, 64, 0.22), { late: -BREATH });
        band.put('taiko', step, 'don', () => tom(33, 0.42), { volume: (isBackbeat(step) ? 0.55 : 1) * (isBig ? 1 : DANCE) });
        if (isBackbeat(step) || isLast) snares('snare', step, { volume: isBig ? 1 : 0.72 });
        else if (bar.hop === 8 && spot.free > 4.5) snares('snare', step + 4, { volume: 0.32 });
        kicks('kick', step, { volume: (isBackbeat(step) ? 0.6 : 1) * (isBig ? 1 : DANCE) });
      },
    };
  },
};
