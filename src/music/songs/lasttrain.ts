import { range } from '../notation';
import type { TideSong } from '../song';
import { layer, struck, type LineNote } from '../sounds/basics';
import { crossing } from '../sounds/bells';
import { cello, section, violins } from '../sounds/bows';
import { block, crackSnare, crash, impact, kick, shaker, swell, tom, wash } from '../sounds/drums';
import { grand } from '../sounds/keys';
import { rolling } from '../sounds/places';
import { pickBass } from '../sounds/plucked';
import { riser, sub, warm } from '../sounds/synths';
import { barIn, belowOf, chordIn, FORM, grownIn, isBrink, isDip, isGrown, isHigh, isHole, isRising, moved, towards, type Chord, type Chords } from './form';
import { calmIn, climb, isBackbeat, isSung, one, restOf, ringOf, steps } from './turns';

/** The bass walks down one step after the other, and the tune tries to hold on. In the last four bars, it finally climbs. */
const VERSE = 'A4/4 C#5/4 F#5/6 E5/2 | C#5/8 B4/4 G#4/4 | A4/4 C#5/4 E5/6 D5/2 | C#5/8 A4/8 | A4/4 E5/4 F#5/6 A5/2 | G#5/4 F#5/4 E5/8 | D5/4 E5/4 F#5/4 A5/4 | F#5/8 E#5/8 | D5/4 F#5/4 C#6/8 | B5/4 G#5/4 E6/8 | A5/4 C#6/4 F#6/8 | E#6/8 D6/4 B5/4';
/** The same leap three times, a little lower each time. */
const CHORUS = 'F#5/4 F#6/6 E6/2 C#6/4 | E6/6 D6/2 B5/8 | E5/4 E6/6 C#6/2 B5/4 | C#6/8 A5/8';
const FALL = 'D5/4 D6/6 C#6/2 A5/4 | B5/4 D6/4 C#6/4 G#5/4 | A5/4 G#5/4 F#5/4 C#6/4 | F#6/6 E6/2 C#6/8';
/** The second time, it doesn't fall any more. */
const HIGHER = 'F#5/4 F#6/6 E6/2 C#6/4 | E6/6 D6/2 B5/4 G#5/4 | E5/4 E6/6 G#6/2 E6/4 | C#6/4 E6/4 A5/8';
const REACH = 'D5/4 D6/6 F#6/2 E6/4 | D6/4 C#6/4 B5/4 E#5/4 | F#5/4 A5/4 C#6/4 F#6/4 | A6/6 G#6/2 F#6/4 C#6/4';
/** Nobody on the platform any more. Then the bell again. */
const ALONE = 'A5/8 F#5/8 | E5/8 C#5/8 | D5/4 F#5/4 C#6/8 | A5/4 G#5/4 C#5/8';
const CALM = 'D5/8 F#5/8 | E5/8 G#5/8 | F#5/8 A5/8 | G5/4 A#5/4 C#6/8';

/** The cello: it goes down whenever the violin goes up. */
const BELOW = 'F#4/8 E4/8 | D4/8 E4/8 | C#4/4 B3/4 G#3/8 | A3/8 C#4/8 | B3/8 D4/8 | B3/8 G#3/8 | C#4/8 A3/8 | F#3/8 A3/8';
const BELOW_HIGHER = BELOW.replace('C#4/4 B3/4 G#3/8', 'C#4/4 B3/4 C#4/8');
/** The other violins, over the second chorus. */
const ABOVE = 'A5/8 F#5/8 | G#5/8 B4/8 | C#5/8 E5/8 | A5/8 E5/8 | F#5/8 A5/8 | G#5/8 E#5/8 | C#5/8 E5/8 | A5/8 F#5/8';

const [Fsm, CsE, AE, Ds, Dj, ACs, Bm, Cs4, Cs7]: Chord[] = [[30, [57, 61, 66]], [29, [56, 61, 65]], [28, [57, 61, 64]], [27, [57, 61, 66]], [26, [57, 61, 66]], [25, [57, 61, 64]], [35, [57, 62, 66]], [37, [56, 61, 66]], [37, [56, 59, 65]]];
const [Dhigh, ED, Csm, FsE, DsSeven, FsA, Bm9]: Chord[] = [[38, [57, 61, 66]], [38, [56, 59, 64]], [37, [56, 59, 64]], [28, [57, 61, 66]], [39, [55, 61, 67]], [33, [57, 61, 66]], [35, [57, 61, 66]]];
const HIGH = [[Dhigh], [ED], [Csm], [Fsm], [Bm], [Cs7], [Fsm, FsE], [Ds]];
/** The second time, the bass climbs with the tune. */
const [EGs, AMaj, ACsHigh, DHome]: Chord[] = [[32, [56, 59, 64]], [33, [57, 61, 64]], [37, [57, 61, 64]], [38, [57, 62, 66]]];
const SECOND = [[Fsm], [EGs], [AMaj], [ACsHigh], [DHome], [Cs7], [Fsm, FsE], [Ds]];
const CHORDS: Chords = {
  groove: [[Fsm], [CsE], [AE], [Ds], [Dj], [ACs], [Bm], [Cs4, Cs7], [Bm9], [Csm], [FsA], [Cs7]],
  drop: [...HIGH, ...SECOND],
  quiet: [[FsA], [ACs], [Bm9], [Fsm], [Bm], [Csm], [Dhigh], [DsSeven]],
  last: SECOND.map((bar) => bar.map((chord) => moved(chord, 2))),
};
/** The left hand of the piano: root, fifth, and up to the tenth. */
const HAND = [0, 1, 2, 3, 2, 1, 2, 3];

const popKick = () => kick({ deep: 50, long: 0.24, click: 0.55, fall: 4 });

/** Two people on a platform, and only one of them gets on. A piano, a violin, a cello, and the wheels below. */
export const lasttrain: TideSong = {
  id: 'lasttrain',
  name: 'Last Train',
  bpm: 170,
  seed: 434,
  gain: -19.2,
  drive: 0.1,
  parts: FORM,
  channels: {
    piano: { gain: 4.5, isTune: true, rooms: { hall: 0.2 } },
    violin: { gain: 4, isTune: true, rooms: { hall: 0.34 } },
    shadow: { gain: 0, rooms: { hall: 0.25 } },
    hand: { gain: 1, rooms: { hall: 0.18 } },
    cello: { gain: -0.5, pan: -0.3, rooms: { hall: 0.34 } },
    strings: { gain: 2.5, rooms: { hall: 0.35 }, duck: { under: 'kick', depth: 1.8, seconds: 0.3 }, cut: [[4, 600], [12, 1600], [16, 7000], [31.9, 12000], [32, 900], [38, 3000], [40, 13000]] },
    haze: { gain: 3, rooms: { hall: 0.4 }, duck: { under: 'kick', depth: 1.8, seconds: 0.3 } },
    answer: { gain: 1.5, pan: 0.35, rooms: { hall: 0.45 } },
    bell: { gain: -6, pan: -0.5, rooms: { canyon: 0.35 } },
    wheels: { gain: 13 },
    rail: { gain: 11, rooms: { club: 0.25 } },
    bass: { gain: 1 },
    sub: { gain: -1.5 },
    boom: { gain: 1, rooms: { canyon: 0.2 } },
    kick: { gain: 3 },
    snare: { gain: 1, rooms: { hall: 0.16, room: 0.1 } },
    tom: { gain: 0, rooms: { hall: 0.25 } },
    hat: { gain: 3, pan: 0.25 },
    crash: { gain: -1, rooms: { hall: 0.25 } },
    riser: { gain: -2 },
  },
  write(s) {
    // The barrier goes down. Kan, kan, kan.
    range(0, 4).forEach((bar) => [0, 4, 8, 12].forEach((step, k) => s.put('bell', bar, step, () => crossing(k % 2 ? 81 : 85), { volume: 1 - bar * 0.22 })));
    // The train is always there, far away or right below.
    s.sweep('wheels', 0, 0, 51 * 16, (long, share) => rolling(long, share));
    const START: [Chord, string][] = [[Fsm, 'A5/6 C#6/2 F#6/8'], [CsE, 'E#6/4 C#6/4 G#5/8'], [AE, 'A5/6 C#6/2 E6/8'], [Ds, 'C#6/4 A5/4 F#5/4 A5/4']];
    START.forEach(([[low, keys], text], bar) => {
      s.notes('piano', bar, text, (key, long) => grand([...key, key[0] - 12], long * 1.4, { touch: 0.5 }));
      s.put('hand', bar, 0, (long) => grand([low, low + 12], long(15), { touch: 0.45 }));
      range(1, 8).forEach((k) => s.put('hand', bar, k * 2, (long) => grand([keys[[0, 1, 2][k % 3]]], long(4), { touch: 0.3 }), { volume: 0.45 }));
      if (bar > 1) s.beat('rail', bar, 'oo......oo......', s.pool(3, () => block(420, { long: 0.07 })), { volume: 0.4 + bar * 0.12 });
    });
    const low = (notes: LineNote[], seconds: number) => cello(notes, seconds);
    s.line('cello', 1, 'r/8 G#3/8 | A3/8 C#4/8 | F#4/4 E4/4 C#4/8', low, { volume: 0.8 });
    s.put('strings', 3, 0, (long) => section([57, 61, 66], long(15), { attack: 0.5, bright: 0.5 }), { volume: 0.8 });
    s.beat('kick', 3, 'x.....x...x.....', s.pool(1, popKick), { volume: 0.5 });

    const bow = (notes: LineNote[], seconds: number) => layer(violins(notes, seconds, { from: -0.15 }), violins(notes.map((note) => ({ ...note, key: note.key - 12 })), seconds, { players: 3, bright: 0.9, from: -0.1 }), 0.5);
    const octave = ([key]: number[], long: number) => grand([key, key - 12], long * 1.3, { touch: 0.6 });
    s.notes('piano', 4, VERSE, octave);
    // The cello holds what the bass leaves behind. Later it has something of its own to say.
    s.line('cello', 6, 'r/8 E4/8 | D#4/8 C#4/8 | D4/8 F#4/8 | E4/8 C#4/8 | B3/8 D4/8 | G#3/8 B3/8 | A3/4 B3/4 C#4/4 F#4/4 | E4/8 G#4/8 | F#4/4 E4/4 C#4/8 | D4/4 B3/4 r/8', low, { volume: 0.8 });
    s.line('answer', 8, 'r/8 A5/4 F#5/4 | B5/12 A5/4 | F#5/8 B5/8 | C#6/8 B5/8', (notes, seconds) => violins(notes, seconds, { from: -0.4 }), { volume: 0.8 });
    const chorus = (from: number, text: string, up = 0) => {
      s.line('violin', from, text, bow, { up });
      s.notes('shadow', from, text, octave, { up });
    };
    chorus(16, `${CHORUS} | ${FALL}`);
    chorus(24, `${HIGHER} | ${REACH}`);
    chorus(40, `${HIGHER} | ${REACH}`, 2);
    for (const [from, up] of [[16, 0], [24, 0], [40, 2]]) s.line('cello', from, from === 16 ? BELOW : BELOW_HIGHER, low, { up });
    for (const [from, up] of [[24, 0], [40, 2]]) s.line('answer', from, ABOVE, (notes, seconds) => violins(notes, seconds, { players: 3, bright: 0.7, from: 0 }), { up, volume: 0.75 });
    s.notes('piano', 32, `${ALONE} | ${CALM}`, octave);
    s.line('cello', 32, 'C#4/8 A3/8 | A3/4 B3/4 C#4/8 | F#4/8 D4/8 | C#4/12 B3/4 | D4/8 B3/8 | E4/8 C#4/8 | D4/8 F#4/8 | G4/8 r/8', low);
    s.line('answer', 37, 'r/8 B5/8 | C#6/16 | C#6/8 D#6/8', (notes, seconds) => violins(notes, seconds, { from: -0.4, bright: 0.7 }), { volume: 0.7 });
    for (const bar of [16, 20, 24, 28, 32, 40, 44]) s.put('crash', bar, 0, () => crash(0.7));
    for (const bar of [15, 23, 39]) s.put('crash', bar, 4, (long) => swell(long(12)), { volume: 1.1 });
    s.sweep('riser', 38, 0, 32, (long, share) => riser(39, long, { up: 12, share }));

    // It leaves. The last tone stays where it is.
    const [E, F]: Chord[] = [[28, [56, 59, 64]], [30, [58, 61, 66]]];
    for (const [[bass, keys], step] of [[E, 0], [F, 8]] as [Chord, number][]) {
      s.put('hand', 48, step, (long) => grand([bass, bass + 12, ...keys], long(9), { touch: 0.8 }), { volume: 1.2 });
      s.put('strings', 48, step, (long) => section(keys, long(7.8), { attack: 0.08 }));
      s.put('sub', 48, step, (long) => sub(bass, long(7.6)));
      s.put('kick', 48, step, popKick);
    }
    s.line('violin', 48, 'D#6/8 C#6/8 | B5/4 F#6/12 | r/16', bow);
    s.line('cello', 48, 'G#3/8 A#3/8 | B3/4 D#4/12 | r/16', low);
    s.put('hand', 49, 0, (long) => grand([28, 40, 56, 59, 63, 66], long(26), { touch: 0.7, tail: 1.2 }), { volume: 1.2 });
    s.put('strings', 49, 0, (long) => section([59, 63, 66], long(20), { attack: 0.1, tail: 1.6 }));
    s.put('sub', 49, 0, (long) => sub(28, long(20)));
    s.put('boom', 49, 0, () => impact(2), { volume: 0.7 });
    s.put('crash', 49, 0, () => crash(0.4));
    [[49, 4], [49, 8], [49, 12], [50, 0], [50, 4], [50, 8]].forEach(([bar, step], k) => s.put('bell', bar, step, () => crossing(k % 2 ? 80 : 83), { volume: 0.6 - k * 0.09 }));
  },
  scale: [6, 8, 9, 11, 1, 2, 4],
  leap: 2,
  open: 1.35,
  /** Every turn strikes the piano, and in the chorus the violin leans into it. A trigger runs up the keys. */
  arrange(band) {
    const kicks = band.takes('kick', 1, popKick);
    const snares = band.takes('snare', 3, () => crackSnare({ tune: 188, long: 0.15, claps: 0.25 }));
    const shakes = band.takes('shake', 4, () => shaker(0.045));
    const rides = band.takes('ride', 5, wash);
    const rails = band.takes('rail', 3, () => block(420, { long: 0.07 }));
    const deep = (low: number) => (low < 28 ? low + 12 : low);
    return {
      back({ bar, part }) {
        const own = barIn(CHORDS, bar, part);
        const isBig = isHigh(part);
        const isFull = isGrown(bar);
        const grown = grownIn(bar, part);
        band.keep(['piano', 'violin'], part === 'quiet' ? 0.95 : isBig ? 0.8 : 0.76);
        band.keep('riser', 1);
        band.keep('shadow', isBig ? 0.68 : 0.9);
        band.keep('cello', isHole(bar) ? 0 : isBig ? 0.75 : part === 'quiet' ? 0.45 : 0.8);
        band.keep('answer', isHole(bar) ? 0 : 1);
        band.keep('wheels', part === 'quiet' ? 0.7 + grown * 0.5 : isBig ? 0.8 : 1);
        band.keep('crash', 0.42);
        // Before both choruses, everybody holds their breath, and only the bell goes on.
        const until = isBrink(bar) ? 12 : 16;
        if (isBrink(bar)) [12, 14].forEach((step, k) => band.put('bell', step, `kan ${k}`, () => crossing(k ? 79 : 83), { volume: 1.5 }));
        // In the quiet part, it rings somewhere far behind.
        else if (part === 'quiet') [4, 12].forEach((step, k) => band.put('bell', step, `kan ${k}`, () => crossing(k ? 79 : 83), { volume: 0.4 }));
        // The left hand never lets go of the pedal. In the chorus it runs over the whole piano.
        range(0, until).forEach((step) => {
          if (!isBig && step % 2) return;
          const [low, keys] = chordIn(own, step);
          const tones = [low + 12, keys[0], keys[1], keys[2], keys[0] + 12];
          const run = [...keys, keys[0] + 12, keys[1] + 12, keys[2] + 12];
          const key = isBig ? run[(isFull ? [0, 2, 1, 3, 2, 4, 3, 5, 4, 5, 3, 4, 2, 3, 1, 2] : [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1])[step]] : tones[HAND[(step / 2) % 8]];
          band.note('hand', step, isBig ? 2.4 : 5, `hand ${key} ${isBig}`, (seconds) => grand([key], seconds, { touch: isBig ? 0.6 : 0.42 }), { volume: (isBig ? (step % 4 ? 0.26 : 0.37) : step % 8 ? 0.46 : 0.66) * (part === 'quiet' ? 0.75 + grown * 0.3 : 1), pan: isBig ? (key - 68) / 40 : 0 });
        });
        // Only the piano, the bell and the wheels.
        if (isHole(bar)) {
          [4, 12].forEach((step, k) => band.put('bell', step, `kan ${k}`, () => crossing(k ? 79 : 83), { volume: 1 }));
          return steps('xo..xo..xo..xoxo', (step, volume) => rails('rail', step, { volume: volume * 0.9, pan: step % 8 < 4 ? -0.4 : 0.4 }));
        }
        own.forEach(([low, keys], i) => {
          const from = (i * 16) / own.length;
          const long = Math.min(16 / own.length, until - from);
          if (isBig || bar > 5) {
            const volume = part === 'quiet' ? 0.2 + grown * 0.5 : isBig ? (isFull ? 0.42 : 0.36) : 0.3 + grown * 0.35;
            band.note('strings', from, long - 0.2, `bows ${keys} ${isBig}`, (seconds) => section(keys.map((key) => key + (isBig ? 12 : 0)), seconds, { attack: isBig ? 0.1 : 0.25, bright: isBig ? 0.9 : 0.5, players: 2 }), { volume });
          }
          // Warm air between the cello and the violins.
          band.note('haze', from, long - 0.2, `air ${low} ${keys} ${isBig}`, (seconds) => warm([keys[0] - 12, ...keys], seconds, isBig ? { from: 900, to: 1900, attack: 0.05 } : { from: 380, to: 800, attack: 0.3 }), { volume: isBig ? 0.45 : part === 'quiet' ? 0.5 : 0.42 + grown * 0.2 });
          band.note('sub', from, long - 0.3, `ground ${low}`, (seconds) => sub(deep(low), seconds), { volume: part === 'quiet' ? 0.3 : isBig ? 0.32 : 0.4 });
        });
        // Two wheels, then two more.
        steps('xo......xo......', (step, volume) => rails('rail', step, { volume: volume * (part === 'groove' ? 0.5 : 0.36), pan: step < 8 ? -0.3 : 0.3 }));
        // No drums lead back to the chorus, only the train, which gets faster.
        if (part === 'quiet') {
          if (bar > 36) steps(['x...x...x...x...', 'x.o.x.o.x.o.x.o.', 'xoxoxoxoxoxo....'][bar - 37], (step, volume) => { rails('rail', step, { volume: volume * (0.4 + (bar - 37) * 0.2), pan: step % 4 ? 0.3 : -0.3 }); band.put('tom', step, 'under', () => tom(31, 0.4), { volume: volume * (0.12 + (bar - 37) * 0.1) }); });
          return;
        }
        if (part === 'groove' && bar < 6) return steps('..o...o...o...o.', (step, volume) => shakes('hat', step, { volume, pan: 0.2 }));
        if (isRising(bar)) {
          // The drums hold back, and only the skins go on.
          steps(bar === 15 ? 'x..x..x.xxxx....' : 'x..x..x...x..x..', (step) => band.put('tom', step, `far ${step % 3}`, () => tom([31, 36, 38][step % 3], 0.4), { volume: 0.22 + (bar - 12) * 0.07, pan: (step % 3) * 0.4 - 0.4 }));
          steps('x.......x.......', (step) => step < until && kicks('kick', step, { volume: 0.4 }));
          return steps('ooxoooxoooxoooxo', (step, volume) => step < until && shakes('hat', step, { volume: volume * (0.6 + (bar - 12) * 0.15), pan: -0.4 }));
        }
        // For one bar, only the piano, the cello and the wheels.
        if (isDip(bar)) return steps('....x..x..x.xxxx', (step) => band.put('tom', step, `far ${step % 3}`, () => tom([31, 36, 38][step % 3], 0.4), { volume: 0.1 + step / 55, pan: (step % 3) * 0.4 - 0.4 }));
        steps(bar % 4 === 3 ? 'x.........x..x..' : 'x.........x.....', (step) => kicks('kick', step, { volume: 0.35 }));
        steps(bar % 8 === 7 ? '....x..o.o..xoxx' : '....x.......x..o', (step, volume) => snares('snare', step, { volume: (step % 8 === 4 ? 0.32 : volume * 0.21) * (isBig ? 1 : 0.7) }));
        steps('ooxoooxoooxoooxo', (step, volume) => shakes('hat', step, { volume: volume * 0.9, pan: -0.4 }));
        if (!isBig) return;
        range(0, isFull ? 16 : 8).forEach((k) => rides('hat', isFull ? k : k * 2, { volume: isFull ? [0.52, 0.16, 0.75, 0.24][k % 4] : k % 2 ? 0.8 : 0.55, pan: 0.4 }));
        for (const step of bar % 2 ? [3, 6, 11] : [3, 10, 11]) {
          const [low] = chordIn(own, step);
          band.note('bass', step, 1.8, `bass ${low}`, (seconds) => pickBass(deep(low), seconds), { volume: 0.5 });
        }
        const next = towards(CHORDS, bar, part);
        band.note('bass', 14, 1.8, `bass ${next}`, (seconds) => pickBass(deep(next), seconds), { volume: 0.5 });
      },
      turn(spot, bar) {
        const { step, trigger, isLast, isFirst, key } = spot;
        const { part } = bar;
        const own = barIn(CHORDS, bar.bar, part);
        const [low, keys] = chordIn(own, step);
        const calm = calmIn(bar, 1);
        const [ring, rest] = [ringOf(spot, bar, own.length), restOf(band, bar.bar, spot)];
        const isQuick = trigger !== null && !isLast;
        const isBig = isHigh(part);
        const tone = trigger === null ? key : climb(keys, trigger, isLast);
        const isNew = trigger !== null || isSung(band, bar.bar, step);
        band.keep('crash', 1);
        band.note('piano', step, Math.max(ring, 2), `play ${tone}`, (seconds) => grand([tone, tone + 12, tone - 12], seconds, { touch: 1 }), { volume: calm * (isNew ? 1 : 0.85) });
        band.note('hand', step, ring, `hit ${low} ${keys} ${isBig}`, (seconds) => grand([deep(low), deep(low) + 12, ...keys], seconds, { touch: isBig ? 0.95 : 0.6 }), { volume: isBig ? 1.15 : calm * 0.7 });
        if (isBig) {
          const other = belowOf(tone, keys);
          const isLeap = tone > 85;
          band.note('violin', step, rest, `bow ${tone} ${other} ${isLeap}`, (seconds) => struck(layer(violins(one(tone, seconds), seconds + 0.12, { attack: 0.016, from: isLeap ? -0.7 : -0.12 }), violins(one(other, seconds), seconds + 0.12, { players: 3, attack: 0.02, from: 0 }), 0.42), { to: 0.6, fall: 0.14 }), { volume: isNew ? 1.1 : 0.9 });
          band.note('strings', step, Math.min(ring, 7), `push ${keys}`, (seconds) => struck(section(keys, seconds, { attack: 0.03, bright: 1, tail: 0.2 })), { volume: 0.5 });
          // The chorus lands with its whole weight.
          if (spot === bar.spots[0] && (bar.bar === 16 || bar.bar === 40)) band.put('boom', step, 'boom', () => impact());
        }
        band.note('sub', step, ring, `sub ${low}`, (seconds) => sub(deep(low), seconds), { volume: calm });
        if (part === 'quiet') {
          rails('rail', step, { volume: 0.7, pan: 0.15 });
          shakes('hat', step, { volume: 0.9 });
          return void band.put('tom', step, 'far', () => tom(33, 0.5), { volume: 0.6 });
        }
        if (isBig) band.note('bass', step, ring, `bass ${low}`, (seconds) => struck(pickBass(deep(low), seconds)));
        if (isQuick) {
          band.put('tom', step, `run ${trigger}`, () => tom(45 - trigger * 4, 0.3), { volume: 0.7, pan: (trigger - 1) * 0.5 });
          return void kicks('kick', step, { volume: 0.6 });
        }
        if (isBig && (isFirst || isLast)) band.put('tom', step, 'drum', () => tom(31, 0.7), { volume: 0.8 });
        if (isBackbeat(step) || isLast) snares('snare', step, { volume: isBig ? 1 : 0.7 });
        else if (bar.hop === 8 && spot.free > 4.5 && isBig) snares('snare', step + 4, { volume: 0.3 });
        kicks('kick', step, { volume: (isBackbeat(step) ? 0.65 : 1.15) * (isBig ? 1 : 0.75) });
      },
    };
  },
};
