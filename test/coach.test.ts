import { describe, expect, it } from 'vitest';
import { caseById } from '../src/algs/library';
import { crossLength } from '../src/cross/table';
import { breakDown, wayOf } from '../src/timer/breakdown';
import { adviceFor, pickAdvice, praiseFor, turningTime, type Advice, type Knowledge, type SolveFacts } from '../src/timer/coach';
import { milestones, newMilestone, planFor, solvesToGo, standingOf, STICKERS } from '../src/timer/goal';
import { pausesOf, stillIn, totalOf } from '../src/timer/pauses';
import { readRecording } from '../src/timer/recording';
import { robotSolve, type Habits } from './robot';

const facts = (habits: Partial<Habits> = {}): SolveFacts => {
  const { recording, time, turns } = robotSolve({ pairs: false, looks: false, think: 1, turn: 0.2, ...habits });
  const breakdown = breakDown(recording)!;
  return { time, turns, breakdown, pauses: pausesOf(readRecording(recording), breakdown), bestCross: crossLength(recording.start, breakdown.cross) };
};
const beginner: Knowledge = { timeOf: () => null, known: { oll2: 10, pll2: 0 }, all: { oll2: 10, pll2: 6 } };
const topics = (list: Advice[]) => list.map(({ topic }) => topic);

describe('pauses', () => {
  it('are where the hands stood still, and belong to a step', () => {
    for (let i = 0; i < 20; i++) {
      const { pauses, breakdown, time } = facts({ think: 2.5 });
      expect(pauses.length).toBeGreaterThan(3);
      expect(totalOf(pauses)).toBeLessThan(time);
      expect(breakdown.steps.reduce((sum, step) => sum + stillIn(pauses, step), 0)).toBe(totalOf(pauses));
      for (const step of breakdown.steps) expect(stillIn(pauses, step)).toBeLessThanOrEqual(step.end - step.start);
      for (const pause of pauses) {
        const step = breakdown.steps.find(({ id }) => id === pause.step)!;
        expect(pause.time).toBeGreaterThanOrEqual(1000);
        expect(pause.index).toBeGreaterThanOrEqual(step.from);
        expect(pause.index).toBeLessThan(step.to);
        expect(pause.start).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('are missing in a solve without a stop', () => {
    const smooth = facts({ think: 0, turn: 0.15 });
    expect(smooth.pauses).toEqual([]);
    expect(turningTime(smooth)).toBe(smooth.time);
  });
});

describe('the coach', () => {
  it('sends somebody with small steps in the last layer to OLL and PLL', () => {
    let found = 0;
    for (let i = 0; i < 20; i++) {
      const list = adviceFor(facts({ think: 2.5, turn: 0.4 }), beginner);
      const advice = list.find(({ topic }) => topic === 'last-layer');
      if (!advice) continue;
      found++;
      expect(advice.exercise).toEqual({ kind: 'set', set: 'pll2' });
      expect(advice.text).toContain("6 PLL cases you don't know yet");
    }
    expect(found).toBeGreaterThan(14);
    const knowsAll = { ...beginner, known: { oll2: 10, pll2: 6 } };
    const advice = Array.from({ length: 6 }, () => adviceFor(facts({ think: 2.5, turn: 0.4 }), knowsAll)).flat().find(({ topic }) => topic === 'last-layer');
    expect(advice!.exercise).toEqual({ kind: 'layers' });
  });

  it('never names that for a solve with OLL and PLL, and orders by what it brings', () => {
    let crosses = 0;
    for (let i = 0; i < 20; i++) {
      const list = adviceFor(facts({ pairs: true, looks: true, think: 2, turn: 0.45, detour: 9 }), beginner);
      expect(topics(list)).not.toContain('last-layer');
      if (topics(list).includes('cross')) crosses++;
      expect(list.map(({ saves }) => saves)).toEqual([...list.map(({ saves }) => saves)].sort((a, b) => b - a));
      for (const { title, text, saves } of list) {
        expect(saves).toBeGreaterThanOrEqual(1000);
        expect(title + text).not.toMatch(/undefined|NaN|\u2014/);
      }
    }
    // Now and then, turns without a plan happen to help.
    expect(crosses).toBeGreaterThan(10);
  });

  it('has nothing to say about a very fast solve, unless it took a lot of turns', () => {
    for (let i = 0; i < 20; i++) {
      for (const { topic, saves } of adviceFor(facts({ pairs: true, looks: true, think: 0, turn: 0.07 }), beginner)) {
        expect(['cross', 'detour']).toContain(topic);
        expect(saves).toBeLessThan(4000);
      }
    }
  });

  it('changes the subject now and then, but not for something small', () => {
    const [big, small, tiny] = [10_000, 6000, 1200].map((saves, i) => ({ topic: ['cross', 'flow', 'detour'][i], saves }) as Advice);
    expect(pickAdvice([], [])).toBeNull();
    expect(pickAdvice([big, small], [])).toBe(big);
    expect(pickAdvice([big, small], ['cross'])).toBe(small);
    expect(pickAdvice([big, small], ['cross', 'cross'])).toBe(big);
    expect(pickAdvice([big, small], ['cross', 'flow'])).toBe(big);
    expect(pickAdvice([big, tiny], ['cross'])).toBe(big);
  });

  it('praises only what was really better than before', () => {
    // By chance, a solve may look like one with pairs, and only solves of the same kind are compared.
    const sameWay = (habits: Partial<Habits>): SolveFacts => {
      for (;;) {
        const found = facts(habits);
        if (wayOf(found.breakdown) === 'layers+steps') return found;
      }
    };
    const slow = Array.from({ length: 4 }, () => sameWay({ think: 3, turn: 0.5 }));
    const quick = sameWay({ think: 0, turn: 0.1 });
    expect(praiseFor(quick, slow.slice(0, 2))).toBeNull();
    expect(praiseFor(quick, slow)).toBeTruthy();
    const quickOnes = Array.from({ length: 4 }, () => facts({ think: 0, turn: 0.05 }));
    const praise = praiseFor(facts({ think: 3, turn: 0.8 }), quickOnes);
    expect(praise === null || praise.startsWith('Your fewest turns')).toBe(true);
  });

  it('says how far it has looked back', () => {
    const slow = Array.from({ length: 8 }, () => facts({ think: 3, turn: 0.5 }));
    for (let i = 0; i < 20; i++) {
      const quick = facts({ think: 0, turn: 0.1 });
      expect(praiseFor(quick, slow) ?? 'so far').toMatch(/so far|never/);
      expect(praiseFor(quick, slow, 60) ?? 'the last 60 solves').toMatch(/^(?!.*(so far|never)).*the last 60 solves/);
    }
  });

  it('counts only cases that somebody knows', () => {
    const textOf = (oll2: number, pll2: number) =>
      adviceFor(facts({ think: 3, turn: 0.5 }), { ...beginner, known: { oll2, pll2 }, all: { oll2: 10, pll2: 6 } }).find(({ topic }) => topic === 'last-layer')?.text ?? '';
    const texts = [[0, 0], [0, 3], [4, 0], [10, 2]].map(([oll, pll]) => {
      for (;;) {
        const text = textOf(oll, pll);
        if (text) return text;
      }
    });
    expect(texts[0]).toContain('Start with the OLL cases.');
    expect(texts[1]).toContain('Start with the OLL cases.');
    expect(texts[2]).toContain('You know 4 of 10 OLL cases already.');
    expect(texts[3]).toContain("the 4 PLL cases you don't know yet");
  });
});

describe('the goal', () => {
  const minute = 60_000;

  it('fills the cube on the way, and the last sticker only at the goal', () => {
    expect(standingOf([], minute)).toBeNull();
    expect(standingOf([150_000], minute)).toMatchObject({ stickers: 0 });
    expect(standingOf([90_500, 105_000], minute)).toMatchObject({ stickers: 13, first: null, best: 90_500, isReached: false });
    expect(standingOf([60_010], minute)).toMatchObject({ stickers: STICKERS - 1 });
    expect(standingOf([60_000], minute)).toMatchObject({ stickers: STICKERS, isReached: true, next: null });
    for (let time = 59_000; time < 130_000; time += 777) {
      const { stickers, next } = standingOf([time], minute)!;
      if (next === null) continue;
      expect(next).toBeLessThan(time);
      expect(standingOf([next - 0.001], minute)!.stickers).toBe(stickers + 1);
    }
  });

  it('gives a longer way to somebody who started slower, and shows what has changed', () => {
    const times = [200, 190, 180, 170, 160, 110, 100, 100, 95, 95].map((seconds) => seconds * 1000);
    expect(standingOf(times, minute)).toMatchObject({ from: 180_000, first: 180_000, best: 95_000, usual: 100_000, stickers: 19 });
  });

  it('counts the best solve and not the average, because the goal is a single solve', () => {
    const slow = Array(10).fill(90_000);
    expect(standingOf([...slow, 59_990], minute)).toMatchObject({ isReached: true, stickers: STICKERS, next: null });
    // Slower solves afterwards take nothing away.
    expect(standingOf([59_990, ...slow], minute)).toMatchObject({ isReached: true, usual: 90_000 });
    expect(standingOf([70_000, ...slow], minute)!.stickers).toBe(standingOf([70_000], minute)!.stickers);
  });

  it('knows the milestones and which one is new', () => {
    expect(milestones(minute, 120_000)).toEqual([110_000, 100_000, 90_000, 80_000, 70_000, 60_000]);
    expect(newMilestone([84_000, 97_000], minute)).toBeNull();
    expect(newMilestone([84_000, 79_990], minute)).toBe(80_000);
    expect(newMilestone([98_000, 69_000], minute)).toBe(70_000);
    expect(newMilestone([79_000, 78_000], minute)).toBeNull();
    expect(newMilestone([61_000, 59_990], minute)).toBe(minute);
    expect(newMilestone([59_000, 58_000], minute)).toBeNull();
    expect(newMilestone([59_000], minute)).toBeNull();
  });

  it('plans over several solves', () => {
    const plan = planFor(Array.from({ length: 6 }, () => facts({ think: 2.5, turn: 0.4, detour: 6 })), beginner);
    expect(plan.map(({ advice }) => advice.topic)).toEqual(expect.arrayContaining(['last-layer', 'flow']));
    expect(new Set(plan.map(({ advice }) => advice.topic)).size).toBe(plan.length);
    for (const { from } of plan) expect(from).toBeLessThan(6);
  });

  it('promises for the slowest cases what exactly these cases take too long', () => {
    const list = Array.from({ length: 12 }, () => facts({ pairs: true, looks: true, think: 4 }));
    const late = new Map<string, number>();
    for (const one of list) {
      for (const { topic, exercise, saves } of adviceFor(one, beginner)) {
        if (topic === 'case' && exercise.kind === 'cases') late.set(exercise.ids[0], (late.get(exercise.ids[0]) ?? 0) + saves / list.length);
      }
    }
    expect(late.size).toBeGreaterThan(1);
    const { advice, saves } = planFor(list, beginner).find((item) => item.advice.topic === 'case')!;
    const { ids } = advice.exercise as { ids: string[] };
    expect(ids).toHaveLength(Math.min(6, late.size));
    expect(saves).toBeCloseTo(ids.reduce((sum, id) => sum + late.get(id)!, 0), 6);
    // The slowest ones come first, and the text names every one of them.
    expect(ids).toEqual([...late.keys()].sort((a, b) => late.get(b)! - late.get(a)!).slice(0, 6));
    for (const id of ids) expect(advice.text).toContain(caseById(id)!.label);

    const single = list.find((one) => adviceFor(one, beginner).some(({ topic }) => topic === 'case'))!;
    const own = adviceFor(single, beginner).find(({ topic }) => topic === 'case')!;
    expect(planFor([single], beginner).find((item) => item.advice.topic === 'case')).toMatchObject({ advice: { title: own.title }, saves: own.saves });
  });

  it('looks ahead only when there is something to see', () => {
    const learning = Array.from({ length: 60 }, (_, i) => 120_000 * (i + 1) ** -0.12);
    const more = solvesToGo(learning, minute)!;
    // 120 s times n to the power of -0.12 is a minute after 323 solves.
    expect(more).toBeGreaterThan(200);
    expect(more).toBeLessThan(320);
    // With ups and downs, a good solve gets there earlier.
    const uneven = learning.map((time, i) => time * (i % 2 ? 1.08 : 0.92));
    expect(solvesToGo(uneven, minute)).toBeLessThan(more);
    expect(solvesToGo(learning.slice(0, 10), minute)).toBeNull();
    expect(solvesToGo(Array(40).fill(90_000), minute)).toBeNull();
    expect(solvesToGo([...learning].reverse(), minute)).toBeNull();
  });
});
