import { caseById } from '../src/algs/library';
import type { Hold } from '../src/cube/geometry';
import { applyTurns, invert, SOLVED, type Turn } from '../src/cube/model';
import { parseAlg, resolve } from '../src/cube/notation';
import { createRecording } from '../src/timer/recording';

export const quarters = (turns: Turn[]): Turn[] =>
  turns.flatMap(({ face, amount }): Turn[] =>
    amount === 2 ? [{ face, amount: 1 }, { face, amount: 1 }] : [{ face, amount }],
  );

/** Plays a solve in which every part takes one second to recognise, or as long as `look` says, and 100 ms per turn. */
export function solveWith(parts: string[], hold: Hold, look = 900) {
  const turns: Turn[] = [];
  const times: number[] = [];
  const ends: number[] = [];
  let time = -look - 100;
  let held = hold;
  for (const part of parts) {
    const played = resolve(parseAlg(part), held);
    held = played.hold;
    time += look;
    for (const turn of quarters(played.turns)) {
      turns.push(turn);
      times.push((time += 100));
    }
    ends.push(turns.length);
  }
  const start = applyTurns(SOLVED, invert(turns));
  return { recording: createRecording(start, turns, times), ends };
}

/** After every y another slot is at the front right. */
export const PAIRS = ["U (R U' R')", "y U' (R U R') U (R U R')", "y (R U R')", "y U' (R U' R') U (R U R')"];
export const CROSS = "D F' R2 B L'";
export const F_SUNE = "R U R' U R U2 R'";
export const LINE = "F R U R' U' F'";
export const T_PERM = "R U R' U' R' F R2 U' R' U' R U R' F'";
export const HEADLIGHTS = caseById('pll2-headlights')!.algs[0];
export const UA = caseById('pll2-ua')!.algs[0];
