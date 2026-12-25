import { describe, expect, it } from 'vitest';
import { FACES } from '../src/cube/geometry';
import { lookOf, LOOKS, SECTION, stageOf, tilesOf } from '../src/view/looks';

describe('the looks of the tunnel', () => {
  it('follow each other the further somebody gets', () => {
    expect(LOOKS[0].from).toBe(0);
    LOOKS.slice(1).forEach(({ from }, i) => expect(from).toBeGreaterThan(LOOKS[i].from));
    LOOKS.forEach((look, i) => {
      expect(lookOf(stageOf(look.from))).toBe(look);
      if (i) expect(stageOf(look.from - 1)).toBe(i - 1);
    });
  });

  it('go on after the last one, without the first and never the same twice in a row', () => {
    let last = lookOf(stageOf(0));
    for (let points = 1; points < 600; points++) {
      const stage = stageOf(points);
      expect(stage).toBeGreaterThanOrEqual(stageOf(points - 1));
      if (stage === stageOf(points - 1)) continue;
      const look = lookOf(stage);
      expect(look).not.toBe(last);
      expect(look).not.toBe(LOOKS[0]);
      last = look;
    }
    expect(stageOf(600)).toBeGreaterThan(LOOKS.length + 10);
  });

  it('fill every section without leaving the tunnel', () => {
    for (const look of LOOKS) {
      for (const section of [0, 1, 2, 7]) {
        const tiles = tilesOf(look, section, false, Math.random);
        expect(tiles.length).toBeGreaterThan(5);
        for (const { along, color, width, depth } of tiles) {
          expect(FACES).toContain(color);
          expect(width * depth).toBeGreaterThan(0);
          expect(along).toBeGreaterThanOrEqual(0);
          expect(along).toBeLessThanOrEqual(SECTION);
        }
      }
    }
  });
});
