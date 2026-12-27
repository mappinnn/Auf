import { describe, expect, it } from 'vitest';
import { crossOf } from '../src/algs/library';
import { HOLDS } from '../src/cube/geometry';
import { applyTurns, parseTurns, SOLVED } from '../src/cube/model';
import { breakDown, methodName, stageTimes, stepsOf } from '../src/timer/breakdown';
import { readRecording } from '../src/timer/recording';
import { robotSolve } from './robot';

const WAYS = [
  { pairs: false, looks: false, name: 'Layer by layer' },
  { pairs: false, looks: true, name: 'Layer by layer, with OLL and PLL' },
  { pairs: true, looks: false, name: 'F2L pairs, then a last layer in small steps' },
  { pairs: true, looks: true, name: 'CFOP' },
];

describe('the method of a solve', () => {
  for (const { pairs, looks, name } of WAYS) {
    it(`is recognised in random solves: ${name}`, () => {
      const wrong: string[] = [];
      const COUNT = 40;
      for (let i = 0; i < COUNT; i++) {
        const hold = HOLDS[i % HOLDS.length];
        const { recording, parts, time } = robotSolve({ pairs, looks, think: 1, turn: 0.2 }, hold);
        const result = breakDown(recording)!;
        expect(result.cross).toBe(crossOf(hold));
        expect(result.steps.map(({ id }) => id)).toEqual(stepsOf(result));
        // Every turn and every moment belongs to exactly one step.
        result.steps.forEach((step, n) => expect(step.start).toBe(n ? result.steps[n - 1].end : 0));
        expect(result.steps.at(-1)!.end).toBe(time);
        for (const { parts: list, from, to } of result.steps) {
          list.forEach((part, n) => expect(part.from).toBe(n ? list[n - 1].to : from));
          if (list.length) expect(list.at(-1)!.to).toBe(to);
        }
        const { cross, layers, last } = stageTimes(result);
        expect(cross + layers + last).toBe(time);
        if (methodName(result) !== name) wrong.push(`${methodName(result)}: ${parts.map(([part, to]) => `${part} ${to}`).join(', ')}`);
      }
      // A last layer that is almost done by luck looks the same with both methods.
      if (process.env.SHOW_TIMING) process.stderr.write(`${name}: ${wrong.length} of ${COUNT} different\n${wrong.join('\n')}\n`);
      expect(wrong.length).toBeLessThanOrEqual(4);
    });
  }

  it('is not misled by another colour whose first two layers are done for a moment by luck', () => {
    const solves = [
      { scramble: "L2 U2 R2 D L2 F2 D' U2 F2 D L2 F' L' R2 B' F2 D B' D2 R2 U", pairs: false, looks: false, up: 'R' },
      { scramble: "D2 L2 F2 R2 F2 U' F2 U' F2 U B D' F' U' F' L U' B R F' R' F'", pairs: false, looks: true, up: 'B' },
      { scramble: "B2 F2 R2 U R2 U2 L2 D F2 U' L2 F' D R D2 B U L D R B U'", pairs: true, looks: true, up: 'B' },
    ];
    for (const { scramble, pairs, looks, up } of solves) {
      for (const hold of HOLDS.filter((each) => each.up === up)) {
        const { recording } = robotSolve({ pairs, looks, think: 1, turn: 0.2 }, hold, () => 0.5, applyTurns(SOLVED, parseTurns(scramble)));
        expect(breakDown(recording)!.cross).toBe(crossOf(hold));
      }
    }
  });

  it('finds every step where the robot finished it', () => {
    for (let i = 0; i < 40; i++) {
      const { recording, parts } = robotSolve({ pairs: false, looks: false, think: 1, turn: 0.2 });
      const end = (name: string) => parts.filter(([part]) => part.startsWith(name)).at(-1)?.[1];
      const result = breakDown(recording)!;
      if (result.hasPairs || result.hasLooks) continue;
      const [cross, corners, middle, last] = result.steps;
      const ends = Object.fromEntries(last.parts.map(({ label, to }) => [label, to]));
      expect(cross.to).toBeLessThanOrEqual(end('cross')!);
      if (end('corner')) expect(corners.to).toBeLessThanOrEqual(end('corner')!);
      if (end('middle')) expect(middle.to).toBe(end('middle'));
      if (end('top cross')) expect(ends['Top cross']).toBe(end('top cross'));
      const states = readRecording(recording).map(({ turn }) => turn);
      expect(applyTurns(recording.start, states)).toBe('UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB');
    }
  });
});
