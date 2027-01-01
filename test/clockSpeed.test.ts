import { describe, expect, it } from 'vitest';
import { CubeSpeed } from '../src/timer/clockSpeed';
import { solveDuration, turnTimes } from '../src/timer/duration';

const dice = (seed: number) => () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;

type Late = 'nothing' | 'the first second' | 'the last second' | 'two seconds somewhere';

/** A scramble, a look at the cube and a solve, as a cube tells about them whose clock runs `skew` times as fast. */
function solve(seconds: number, skew: number, late: Late, random: () => number) {
  const at: number[] = [];
  for (let i = 0; i < 28; i++) at.push((at.at(-1) ?? 0) + 150 + random() * 300);
  const first = at.length;
  const turns = 40 + seconds;
  at.push(at.at(-1)! + 5000 + random() * 6000);
  const usual = (seconds * 1000) / turns;
  for (let i = 1; i < turns; i++) at.push(at.at(-1)! + usual * (0.3 + 1.4 * random()));
  const [start, end] = [at[first], at.at(-1)!];
  const stall = start + random() * (end - start);
  let arrived = 0;
  const timed = at.map((time) => {
    let host = time + 15 + random() * 25;
    if (late === 'the first second' && time >= start && time < start + 1000) host += 150;
    if (late === 'the last second' && time > end - 1000) host += 150;
    // Everything that was held back comes at once.
    if (late === 'two seconds somewhere' && time >= stall && time < stall + 2000) host = stall + 2020;
    arrived = Math.max(arrived, host);
    return { cubeTime: Math.round(5000 + time * skew), hostTime: arrived, noticed: arrived };
  });
  return { timed, first, truth: end - start };
}

describe('the clock of the cube', () => {
  for (const seconds of [5, 12, 30, 50]) {
    it(`gives the right time for a solve of ${seconds}s, whatever comes late`, () => {
      for (const late of ['nothing', 'the first second', 'the last second', 'two seconds somewhere'] as const) {
        for (const skew of [1, 1.006, 0.99]) {
          const random = dice(7);
          for (let i = 0; i < 60; i++) {
            const { timed, first, truth } = solve(seconds, skew, late, random);
            const speed = new CubeSpeed();
            for (const { cubeTime, hostTime } of timed) speed.note(cubeTime, hostTime);
            const time = turnTimes(timed.slice(first), speed.value).at(-1)!;
            expect(Math.abs(time - truth), `${late}, clock x${skew}`).toBeLessThan(25);
          }
        }
      }
    });
  }

  it('is believed as it is while too little is known', () => {
    const speed = new CubeSpeed();
    for (let i = 0; i < 40; i++) speed.note(i * 100, i * 100 + (i < 10 ? 150 : 20));
    expect(speed.value).toBe(1);
    speed.note(null, 9000);
    expect(speed.value).toBe(1);
  });

  it('keeps what it has learned when the clock starts over, and forgets it for another cube', () => {
    const speed = new CubeSpeed();
    for (let i = 0; i < 100; i++) speed.note(90_000 + i * 202, i * 200);
    expect(speed.value).toBeCloseTo(1 / 1.01, 4);
    // Now it counts from zero again.
    for (let i = 0; i < 30; i++) speed.note(i * 202, 20_000 + i * 200);
    expect(speed.value).toBeCloseTo(1 / 1.01, 4);
    // The computer was asleep for a while.
    for (let i = 0; i < 100; i++) speed.note(30_000 + i * 202, 27_000 + i * 200);
    expect(speed.value).toBeCloseTo(1 / 1.01, 4);
    speed.forget();
    expect(speed.value).toBe(1);
  });

  it('never changes the time of a case, however late its packets are', () => {
    const turns = Array.from({ length: 12 }, (_, i) => ({ cubeTime: i * 150, hostTime: i * 150 + (i > 6 ? 400 : 20) }));
    expect(solveDuration(turns)).toBe(1650);
  });
});
