import { range, repeat } from '../notation';
import type { TideSong } from '../song';
import { crackSnare, crash, crispHat, hardKick, ride } from '../sounds/drums';
import { acid, blast, breath, hoover, reese, riser, saws, siren, sub, voice } from '../sounds/synths';
import { clock, every } from './riffs';

const TUNE = 'A4/3 A4/3 C5/2 A4/3 E5/3 Eb5/2 | D5/3 D5/3 C5/2 A4/4 G4/4 | A4/3 A4/3 C5/2 A4/3 E5/3 G5/2 | F#5/3 E5/3 C5/2 D5/4 Eb5/4';
const BOX = "A2/1! A2/1 A3/1' A2/1 C3/1! A2/1 G3/1~ A3/1 A2/1 A2/1! Eb3/1~ D3/1 A2/1 C3/1! A2/1 G2/1";

/** Hard techno: a kick like a hammer, stabs from an old rave, a siren, and a kick that speeds up until it hums. */
export const sledgehammer: TideSong = {
  id: 'sledgehammer',
  name: 'Sledgehammer',
  bpm: 152,
  seed: 139,
  gain: -18.5,
  drive: 1.8,
  parts: { intro: [0, 4], groove: [4, 12], drop: [16, 24], quiet: [24, 30], last: [30, 42], end: [42, 43] },
  theme: [8, 12],
  turn: { channel: 'stab', make: (key) => saws([key, key - 12], 0.16, { bright: 7500, dull: 1500, pluck: 7, detune: 0.24 }) },
  channels: {
    kick: { gain: 4, cut: [[0, 260], [3.5, 900], [4, 16000]] },
    rumble: { gain: 1, duck: { under: 'kick', depth: 0.95, seconds: 0.24 } },
    open: { gain: 8.5, pan: 0.1, duck: { under: 'kick', depth: 0.6, seconds: 0.12 } },
    hat: { gain: 8, pan: -0.25 },
    clap: { gain: 2, rooms: { plate: 0.16 } },
    ride: { gain: -3, pan: 0.3 },
    acid: { gain: 3, echo: { sixteenths: 3, back: 0.35, gain: 0.2 }, rooms: { room: 0.12 }, duck: { under: 'kick', depth: 0.6, seconds: 0.18 }, cut: [[0, 500], [8, 9000]] },
    stab: { gain: 9, isTune: true, echo: { sixteenths: 3, back: 0.35, gain: 0.2 }, rooms: { club: 0.2, hall: 0.08 }, duck: { under: 'kick', depth: 0.5, seconds: 0.17 } },
    hoover: { gain: 2, isTune: true, rooms: { club: 0.22 }, duck: { under: 'kick', depth: 0.5, seconds: 0.17 } },
    siren: { gain: -7.5, rooms: { hall: 0.4 } },
    drone: { gain: -4.5, rooms: { hall: 0.2 } },
    voice: { gain: 2.5, echo: { sixteenths: 3, back: 0.4, gain: 0.3 }, rooms: { plate: 0.2 } },
    breath: { gain: 7.5, isAbove: true, rooms: { plate: 0.2 } },
    tick: { gain: 12.5, pan: 0.4, rooms: { plate: 0.2 } },
    boom: { gain: -0.5, rooms: { hall: 0.2 } },
    rise: { gain: 1.5 },
    crash: { gain: 2.5, rooms: { club: 0.15 } },
  },
  write(s) {
    /** From 0 on, the hammer gets higher and shorter, until it hums. */
    const hammer = (rise: number) => hardKick({ deep: 47 + rise * 34, long: 0.27 - rise * 0.2, drive: 8 - rise * 4, top: 300 - rise * 100, speed: 30, click: 0.6 });
    const [kicks, claps] = [s.pool(1, () => hammer(0)), s.pool(3, () => crackSnare({ tune: 240, long: 0.1, claps: 1.2 }))];
    const [open, hats, rides] = [s.pool(2, () => crispHat({ long: 0.1, high: 7000 })), s.pool(5, () => crispHat({ long: 0.022 })), s.pool(3, ride)];
    const ticks = clock(s);
    const floor = (from: number, to: number, isFull: boolean) => {
      for (const bar of range(from, to)) {
        const isTurn = (bar - from) % 4 === 3;
        s.beat('kick', bar, isTurn ? 'X...X...X...X.xX' : 'X...X...X...X...', kicks);
        for (const step of every(1)) if (step % 4) s.put('rumble', bar, step, (long) => sub(33, long(0.9)), { volume: step % 4 === 2 ? 1 : 0.8 });
        s.beat('open', bar, '..X...X...X...X.', open);
        s.beat('hat', bar, 'xoxoxoxoxoxoxoxo', hats);
        if (!isFull) continue;
        s.beat('clap', bar, isTurn ? '....X.......X..x' : '....X.......X...', claps);
        s.beat('ride', bar, 'x.x.x.x.x.x.x.x.', rides);
      }
    };
    const stab = (from: number, text: string) => s.notes('stab', from, text, ([key], long, { volume }) => saws([key, key + 3, key + 7, key - 12], Math.min(long * 0.7, 0.2), { volume, bright: 7500, dull: 1500, pluck: 7, detune: 0.24 }));
    const rave = (from: number, text: string, up: number, volume: number) => s.notes('hoover', from, text, ([key], long, note) => hoover(key, long * 0.72, note.volume), { up, volume });
    const box = (bar: number, bars: number, from?: number, to?: number) => s.line('acid', bar, repeat(BOX, bars), (notes, long, share) => acid(notes, long, { from, to, share }), { gap: 0.8 });
    const shout = (bar: number) => {
      s.put('voice', bar, 12, () => voice(57, 0.13, { word: 'ea', hasT: true, hard: 1.2 }));
      s.put('voice', bar, 14, () => voice(60, 0.13, { word: 'ea', hasT: true, hard: 1.2 }));
    };

    // Outside
    s.beat('kick', range(0, 4), 'X...X...X...X...', kicks);
    s.sweep('siren', 1, 0, 48, (long, share) => siren(long, { share }));
    box(0, 12);
    s.beat('hat', [2, 3], '..x...x...x...x.', hats);

    // Inside
    s.put('crash', 4, 0, () => crash());
    floor(4, 12, false);
    s.beat('clap', range(8, 12), '....X.......X...', claps);
    rave(8, TUNE, 0, 0.9);
    shout(7);
    s.trick('hang', 11, 12, 4, 0.5);

    // The hammer
    s.put('crash', 16, 0, () => crash());
    s.put('crash', 20, 0, () => crash());
    s.put('boom', 16, 0, () => blast(33, 1.6));
    floor(16, 24, true);
    stab(16, repeat(TUNE, 2));
    rave(20, TUNE, 12, 0.8);
    box(16, 8, 900, 3600);
    s.trick('hang', 19, 12, 4);
    s.trick('stop', 23, 8, 8);

    // Lights out
    s.put('boom', 24, 0, () => blast(33, 3));
    s.sweep('siren', 24, 4, 60, (long, share) => siren(long, { turns: 3, to: 75, share }));
    s.sweep('drone', 24, 8, 84, (long, share) => reese(33, long, { from: 90, to: 1500, turns: 0.5, bend: 1, drive: 2, share }));
    for (const bar of range(24, 28)) ticks(bar, every(4));
    rave(25, 'r/8 A3/3 A3/3 C4/2 | r/16 | r/8 A3/3 E4/3 Eb4/2', 0, 0.6);
    s.roll('kick', 26, [0, 16], kicks, { every: 4, start: 0.35, end: 0.45 });
    s.roll('kick', 27, [0, 16], kicks, { every: 2, start: 0.45, end: 0.55 });
    s.roll('kick', 28, [0, 16], (step) => () => hammer(step / 40), { start: 0.5, end: 0.6 });
    s.roll('kick', 29, [0, 12], (step) => () => hammer(0.4 + step / 20), { every: 0.5, start: 0.55, end: 0.7 });
    s.sweep('rise', 27, 0, 44, (long, share) => riser(45, long, { up: 27, share }));
    s.trick('gone', 29, 12, 4);
    s.put('breath', 29, 13, (long) => breath(long(3)), { volume: 1.2 });

    // Harder
    for (const bar of [30, 34, 38, 42]) s.put('crash', bar, 0, () => crash());
    s.put('boom', 30, 0, () => blast(33, 1.6));
    floor(30, 42, true);
    stab(30, repeat(TUNE, 3));
    rave(34, repeat(TUNE, 2), 12, 0.85);
    box(30, 12, 1100, 4200);
    s.sweep('siren', 38, 0, 48, (long, share) => siren(long, { turns: 4, share }));
    shout(33);
    shout(37);
    s.trick('hang', 33, 12, 4);
    s.trick('hang', 41, 12, 4, 0.5);

    // Lights on
    s.put('kick', 42, 0, kicks());
    s.put('boom', 42, 0, () => blast(33, 3));
    stab(42, "A4/2'! r/14");
  },
};
