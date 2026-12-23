import { Euler, Quaternion } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { HOLDS, type Hold } from '../src/cube/geometry';
import { HoldSensor, rather, turning, type Held } from '../src/cube/holdSensor';
import { holdIfTipped, parseAlg, resolve } from '../src/cube/notation';
import type { Quaternion as Rotation } from '../src/cube/rotation';
import { sensed } from './trainingApp';

vi.mock('../src/view/cubeView', () => ({}));

const angle = (degrees: number) => (degrees * Math.PI) / 180;
const turned = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(angle(x), angle(y), angle(z)));

describe('how the cube is held', () => {
  it('stays open after a last wide turn only', () => {
    const hold = { up: 'D', front: 'F' } as const;
    const tipped = (alg: string) => holdIfTipped(parseAlg(alg), hold);
    for (const alg of ["R U R' U R U2 R'", "r U R' U' r' F R F'", "x R' U R' D2 x'", "F R U R' U' F'"]) expect(tipped(alg)).toBe(null);
    expect(tipped("F R' F' r U R U' r'")).toEqual(resolve(parseAlg('x'), hold).hold);
    expect(tipped("f R U R' U' f'")).toEqual(resolve(parseAlg('z'), hold).hold);
    expect(tipped("R U r' y")).toEqual(resolve(parseAlg('y'), hold).hold);
  });

  /** Somebody who sits somewhere and tilts the front of the cube up, like most people do. */
  const seat = (heading: number, tilt = 35) => (hold: Hold, lean = 0) => sensed(hold, turned(0, heading, 0), turned(-tilt - lean, 0, 0));
  const best = (all: Held[]) => all.reduce((a, b) => (b.certainty > a.certainty ? b : a));
  const PICTURE: Hold = { up: 'D', front: 'F' };
  const solve = (sensor: HoldSensor, hold: Hold, rotationOf: (hold: Hold) => Rotation, alg: string) => {
    for (const { face } of resolve(parseAlg(alg), hold).turns) sensor.learn(rotationOf(hold), turning(face));
  };

  it('shows in the sensor, wherever the user sits and however they tilt the cube', () => {
    for (const heading of [0, 75, 130, -70]) {
      for (const tilt of [10, 35, 55]) {
        const sensor = new HoldSensor();
        const at = seat(heading, tilt);
        for (let i = 0; i < 3; i++) sensor.learn(at(PICTURE), rather([PICTURE], 0.8));
        for (const hold of HOLDS) expect([heading, tilt, hold, best(sensor.tell([at(hold)], () => 1)).hold]).toEqual([heading, tilt, hold, hold]);
      }
    }
  });

  it('shows in the layers that somebody turns, without any picture to go by', () => {
    for (const hold of [PICTURE, { up: 'D', front: 'R' }, { up: 'F', front: 'U' }] as Hold[]) {
      const sensor = new HoldSensor();
      const at = seat(110);
      solve(sensor, hold, at, "R U R' U' R' F R2 U' R' U' R U R' F'");
      expect(best(sensor.tell([at(hold)], () => 1)).hold).toEqual(hold);
      // From then on, the sensor tells every other way as well.
      for (const other of HOLDS) expect(best(sensor.tell([at(other, 10)], () => 1)).hold).toEqual(other);
    }
  });

  it('is not certain before anybody has turned anything', () => {
    const { certainty } = best(new HoldSensor().tell([seat(20)(PICTURE)], () => 1));
    expect(certainty).toBeLessThan(0.4);
    expect(best(new HoldSensor().tell([seat(20)(PICTURE)], rather([PICTURE])))).toMatchObject({ hold: PICTURE });
  });

  it('is found again after the user has sat down somewhere else', () => {
    const sensor = new HoldSensor();
    for (let i = 0; i < 4; i++) solve(sensor, PICTURE, seat(0), "F R U R' U' F'");
    for (let i = 0; i < 4; i++) solve(sensor, PICTURE, seat(90), "F R U R' U' F'");
    expect(best(sensor.tell([seat(90)(PICTURE)], () => 1)).hold).toEqual(PICTURE);
  });
});
