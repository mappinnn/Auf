import { range } from '../notation';
import type { TideSong } from '../song';
import { layer, struck, turned, type LineNote, type Stereo } from '../sounds/basics';
import { shine } from '../sounds/bells';
import { cello } from '../sounds/bows';
import { sampled } from '../sounds/chip';
import { crash, impact, slice, swell, wash } from '../sounds/drums';
import { grand } from '../sounds/keys';
import { fan, typing } from '../sounds/places';
import { choir } from '../sounds/players';
import { dream, hero, reese, riser, sub, warm } from '../sounds/synths';
import { trio } from '../sounds/voices';
import { barIn, FORM, grownIn, isBrink, isDip, isGrown, isHigh, isRising, moved, rollUp, towards, type Chord, type Chords } from './form';
import { calmIn, climb, isBackbeat, one, restOf, ringOf, steps } from './turns';

const VERSE = 'F5/4 Eb5/4 C5/8 | F5/2 Ab5/2 C6/4 Eb5/8 | G5/4 Ab5/4 C5/8 | Ab5/4 C6/4 Bb5/4 G5/4 | Ab5/4 F5/4 Db5/8 | C5/4 Db5/4 F5/8 | Bb5/8 F5/8 | G5/8 E5/8 | F5/4 Ab5/4 C6/8 | Bb5/4 G5/4 Eb6/8 | C6/4 Eb6/4 Ab5/8 | E6/4 C6/4 Bb5/4 G5/4';
const CHORUS = 'F5/2 C6/2 Eb6/2 C6/2 Ab5/4 F5/4 | Bb5/2 Bb5/2 C6/2 Bb5/2 G5/8 | Ab5/2 Ab5/2 Bb5/2 Ab5/2 F5/4 G5/4 | Bb5/4 G5/4 Eb5/8 | F5/2 C6/2 Eb6/2 C6/2 F6/4 Eb6/4 | Bb5/2 C6/2 Eb6/2 C6/2 Bb5/8 | Bb5/4 Db6/4 F6/8 | E6/8 C6/4 G5/4';
/** The same words again, but now they ask for something. */
const HIGHER = 'F5/2 C6/2 Eb6/2 C6/2 Ab5/4 F5/4 | Bb5/2 Bb5/2 C6/2 Bb5/2 G5/4 Eb6/4 | C6/2 C6/2 F6/2 Eb6/2 C6/4 Ab5/4 | Bb5/2 C6/2 Eb6/4 G5/8 | F5/2 C6/2 Eb6/2 C6/2 F6/4 Eb6/4 | G6/4 F6/2 Eb6/2 Bb5/8 | F6/4 Db6/4 Bb5/8 | E6/4 G6/4 C6/8';
/** The piano answers when the voice is out of breath. */
const REPLY = 'r/16 | r/8 Eb5/4 G5/4 | r/16 | r/8 G5/2 Bb5/2 C6/2 Eb6/2 | r/16 | r/8 G5/4 Eb6/4 | r/16 | r/8 E5/2 G5/2 Bb5/2 C6/2';
const ALONE = 'C6/8 G5/8 | Ab5/4 G5/4 Eb5/8 | F5/8 Db5/8 | F5/4 Bb5/4 Ab5/8';
const CALM = 'F5/8 C5/8 | G5/8 Eb5/8 | F5/8 Ab5/8 | G5/8 Bb5/8';
/** A long line below everything, as if somebody else were still awake. */
const BELOW = 'Ab3/8 C4/8 | G3/8 Bb3/8 | C4/8 Ab3/8 | G3/8 Bb3/8 | Ab3/8 C4/8 | G3/8 Eb4/8 | Bb3/8 Db4/8 | C4/8 E4/8';

const [Dbj, Fm7, Bbm, Gbj, C7, Eb6, Cm7, Eb7, AbC]: Chord[] = [[37, [56, 60, 63, 65]], [29, [56, 60, 63, 65]], [34, [56, 61, 65, 68]], [30, [58, 61, 65, 70]], [36, [58, 60, 64, 67]], [39, [58, 60, 67, 70]], [36, [58, 63, 67, 70]], [39, [55, 61, 67, 70]], [36, [56, 60, 63, 68]]];
const HIGH = [Dbj, Eb6, Fm7, Cm7, Dbj, Eb6, Gbj, C7].map((chord) => [chord]);
const CHORDS: Chords = {
  groove: [Dbj, Dbj, Fm7, Fm7, Bbm, Bbm, Gbj, C7, Dbj, Eb6, AbC, C7].map((chord) => [chord]),
  drop: [...HIGH, ...HIGH],
  quiet: [Fm7, AbC, Bbm, Gbj, Dbj, Cm7, Bbm, Eb7].map((chord) => [chord]),
  last: HIGH.map(([chord]) => [moved(chord, 3)]),
};
/** What an old drum break does, and how to cut it up. K is a kick, S a snare, g a soft one. */
const BREAKS = ['K.K.S..g.gKKS..g', 'K.KgS..S.gK.S.gg', 'K..KS.gK.K.gS..S', 'KgK.S.gS.SK.SgKg'];
/** Every fourth and every eighth bar, the sampler loses control for a moment. */
const CUTS = ['K.K.S.gKK.KSS...', 'K.SSK.gSgSgSSSSS'];

const VOWELS = ['a', 'o', 'e', 'a'];
/** A voice from an old sampler. */
const chop = (key: number, seconds: number, word = 'a'): Stereo => sampled(trio([{ ...one(key, seconds)[0], at: 0.004, word }], seconds + 0.12, 1.16), { rate: 22000, bits: 10, top: 8200 });
const faded = (keys: number[], seconds: number, touch = 0.55): Stereo => sampled(grand(keys, seconds, { touch }), { rate: 20000, bits: 10, top: 5200 });

/** Four in the morning, and one computer is still on. Everybody else has logged off. An old break, a soft piano, and a voice from a sampler. */
export const stillonline: TideSong = {
  id: 'stillonline',
  name: 'Still Online',
  bpm: 172,
  seed: 436,
  gain: -19.9,
  drive: 0.25,
  parts: FORM,
  channels: {
    piano: { gain: 3, isTune: true, rooms: { plate: 0.25, hall: 0.12 }, echo: { sixteenths: 3, back: 0.47, gain: 0.16 } },
    voice: { gain: 3, isTune: true, rooms: { plate: 0.28, hall: 0.15 }, echo: { sixteenths: 3, back: 0.4, gain: 0.22 } },
    shadow: { gain: 0, pan: 0.15, rooms: { hall: 0.3 } },
    reply: { gain: 6.5, pan: -0.35, rooms: { hall: 0.3, plate: 0.15 } },
    cello: { gain: 0.5, pan: 0.3, rooms: { hall: 0.4 } },
    far: { gain: 2, rooms: { hall: 0.5 }, echo: { sixteenths: 3, back: 0.55, gain: 0.3 } },
    pad: { gain: 2, rooms: { hall: 0.3 }, duck: { under: 'break', depth: 1.05, seconds: 0.2 }, cut: [[4, 700], [12, 1800], [16, 8000], [31.9, 14000], [32, 700], [38, 3000], [40, 14000]] },
    glow: { gain: -5, rooms: { plate: 0.35 }, echo: { sixteenths: 3, back: 0.45, gain: 0.3 } },
    keys: { gain: -4, pan: 0.45, rooms: { room: 0.2 } },
    fan: { gain: 15 },
    low: { gain: -1, duck: { under: 'break', depth: 0.9, seconds: 0.2 }, rooms: { club: 0.08 } },
    sub: { gain: -0.5 },
    boom: { gain: 1, rooms: { canyon: 0.2 } },
    break: { gain: 7.5, rooms: { room: 0.12 } },
    hit: { gain: 3, rooms: { club: 0.1 } },
    hat: { gain: 3, pan: -0.2 },
    crash: { gain: -1, rooms: { hall: 0.3 } },
    riser: { gain: -2 },
  },
  write(s) {
    s.sweep('fan', 0, 0, 51 * 16, (long, share) => fan(long, share));
    // Somebody types, and nobody answers.
    [Dbj, Dbj, Fm7, C7].forEach(([low, keys], bar) => {
      s.put('pad', bar, 0, (long) => dream(keys, long(15.8), { bright: 900 + bar * 260 }), { volume: 0.9 });
      if (bar > 1) s.put('sub', bar, 0, (long) => sub(low, long(15)), { volume: 0.6 });
    });
    s.notes('piano', 0, 'r/8 F5/4 Eb5/4 | C5/8 Ab5/4 G5/4 | C6/8 G5/8 | Bb5/4 G5/4 E5/8', ([key], long) => faded([key], long * 1.5));
    s.beat('keys', 0, 'x.xx.x.x.xx...x.', s.pool(5, typing), { volume: 0.8 });
    s.beat('keys', 1, 'xx.x.xx.........', s.pool(5, typing), { volume: 0.8 });
    // The sound of somebody who logs on.
    s.put('glow', 2, 0, () => shine(80, 0.3), { volume: 1.2 });
    s.put('glow', 2, 2, () => shine(87, 0.5), { volume: 1.2 });
    [...'S.....S...S.SSSS'].forEach((letter, step) => letter === 'S' && s.put('break', 3, step, () => slice('snare', 1 + step / 40), { volume: 0.25 + step / 32 }));
    s.sweep('riser', 2, 0, 32, (long, share) => riser(37, long, { up: 12, share }), { volume: 0.6 });

    const keys = ([key]: number[], long: number) => faded([key, key + 12], long * 1.3, 0.7);
    const low = (notes: LineNote[], seconds: number) => cello(notes, seconds, { attack: 0.16, bright: 0.8 });
    s.notes('piano', 4, VERSE, keys);
    s.notes('shadow', 4, VERSE, ([key], long) => faded([key - 12], long * 1.3), { volume: 0.8 });
    s.line('cello', 8, 'Db4/8 F4/8 | Ab3/8 Db4/8 | Bb3/8 Db4/8 | C4/8 E4/8 | C4/8 F4/8 | Eb4/8 Bb3/8 | Ab3/8 C4/8 | Bb3/8 G3/4 r/4', low, { volume: 0.7 });
    const air = (notes: LineNote[], seconds: number) => hero(notes, seconds, { bright: 3000, over: 0.1, under: 0.3, width: 0.2 });
    const chorus = (from: number, text: string, up = 0) => {
      s.notes('voice', from, text, ([key], long, { step }) => chop(key, long * 0.9, VOWELS[(step / 2) % 4]), { up });
      s.line('shadow', from, text, air, { up });
      s.notes('reply', from, REPLY, keys, { up });
      s.line('cello', from, BELOW, low, { up });
    };
    chorus(16, CHORUS);
    chorus(24, HIGHER);
    chorus(40, `${CHORUS.split(' | ').slice(0, 5).join(' | ')} | ${HIGHER.split(' | ').slice(5).join(' | ')}`, 3);
    s.notes('piano', 32, `${ALONE} | ${CALM}`, keys);
    s.line('cello', 32, 'Ab3/8 C4/8 | C4/4 Bb3/4 Ab3/8 | Db4/8 F4/8 | Bb3/16 | Ab3/8 F3/8 | G3/8 Bb3/8 | Db4/8 F4/8 | Eb4/8 r/8', low);
    // Pieces of the voice come back, but the wrong way round.
    for (const [bar, key, pan] of [[7, 84, 0.7], [11, 79, -0.7], [23, 82, 0.6], [33, 84, -0.6], [35, 80, 0.7], [37, 82, -0.7]]) s.put('far', bar, 8, (long) => turned(chop(key, long(6), 'o'), long(8)), { volume: 0.5, pan });
    for (const bar of [16, 20, 24, 28, 32, 40, 44]) s.put('crash', bar, 0, () => crash(0.7));
    for (const bar of [15, 39]) s.put('crash', bar, 4, (long) => swell(long(10)), { volume: 1.2 });
    // The tape stops. Somebody pushes it on again.
    s.trick('stop', 23, 12, 4);
    s.trick('stop', 31, 12, 4);
    s.sweep('riser', 38, 0, 32, (long, share) => riser(39, long, { up: 12, share }));

    // Good night.
    const [E, Fs]: Chord[] = [[28, [56, 59, 63, 68]], [30, [58, 61, 66, 70]]];
    for (const [[bass, chord], step] of [[E, 0], [Fs, 8]] as [Chord, number][]) {
      s.put('pad', 48, step, (long) => dream(chord, long(7.8), { bright: 2800, attack: 0.02 }));
      s.put('sub', 48, step, (long) => sub(bass, long(7.6)));
    }
    [...BREAKS[1]].forEach((letter, step) => letter !== '.' && s.put('break', 48, step, () => slice(letter === 'K' ? 'kick' : letter === 'S' ? 'snare' : 'ghost'), { volume: letter === 'g' ? 0.4 : 0.8 }));
    s.notes('voice', 48, 'D#6/2 D#6/2 B5/2 D#6/2 F#6/4 C#6/4 | A#5/12 r/4', ([key], long, { step }) => chop(key, long * 0.9, VOWELS[(step / 2) % 4]));
    s.line('cello', 48, 'B3/8 A#3/8 | D#4/16 | r/16', low);
    s.put('pad', 49, 0, (long) => dream([56, 58, 63, 66], long(22), { bright: 1500, tail: 1.6, attack: 0.02 }));
    s.put('sub', 49, 0, (long) => sub(32, long(16)));
    s.put('boom', 49, 0, () => impact(2), { volume: 0.6 });
    s.put('piano', 49, 0, (long) => faded([44, 56, 63, 70], long(20)));
    s.put('hit', 49, 0, () => slice('kick'));
    s.beat('keys', 49, '......x.xx.x....', s.pool(5, typing), { volume: 0.8 });
    s.put('glow', 50, 0, () => shine(87, 0.3), { volume: 1.2 });
    s.put('glow', 50, 2, () => shine(80, 0.6), { volume: 1.2 });
  },
  scale: [5, 7, 8, 10, 0, 1, 3],
  leap: 2,
  open: 1.35,
  /** Every turn is a key of the piano, and in the chorus a word that got cut off. A trigger makes the sampler stutter. */
  arrange(band) {
    const kicks = band.takes('kick', 2, () => slice('kick'));
    const snares = band.takes('snare', 3, () => slice('snare'));
    const ghosts = band.takes('ghost', 3, () => slice('ghost'));
    const rides = band.takes('ride', 5, wash);
    const deep = (low: number) => (low > 39 ? low - 12 : low);
    return {
      back({ bar, part }) {
        const [[low, keys]] = barIn(CHORDS, bar, part);
        const isBig = isHigh(part);
        const isFull = isGrown(bar);
        const grown = grownIn(bar, part);
        band.keep('piano', part === 'quiet' ? 0.9 : 0.74);
        band.keep('voice', 0.8);
        band.keep(['riser', 'far'], 1);
        band.keep('shadow', isBig ? 0.68 : 0.9);
        band.keep('reply', isFull ? 1.1 : 0.8);
        band.keep('cello', isFull ? 0.78 : part === 'quiet' ? 0.4 : 0.7);
        band.keep('fan', isBig ? 0.45 : 1);
        band.keep('crash', 0.4);
        const until = isBrink(bar) ? 12 : 16;
        band.note('pad', 0, until - 0.2, `tape ${keys} ${isBig}`, (seconds) => dream(isBig ? [...keys, keys[1] + 12] : keys, seconds, { bright: isBig ? 2900 : 1500, attack: isBig ? 0.03 : 0.15, tail: 0.3 }), { volume: isBig ? 0.6 : 0.62 });
        band.note('pad', 0, until - 0.2, `warm ${low} ${keys[0]}`, (seconds) => warm([deep(low) + 12, keys[0], keys[1]], seconds, { from: 420, to: 1100 }), { volume: 0.4 });
        // Somebody else, very far away. In the second chorus, there are many of them.
        if (part === 'quiet' || isFull) band.note('far', 0, until - 0.4, `they ${keys[2]}`, (seconds) => choir([keys[1], keys[2]], seconds, { players: 3, attack: 0.25, vowel: 'oh' }), { volume: isFull ? 0.3 : 0.24 });
        band.note('sub', 0, until - 0.3, `ground ${low}`, (seconds) => sub(deep(low), seconds), { volume: 0.42 });
        // Something slow moves under the floor.
        if (isBig || isRising(bar)) {
          const next = towards(CHORDS, bar, part);
          band.note('low', 0, 13.6, `under ${low} ${isFull}`, (seconds) => reese(deep(low), seconds, { from: 160, to: isFull ? 620 : 420, turns: 2, drive: 2.4 }), { volume: isBig ? 0.4 : 0.24 + (bar - 12) * 0.05 });
          if (!isBrink(bar)) band.note('low', 14, 1.8, `next ${next}`, (seconds) => reese(deep(next), seconds, { from: 420, to: 240, drive: 2.4 }), { volume: 0.4 });
        }
        // A light that blinks: every third sixteenth.
        for (let step = 0, k = 0; step < until; step += 3, k++) band.put('glow', step, `blink ${keys[(k * 2 + bar) % 4]}`, () => shine(keys[(k * 2 + bar) % 4] + 24, 0.16), { volume: 0.32 + grown * 0.2, pan: (k % 3) - 1 });
        if (part === 'quiet') {
          steps(bar % 2 ? '..x.xx.x........' : '..........x.xx.x', (step) => step < until && band.put('keys', step, `type ${(step * 7) % 5}`, typing, { volume: 0.9 }));
          // The break, slowed down until it is almost only a room.
          if (bar < 38) steps('x.....o.....x.o.', (step, volume) => band.put('break', step, `slow ${step > 11}`, () => slice(step > 11 ? 'snare' : 'kick', 0.62), { volume: volume * 0.2 }));
          return rollUp(bar, (step, volume) => band.put('break', step, `up ${step}`, () => slice('snare', 1 + step / 34), { volume: volume * 0.8 }));
        }
        const cut = bar % 8 === 7 ? CUTS[1] : bar % 8 === 3 && isBig ? CUTS[0] : BREAKS[bar % (isBig ? 4 : 3)];
        const loud = isBig ? 1 : isRising(bar) ? 0.5 + (bar - 12) * 0.1 : 0.72;
        // The sampler hangs: the same snare again and again, and lower every time.
        const isStuck = bar === 19 || bar === 27 || bar === 43;
        if (isStuck) range(0, 8).forEach((k) => band.put('break', 12 + k / 2, `stuck ${k}`, () => slice('snare', 1.5 - k * 0.09), { volume: 0.24 + k * 0.025, pan: k % 2 ? 0.4 : -0.4 }));
        [...cut].forEach((letter, step) => {
          if (letter === '.' || step >= (isStuck ? 12 : isDip(bar) ? 4 : until)) return;
          if (letter === 'K') kicks('break', step, { volume: 0.34 * loud });
          else if (letter === 'S') snares('break', step, { volume: (step % 8 === 4 ? 0.36 : 0.24) * loud });
          else ghosts('break', step, { volume: 0.24 * loud });
        });
        if (isDip(bar)) return;
        range(0, until / 2).forEach((k) => rides('hat', k * 2, { volume: (k % 2 ? 0.85 : 0.55) * (isBig ? 1 : 0.6) }));
        if (isFull) steps('.o...o.o.o...o.o', (step) => rides('hat', step, { volume: 0.22, pan: 0.6 }));
      },
      turn(spot, bar) {
        const { step, trigger, isLast, key } = spot;
        const { part } = bar;
        const [[low, keys]] = barIn(CHORDS, bar.bar, part);
        const calm = calmIn(bar, 1);
        const [ring, rest] = [ringOf(spot, bar), restOf(band, bar.bar, spot)];
        const isQuick = trigger !== null && !isLast;
        const isBig = isHigh(part);
        const tone = trigger === null ? key : climb(keys, trigger, isLast);
        band.keep('crash', 1);
        if (!isBig) band.note('piano', step, Math.max(ring, 2), `play ${tone}`, (seconds) => faded([tone, tone + 12, tone - 12], seconds, 1), { volume: calm });
        band.put('glow', step, `spark ${tone}`, () => shine(tone + 12, 0.35), { volume: isBig ? 2 : calm * 1.3 });
        band.note('pad', step, Math.min(ring, 9), `open ${keys} ${isBig}`, (seconds) => struck(dream(keys, seconds, { bright: isBig ? 4600 : 2600, attack: 0.008, tail: 0.18 })), { volume: calm * (isBig ? 0.75 : 0.6) });
        band.note('sub', step, ring, `sub ${low}`, (seconds) => sub(deep(low), seconds), { volume: calm });
        if (isBig) {
          const word = trigger === null ? VOWELS[Math.round(step / 2) % 4] : 'a';
          band.note('voice', step, rest, `chop ${word} ${tone}`, (seconds) => struck(layer(chop(tone, seconds, word), hero(one(tone, seconds), seconds + 0.08, { bright: 5200, over: 0.2, under: 0.3 }), 0.24), { to: 0.6, fall: 0.14 }));
          band.note('low', step, Math.min(ring, 5), `press ${low}`, (seconds) => struck(reese(deep(low), seconds, { from: 900, to: 200, turns: 0.5, drive: 3 })), { volume: 0.7 });
          // The chorus lands with its whole weight.
          if (spot === bar.spots[0] && (bar.bar === 16 || bar.bar === 40)) band.put('boom', step, 'boom', () => impact());
        }
        if (part === 'quiet') return kicks('hit', step, { volume: 0.5 });
        if (isQuick) return void band.put('hit', step, `stutter ${trigger}`, () => slice('snare', 1 + trigger * 0.18), { volume: 0.8 });
        if (isBackbeat(step) || isLast) snares('hit', step);
        else if (bar.hop === 8 && spot.free > 4.5) snares('hit', step + 4, { volume: 0.3 });
        kicks('hit', step, { volume: isBackbeat(step) ? 0.55 : 1 });
      },
    };
  },
};
