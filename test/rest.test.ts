import { beforeEach, describe, expect, it } from 'vitest';
import { Rest, type Doing } from '../src/view/rest';

describe('the rest of a game that nobody plays', () => {
  let rest: Rest;
  let now = 0;
  beforeEach(() => {
    now = 1000;
    rest = new Rest(now);
  });
  /** Pictures that are drawn within so many seconds, on a screen that shows 60 of them in each. */
  const drawn = (doing: Doing, seconds: number): number => {
    let count = 0;
    for (let i = 0; i < seconds * 60; i++) if (rest.wants(doing, (now += 1000 / 60))) count++;
    return count;
  };

  it('never comes during a round, even without a turn', () => {
    expect(drawn('plays', 90)).toBe(90 * 60);
    expect(rest.isLively(now)).toBe(true);
  });

  it('comes a second after a pause, and ends with it', () => {
    drawn('plays', 5);
    expect(drawn('paused', 1)).toBeGreaterThan(55);
    expect(drawn('paused', 60)).toBeLessThan(3);
    expect(drawn('plays', 1)).toBe(60);
  });

  it('comes in two steps after a round', () => {
    drawn('plays', 60);
    expect(drawn('waits', 5)).toBe(300);
    drawn('waits', 0.1);
    expect(rest.isLively(now)).toBe(false);
    const slower = drawn('waits', 20);
    expect(slower).toBeGreaterThan(590);
    expect(slower).toBeLessThan(610);
    drawn('waits', 6);
    expect(drawn('waits', 60)).toBe(0);
  });

  it('ends with a turn or another size of the window, also during a pause', () => {
    drawn('waits', 40);
    rest.stir(now);
    expect(drawn('waits', 2)).toBe(120);
    drawn('paused', 10);
    rest.stir(now);
    expect(drawn('paused', 0.5)).toBe(30);
  });
});
