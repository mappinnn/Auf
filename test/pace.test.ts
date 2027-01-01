import { describe, expect, it } from 'vitest';
import { Pace } from '../src/view/islands/pace';
import { seeded } from './hopPlayers';

/** A screen that shows a picture as soon as it is ready, but only at its own moments. */
class Screen {
  private at = 0;
  private ready = 0;
  private readonly random = seeded(1);
  readonly gaps: number[] = [];

  /** @param work seconds that the graphics card needs for a whole picture, and for what doesn't depend on its size */
  constructor(readonly pace: Pace, public rate: number, public work: number, private readonly fixed = 0.0015) {}

  run(seconds: number): this {
    this.gaps.length = 0;
    for (const end = this.at + seconds; this.at < end; ) {
      const each = 1 / this.rate;
      const least = each * (this.pace.isHalved ? 2 : 1);
      this.ready = this.at + (this.fixed + this.work * this.pace.scale ** 2) * (0.9 + this.random() * 0.2);
      let next = this.at + least;
      while (next < this.ready - 1e-9) next += each;
      this.gaps.push(next - this.at);
      this.pace.frame(next - this.at);
      this.at = next;
    }
    return this;
  }

  /** Part of the pictures that took longer than the others. */
  get late(): number {
    const middle = [...this.gaps].sort((a, b) => a - b)[Math.floor(this.gaps.length / 2)];
    return this.gaps.filter((gap) => gap > middle * 1.3).length / this.gaps.length;
  }
}
const idle = (rate: number) => Array(10).fill(1 / rate);
const start = (rate: number, work: number) => {
  const pace = new Pace(0.5);
  pace.learn(idle(rate));
  return new Screen(pace, rate, work);
};

describe('the pace of the pictures', () => {
  it('leaves everything as it is if there is enough time', () => {
    for (const [rate, work] of [[60, 0.012], [90, 0.007], [120, 0.005]]) {
      const { pace, late } = start(rate, work).run(60);
      expect([pace.scale, pace.isHalved, late]).toEqual([1, false, 0]);
    }
  });

  it('draws fewer pixels until every picture is there in time', () => {
    for (const [rate, work] of [[60, 0.022], [90, 0.013], [120, 0.0095]]) {
      const screen = start(rate, work).run(6);
      expect(screen.pace.scale).toBeLessThan(0.95);
      expect(screen.run(5).late).toBeLessThan(0.02);
      expect(screen.pace.scale).toBeGreaterThan(0.5);
    }
  });

  it('does not put up with a small stutter that stays', () => {
    const pace = new Pace(0.5);
    pace.learn(idle(120));
    const frames = (count: number, each: number) => Array.from({ length: count }, (_, i) => pace.frame((i % each === each - 1 ? 2 : 1) / 120));
    // One look with a few late frames is an accident.
    frames(100, 16);
    frames(400, 1000);
    expect(pace.scale).toBe(1);
    frames(300, 16);
    expect(pace.scale).toBeLessThan(1);
  });

  it('finds out that the screen is faster than it seemed at first', () => {
    // While everything was loading, the graphics card only managed every second picture.
    const pace = new Pace(0.5);
    pace.learn(idle(60));
    const screen = new Screen(pace, 120, 0.0075).run(8);
    expect(pace.scale).toBeLessThan(1);
    expect(screen.run(5).late).toBeLessThan(0.02);
    expect(screen.gaps[0]).toBeCloseTo(1 / 120);
  });

  it('gets sharp again when the graphics card has time again', () => {
    const screen = start(120, 0.012).run(6);
    expect(screen.pace.scale).toBeLessThan(0.9);
    screen.work = 0.004;
    screen.run(60);
    expect(screen.pace.scale).toBe(1);
  });

  it('tries that less and less often if it always goes wrong', () => {
    const screen = start(120, 0.0095).run(300);
    const [first, last] = [screen.run(60).late, screen.run(240).late];
    expect(last).toBeLessThan(0.01);
    expect(first).toBeLessThan(0.02);
  });

  it('shows every second picture on a fast screen if nothing else helps', () => {
    const screen = start(120, 0.05).run(8);
    expect([screen.pace.scale, screen.pace.isHalved]).toEqual([0.5, true]);
    expect(screen.run(20).late).toBeLessThan(0.02);
    // With 60 pictures per second, none of them can be left out.
    expect(start(60, 0.09).run(8).pace.isHalved).toBe(false);
  });

  it('goes back to every second picture at once if all of them are too much', () => {
    // Most of the work doesn't depend on the number of pixels, so even the fewest only help now and then.
    const pace = new Pace(0.5);
    pace.learn(idle(120));
    const screen = new Screen(pace, 120, 0.004, 0.0078).run(90);
    expect([pace.scale, pace.isHalved]).toEqual([1, true]);
    expect(screen.run(300).late).toBeLessThan(0.01);
    expect(screen.gaps.filter((gap) => gap < 0.012).length / screen.gaps.length).toBeLessThan(0.02);
  });

  it('notices that the screen itself has become slower', () => {
    const screen = start(120, 0.004).run(5);
    screen.rate = 60;
    screen.run(10);
    expect([screen.pace.scale, screen.pace.isHalved]).toEqual([1, false]);
    screen.rate = 120;
    screen.run(30);
    expect(screen.pace.scale).toBe(1);
  });

  it('follows the screen of a phone, which slows down step by step', () => {
    const screen = start(120, 0.005).run(10);
    for (const rate of [90, 60, 30, 60]) {
      screen.rate = rate;
      screen.run(5).run(10);
      expect([rate, screen.pace.scale, screen.pace.isHalved]).toEqual([rate, 1, false]);
      expect(screen.gaps.at(-1)).toBeCloseTo(1 / rate);
    }
  });

  it('shows every picture again when a fast screen slows down', () => {
    const screen = start(120, 0.05).run(8);
    expect(screen.pace.isHalved).toBe(true);
    screen.rate = 60;
    screen.run(4).run(30);
    expect(screen.pace.isHalved).toBe(false);
    expect(screen.gaps.length / 30).toBeGreaterThan(58);
  });

  it('notices when some pictures take three turns of a fast screen instead of two', () => {
    const pace = new Pace(0.5);
    pace.learn(idle(120));
    const screen = new Screen(pace, 120, 0.024, 0.0075).run(40);
    expect(screen.run(60).late).toBeLessThan(0.02);
    expect(screen.gaps.length / 60).toBeGreaterThan(57);
  });

  it('does not mind a single stall or a break', () => {
    const { pace } = start(120, 0.004).run(3);
    for (const stall of [0.08, 0.2, 3, 60]) {
      pace.frame(stall);
      for (let i = 0; i < 200; i++) pace.frame(1 / 120);
    }
    expect(pace.scale).toBe(1);
  });
});
