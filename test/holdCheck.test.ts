import { Euler, Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { HOLDS, sameHold, type Hold } from '../src/cube/geometry';
import { checkHold, upwards, type Holding } from '../src/cube/holdCheck';
import { HoldSensor, rather } from '../src/cube/holdSensor';
import { sensed } from './trainingApp';

const angle = (degrees: number) => (degrees * Math.PI) / 180;
const ASKED: Hold = { up: 'U', front: 'F' };

/** Somebody who sits somewhere, tilts the front up and leans the cube to the side, all in degrees. */
const feel = (hold: Hold, { tilt = 25, lean = 0, seat = 0 } = {}) =>
  sensed(hold, new Quaternion().setFromEuler(new Euler(0, angle(seat), 0)), new Quaternion().setFromEuler(new Euler(angle(-tilt), 0, angle(lean))));
const check = (hold: Hold, how: Parameters<typeof feel>[1] = {}, sensor = new HoldSensor(), before: Holding | null = null) =>
  checkHold(ASKED, [feel(hold, how)], sensor, before);
const isReady = ({ top, front }: Holding) => top && front;

/** A sensor that knows from turns where the user sits. */
function taught(seat = 0) {
  const sensor = new HoldSensor();
  for (let i = 0; i < 4; i++) sensor.learn(feel(ASKED, { seat }), rather([ASKED], 0.95));
  return sensor;
}

describe('how the cube is held before the first turn', () => {
  it('knows which side looks up, wherever the user sits', () => {
    for (const hold of HOLDS) {
      const up = upwards(feel(hold, { tilt: 0, seat: 130 }));
      expect(up[hold.up]).toBeCloseTo(1);
      expect(up[hold.front]).toBeCloseTo(0);
      expect(upwards(feel(hold, { tilt: 30, seat: 130 }))[hold.front]).toBeCloseTo(0.5);
    }
  });

  it('sees that the cube is right by its tilt', () => {
    for (const seat of [0, 77, 180, 290]) {
      for (const tilt of [12, 20, 30, 40, 50, 58]) for (const lean of [-5, 0, 5]) expect(isReady(check(ASKED, { seat, tilt, lean }))).toBe(true);
    }
  });

  it('is never ready with another hold', () => {
    // A cube with the front on top that is tilted by more than 30 degrees looks the same as one that is held right.
    const twin: Hold = { up: ASKED.front, front: ASKED.up };
    for (const tilt of [0, 10, 20, 28]) expect(isReady(check(twin, { tilt }))).toBe(false);
    for (const hold of HOLDS.filter((other) => !sameHold(other, ASKED) && !sameHold(other, twin))) {
      // Which side is in front of a level cube is anybody's guess.
      for (const tilt of hold.up === ASKED.up ? [20, 30, 40] : [0, 10, 20, 30, 40]) {
        for (const lean of [-10, 0, 10]) expect(isReady(check(hold, { tilt, lean })), `${hold.up}${hold.front} ${tilt} ${lean}`).toBe(false);
      }
    }
  });

  it('tells how the cube is held instead', () => {
    for (const hold of HOLDS) expect(check(hold).seen).toEqual(hold);
  });

  it('never shows another hold while the asked one is only tilted a lot', () => {
    for (let tilt = 10; tilt <= 62; tilt += 2) {
      for (const lean of [-8, 0, 8]) {
        const now = check(ASKED, { tilt, lean });
        expect(isReady(now) || now.seen === null || sameHold(now.seen, ASKED), `${tilt} ${lean}`).toBe(true);
      }
    }
  });

  it('believes that the front is right while the cube is level', () => {
    for (const seat of [0, 77, 180]) for (const tilt of [-10, 0, 5, 10]) expect(check(ASKED, { tilt, seat })).toEqual({ top: true, front: true, seen: null });
    expect(check({ up: 'D', front: 'F' }, { tilt: 2 })).toMatchObject({ top: false, front: false });
  });

  it('remembers another front until the tilt shows the right one', () => {
    const wrong: Hold = { up: 'U', front: 'R' };
    const tilted = check(wrong);
    expect(tilted).toEqual({ top: true, front: false, seen: wrong });
    const level = check(wrong, { tilt: 0 }, undefined, tilted);
    expect(level).toEqual(tilted);
    expect(isReady(check(ASKED, {}, undefined, level))).toBe(true);
  });

  it("doesn't flicker at the limit", () => {
    const before = check(ASKED);
    expect(isReady(check(ASKED, { tilt: 7 }, undefined, before))).toBe(true);
    expect(isReady(check({ up: 'U', front: 'R' }, {}, undefined, before))).toBe(false);
  });

  it("doesn't flicker in a hand that trembles, wherever the user sits", () => {
    /** How often the answer changes in 10 seconds. */
    const changes = (tilt: number, lean: number, seat: number, sensor: HoldSensor) => {
      let before: Holding | null = null;
      let count = 0;
      for (let i = 0; i < 100; i++) {
        const now: Holding = check(ASKED, { tilt: tilt + 2 * Math.sin(i * 1.3), lean: lean + 2 * Math.sin(i * 0.9), seat }, sensor, before);
        if (before && isReady(now) !== isReady(before)) count++;
        before = now;
      }
      return count;
    };
    for (let tilt = 0; tilt <= 66; tilt += 6) {
      for (const lean of [0, 5, 10]) {
        expect(changes(tilt, lean, 0, new HoldSensor()), `new ${tilt} ${lean}`).toBeLessThan(3);
        for (const seat of [0, 90, 180]) expect(changes(tilt, lean, seat, taught()), `taught ${tilt} ${lean} ${seat}`).toBeLessThan(3);
      }
    }
  });

  it('needs only the top if any side may be in front', () => {
    const top = (hold: Hold) => checkHold({ up: 'U', front: null }, [feel(hold, { tilt: 3 })], new HoldSensor(), null);
    for (const hold of HOLDS) expect(isReady(top(hold)), hold.up + hold.front).toBe(hold.up === 'U');
  });
});

describe('how the cube is held once turns have told', () => {
  it('needs no tilt any more', () => {
    for (const seat of [0, 110, 250]) {
      expect(isReady(check(ASKED, { seat, tilt: 0 }, taught(seat)))).toBe(true);
      for (const front of ['R', 'L', 'B'] as const) expect(check({ up: 'U', front }, { seat, tilt: 5 }, taught(seat))).toMatchObject({ top: true, front: false });
    }
  });

  it('believes a clear tilt if the user has sat down somewhere else', () => {
    expect(isReady(check(ASKED, { seat: 90, tilt: 5 }, taught()))).toBe(false);
    expect(isReady(check(ASKED, { seat: 90, tilt: 30 }, taught()))).toBe(true);
  });
});
