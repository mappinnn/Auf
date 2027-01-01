import { describe, expect, it } from 'vitest';
import { applyTurns, SOLVED } from '../src/cube/model';
import { Hop, mixTurns } from '../src/game/hop';
import { solveInLegs } from '../src/game/legs';
import { heightOf, placeOf, Road, stopsOf } from '../src/view/islands/road';
import { Player, seeded, SKILLS } from './hopPlayers';

const quiet = { hit() {}, slip() {}, stray() {}, leg() {}, over() {} };
/** A screen with 120 pictures per second. */
const FRAME = 1000 / 120;

/** Somebody who makes many mistakes plays, and every picture is looked at. */
async function watch(seed: number, look: (hop: Hop, now: number) => void, seconds = 70): Promise<Hop> {
  const random = seeded(seed);
  const hop = new Hop(applyTurns(SOLVED, mixTurns(random, 14)), async (from) => solveInLegs(from), quiet, random);
  const player = new Player({ ...SKILLS[2], slips: 0.12 }, random);
  hop.start(0);
  for (let now = 0; hop.phase === 'play' && now < seconds * 1000; now += FRAME) {
    hop.update(now);
    player.play(hop, now);
    look(hop, now);
    if (!hop.next) for (let i = 0; i < 6; i++) await Promise.resolve();
  }
  return hop;
}

describe('the way of the cube', () => {
  it('never jumps, also not after a mistake', async () => {
    let mistakes = 0;
    /** The farthest that the cube goes to the side in a picture, and the same without the way over to a new road. */
    let [most, bare] = [0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const road = new Road();
      let [last, before] = [null as null | { x: number; y: number }, null as null | number];
      const hop = await watch(seed, (hop, now) => {
        const beat = hop.beat(now);
        road.lay(hop, beat, now / 1000);
        const place = road.at(beat, now / 1000);
        const { x } = placeOf(stopsOf(hop), beat);
        if (last) most = Math.max(most, Math.abs(place.x - last.x));
        if (before !== null) bare = Math.max(bare, Math.abs(x - before));
        expect(place.y).toBeGreaterThanOrEqual(0);
        [last, before] = [place, x];
      });
      mistakes += hop.mistakes;
    }
    expect(mistakes).toBeGreaterThan(60);
    // A tile is two units wide.
    expect(bare).toBeGreaterThan(0.2);
    expect(most).toBeLessThan(0.09);
  });

  it('does not change how high the cube is all of a sudden', async () => {
    let most = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const road = new Road();
      let last: number | null = null;
      await watch(seed, (hop, now) => {
        const beat = hop.beat(now);
        road.lay(hop, beat, now / 1000);
        const { y } = road.at(beat, now / 1000);
        if (last !== null) most = Math.max(most, Math.abs(y - last));
        last = y;
      });
    }
    expect(most).toBeLessThan(0.3);
  });

  it('lands on every tile exactly on its beat', async () => {
    let landed = 0;
    const road = new Road();
    await watch(3, (hop, now) => {
      const beat = hop.beat(now);
      const isNew = road.lay(hop, beat, now / 1000);
      const { next } = hop;
      if (isNew || !next || Math.abs(next.beat - beat) > 0.01) return;
      const stop = road.laid.find(({ stop }) => stop.tile === next)!.stop;
      expect(Math.abs(road.at(next.beat, now / 1000).x - stop.x)).toBeLessThan(0.02);
      expect(road.at(next.beat, now / 1000).y).toBeLessThan(0.05);
      landed++;
    });
    expect(landed).toBeGreaterThan(10);
  });

  it('keeps the stones that the cube has passed where they were', async () => {
    const road = new Road();
    const seen = new Map<number, number>();
    await watch(5, (hop, now) => {
      const beat = hop.beat(now);
      if (!road.lay(hop, beat, now / 1000)) return;
      for (const { stop } of road.laid) {
        if (stop.beat > beat || stop.tile || stop.island) continue;
        if (seen.has(stop.beat)) expect(stop.x).toBe(seen.get(stop.beat));
        seen.set(stop.beat, stop.x);
      }
    });
    expect(seen.size).toBeGreaterThan(10);
  });

  it('forgets what lies far behind', async () => {
    const road = new Road();
    let most = 0;
    await watch(7, (hop, now) => {
      road.lay(hop, hop.beat(now), now / 1000);
      most = Math.max(most, (road as unknown as { born: Map<string, unknown> }).born.size);
    });
    expect(most).toBeLessThan(400);
  });

  it('jumps higher where it jumps further', () => {
    expect(heightOf({ part: 0.5, long: 2 })).toBeGreaterThan(heightOf({ part: 0.5, long: 1 }));
    expect(heightOf({ part: 0, long: 1 })).toBe(0);
    expect(heightOf({ part: 1, long: 1 })).toBe(0);
  });
});
