import { Euler, Quaternion } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { HOLDS, sameHold } from '../src/cube/geometry';
import { holdIfTipped, parseAlg, resolve } from '../src/cube/notation';
import { holdBySensor } from '../src/cube/rotation';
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

  it('shows in the sensor, wherever the user sits and however they tilt the cube', () => {
    const viewers = [turned(0, 0, 0), turned(0, 130, 0), turned(20, -70, 5)];
    const tilts = [turned(0, 0, 0), turned(25, 10, 0), turned(-25, 0, 10)];
    for (const before of HOLDS) {
      for (const alg of ["F R' F' r U R U' r'", "f R U R' U' f'", "R U R' U' M' U R U' r'"]) {
        const moves = parseAlg(alg);
        const holds: [typeof before, typeof before] = [resolve(moves, before).hold, holdIfTipped(moves, before)!];
        expect(sameHold(...holds)).toBe(false);
        for (const viewer of viewers) {
          for (const tilt of tilts) for (const held of holds) expect(holdBySensor([{ hold: before, rotation: sensed(before, viewer) }], sensed(held, viewer, tilt), holds)).toBe(held);
        }
      }
    }
  });

  it('is found among all holds from several solves, each with a tilt of its own', () => {
    const viewer = turned(10, 200, 0);
    const known = [turned(20, 0, 0), turned(-15, 15, 0), turned(0, -20, 10)].map((tilt, i) => ({ hold: HOLDS[i * 7], rotation: sensed(HOLDS[i * 7], viewer, tilt) }));
    for (const hold of HOLDS) for (const tilt of [turned(0, 0, 0), turned(20, 10, 0), turned(-20, 0, 10)]) expect(holdBySensor(known, sensed(hold, viewer, tilt))).toBe(hold);
  });

  it('stays open halfway between two ways', () => {
    const hold = { up: 'D', front: 'F' } as const;
    const moves = parseAlg("F R' F' r U R U' r'");
    // Clockwise as seen from the right.
    const halfway = (degrees: number) => holdBySensor([{ hold, rotation: sensed(hold) }], sensed(hold, undefined, turned(-degrees, 0, 0)), [hold, holdIfTipped(moves, hold)!]);
    expect([halfway(20), halfway(45), halfway(70)]).toEqual([hold, null, holdIfTipped(moves, hold)]);
  });
});
