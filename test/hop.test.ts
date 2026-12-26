import { describe, expect, it } from 'vitest';
import { Player, seeded, SKILLS } from './hopPlayers';
import { applyTurn, applyTurns, SOLVED, type Facelets, type Turn } from '../src/cube/model';
import { BAR, Hop, isHit, levelOf, LIVES, mixTurns, type Leg, type Listener, type Tile } from '../src/game/hop';
import { solveInLegs } from '../src/game/legs';
import { Tempo } from '../src/game/tempo';

/** A run without a page. Its clock only moves when it is told to. */
class Run {
  now = 1000;
  readonly heard: string[] = [];
  readonly legs: Leg[] = [];
  readonly hop: Hop;

  constructor(from: Facelets = SOLVED, seed = 3) {
    const listener: Listener = {
      hit: ({ grade }) => void this.heard.push(grade!), slip: (_, slip) => void this.heard.push(slip), stray: () => void this.heard.push('stray'),
      leg: (leg) => (this.legs.push(leg), void this.heard.push('leg')), over: () => void this.heard.push('over'),
    };
    this.hop = new Hop(from, async (facelets) => solveInLegs(facelets), listener, seeded(seed));
  }
  static async begin(from?: Facelets, seed?: number): Promise<Run> {
    const run = new Run(from, seed);
    run.hop.start(run.now, 0);
    await settle();
    return run;
  }
  get tile(): Tile {
    return this.hop.next!;
  }
  /** Goes on until so many seconds before or after the next tile. */
  async to(off: number): Promise<void> {
    await this.until(this.tile.time + off);
  }
  async until(time: number): Promise<void> {
    while (this.hop.time(this.now) < time - 1e-6 && this.hop.phase === 'play') {
      this.now += Math.min(8, (time - this.hop.time(this.now)) * 1000);
      this.hop.update(this.now);
      await settle();
    }
  }
  turn(turn: Turn = this.asked()): void {
    this.hop.turn(turn, this.now);
  }
  asked(): Turn {
    return { face: this.tile.face, amount: this.tile.way ?? 1 };
  }
}
const settle = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
const MIXED = applyTurns(SOLVED, mixTurns(seeded(9), 14));

describe('a run over the islands', () => {
  it('mixes a solved cube first, and solves a mixed one as it is', async () => {
    expect((await Run.begin()).hop.legs.map(({ kind }) => kind).slice(0, 2)).toEqual(['mix', 'cross']);
    expect((await Run.begin(MIXED)).hop.legs[0].kind).toBe('cross');
    // Two turns of the top start the run.
    const { legs } = (await Run.begin(applyTurn(SOLVED, { face: 'U', amount: 2 }))).hop;
    expect(legs[0].kind).toBe('mix');
    const turns = legs.filter(({ round }) => !round).flatMap(({ tiles }) => tiles).map(({ face, way }): Turn => ({ face, amount: way ?? 2 }));
    expect(turns.reduce(applyTurn, applyTurn(SOLVED, { face: 'U', amount: 2 }))).toBe(SOLVED);
  });

  it('leads through the parts of a solve until the cube is solved, and then to the next one', async () => {
    const { hop } = await Run.begin(MIXED);
    const round = hop.legs.filter((leg) => leg.round === 0);
    const turns = round.flatMap(({ tiles }) => tiles).map(({ face, way }): Turn => ({ face, amount: way ?? 2 }));
    expect(turns.reduce(applyTurn, MIXED)).toBe(SOLVED);
    expect(round[0].kind).toBe('cross');
    expect(['pair', 'oll', 'pll']).toContain(round.at(-1)!.kind);
  });

  it('starts every leg on a full bar, with three free beats before it', async () => {
    const { hop } = await Run.begin();
    let end = 0;
    for (const { start, tiles } of hop.legs) {
      expect(start % BAR).toBe(0);
      expect(tiles[0].beat).toBe(start);
      expect(start - end).toBeGreaterThanOrEqual(4);
      end = tiles.at(-1)!.beat;
    }
  });

  it('gets faster and denser from island to island', () => {
    const levels = Array.from({ length: 45 }, (_, i) => levelOf(i));
    const pace = ({ bpm, perBar }: (typeof levels)[number]) => (perBar * bpm) / 60 / BAR;
    levels.slice(1).forEach((level, i) => {
      expect(level.bpm).toBeGreaterThanOrEqual(levels[i].bpm);
      expect(pace(level)).toBeGreaterThan(pace(levels[i]));
    });
    expect(pace(levels[0])).toBeLessThan(1);
  });

  it('grades a turn by its moment', async () => {
    const run = await Run.begin();
    await run.to(0.02);
    run.turn();
    await run.to(-0.1);
    run.turn();
    expect(run.heard).toEqual(['perfect', 'good']);
    expect(run.hop).toMatchObject({ hits: 2, perfect: 1, streak: 2, lives: LIVES });
    await run.to(-0.23);
    run.turn();
    expect(run.heard.at(-1)).toBe('early');
    await run.to(0.23);
    run.turn();
    expect(run.heard.at(-1)).toBe('late');
    // Both were the right turns, so the way goes on as it is.
    expect(run.hop).toMatchObject({ hits: 2, streak: 0, longest: 2, mistakes: 2, lives: LIVES - 2 });
  });

  it('counts the delay of the cube out', async () => {
    const run = await Run.begin();
    run.hop.delay = 180;
    await run.to(0.19);
    run.turn();
    expect(run.heard).toEqual(['perfect']);
    expect(run.hop.offs[0]).toBeCloseTo(0.01, 2);
  });

  it('asks for the same turn again after a missed one, with time to get ready', async () => {
    const run = await Run.begin();
    const { face, way, time } = run.tile;
    await run.until(time + 0.5);
    expect(run.heard).toEqual(['missed']);
    expect(run.tile).toMatchObject({ face, way });
    expect(run.tile.time - time).toBeGreaterThan(1);
  });

  it('has a wrong turn taken back first', async () => {
    const run = await Run.begin(MIXED);
    const before = run.hop.facelets;
    await run.to(0);
    const { face } = run.tile;
    const wrong: Turn = { face: face === 'U' ? 'F' : 'U', amount: 1 };
    run.turn(wrong);
    expect(run.heard).toEqual(['wrong']);
    expect(run.tile).toMatchObject({ face: wrong.face, way: 3 });
    await run.to(0);
    run.turn();
    expect(run.hop.facelets).toBe(before);
    expect(run.tile.face).toBe(face);
  });

  describe('a half turn', () => {
    const begin = () => Run.begin(applyTurn(SOLVED, { face: 'R', amount: 2 }));
    /** Both quarters, so many seconds from the beat. */
    const both = async (run: Run, first: number, second: number, amount: 1 | 3 = 1) => {
      const { time } = run.tile;
      await run.until(time + first);
      run.turn({ face: 'R', amount });
      await run.until(time + second);
      if (run.hop.next?.begun) run.turn({ face: 'R', amount });
    };

    it('is one tile on one beat, and goes either way', async () => {
      for (const amount of [1, 3] as const) {
        const run = await begin();
        expect(run.hop.leg!.tiles).toMatchObject([{ name: 'R2', way: null }]);
        await both(run, -0.08, 0.09, amount);
        expect(run.heard).toEqual(['perfect', 'leg']);
        expect(run.hop).toMatchObject({ facelets: SOLVED, solves: 1, hits: 1, mistakes: 0 });
      }
    });

    it.each([
      ['right after the beat', 0.05, 0.25, 'perfect'],
      ['right before it', -0.3, -0.06, 'perfect'],
      ['a little late', 0.12, 0.3, 'good'],
      ['slow, but with the beat in between', -0.2, 0.35, 'perfect'],
      ['far too early', -0.5, -0.25, 'early'],
      ['far too late', 0.25, 0.4, 'late'],
    ])('counts as one movement: %s', async (_, first, second, grade) => {
      const run = await begin();
      const turns = run.hop.next!;
      // A first turn may be tried out long before its beat. Only later ones can be far too early.
      turns.isFirst = false;
      await both(run, first, second);
      expect(run.heard[0]).toBe(grade);
      expect(run.hop.facelets).toBe(SOLVED);
    });

    it('needs its second part, the same way', async () => {
      const run = await begin();
      await run.to(0);
      run.turn({ face: 'R', amount: 1 });
      expect(run.heard).toEqual([]);
      await run.until(run.hop.time(run.now) + 1);
      expect(run.heard).toEqual(['missed']);
      // One quarter is left.
      expect(run.tile).toMatchObject({ name: 'R', way: 1 });

      const other = await begin();
      await other.to(0);
      other.turn({ face: 'R', amount: 1 });
      other.turn({ face: 'R', amount: 3 });
      expect(other.heard).toEqual(['wrong']);
      expect(other.hop.leg!.tiles.filter(({ grade }) => !grade)).toMatchObject([{ name: 'R2' }]);
    });

    it('is followed by a free beat for the hand to get back', async () => {
      const { hop } = await Run.begin(MIXED);
      for (const { tiles } of hop.legs) {
        tiles.forEach(({ way, beat }, i) => {
          if (!way && tiles[i + 1]) expect(tiles[i + 1].beat - beat).toBeGreaterThanOrEqual(1);
        });
      }
    });
  });

  it('lets turns in a break pass, and the way still leads to a solved cube', async () => {
    const run = await Run.begin(MIXED);
    await run.until(1);
    run.turn({ face: 'B', amount: 1 });
    expect(run.heard).toEqual(['stray']);
    expect(run.hop.lives).toBe(LIVES);
    expect(run.hop.leg!.tiles.map(({ face, way }): Turn => ({ face, amount: way ?? 2 })).reduce(applyTurn, run.hop.facelets)).toBe(
      solveInLegs(MIXED)[0].turns.reduce(applyTurn, MIXED),
    );
  });

  it('puts a spare sticker on the last turn of every part, as long as one is lost', async () => {
    const run = await Run.begin();
    const spares = () => run.hop.legs.slice(run.hop.legs.indexOf(run.hop.leg!)).map(({ tiles }) => tiles.map(({ hasSpare }, i) => hasSpare && i === tiles.length - 1).filter(Boolean).length);
    expect(run.hop.legs.flatMap(({ tiles }) => tiles).some(({ hasSpare }) => hasSpare)).toBe(false);
    await run.to(0.5);
    expect(run.hop.lives).toBe(LIVES - 1);
    expect(spares().every((count) => count === 1)).toBe(true);
    while (!run.tile.hasSpare) {
      await run.to(0);
      run.turn();
    }
    expect(run.hop.lives).toBe(LIVES - 1);
    await run.to(0);
    run.turn();
    expect(run.hop.lives).toBe(LIVES);
    expect(spares().every((count) => count === 0)).toBe(true);
  });

  it('knows which turns had enough time to tell how late somebody is', async () => {
    const { hop } = await Run.begin(MIXED);
    const { tiles } = hop.leg!;
    expect(hop.hadTime(tiles.find(({ way }) => way)!)).toBe(true);
    expect(tiles.filter(({ way }) => !way).some((tile) => hop.hadTime(tile))).toBe(false);
  });

  it('is over after nine mistakes', async () => {
    const run = await Run.begin();
    await run.until(200);
    expect(run.heard.filter((word) => word === 'missed')).toHaveLength(LIVES);
    expect(run.heard.at(-1)).toBe('over');
    const { phase, lives } = run.hop;
    expect({ phase, lives }).toEqual({ phase: 'over', lives: 0 });
    expect(run.hop.time(run.now + 5000)).toBe(run.hop.time(run.now));
  });

  it('stands still in a break, and leaves time to get ready afterwards', async () => {
    const run = await Run.begin();
    await run.to(-0.05);
    run.hop.pause(run.now);
    const time = run.hop.time(run.now);
    run.now += 60_000;
    run.hop.update(run.now);
    expect(run.hop.time(run.now)).toBe(time);
    run.hop.goOn(run.now);
    expect(run.tile.time - run.hop.time(run.now)).toBeGreaterThan(1);
    expect(run.heard).toEqual([]);
  });

  it('finds a new way if the cube corrects its position', async () => {
    const run = await Run.begin(MIXED);
    const other = applyTurns(SOLVED, mixTurns(seeded(5), 9));
    run.hop.correct(other);
    await settle();
    const turns = run.hop.legs.filter(({ round }) => round === 0).flatMap(({ tiles }) => tiles).map(({ face, way }): Turn => ({ face, amount: way ?? 2 }));
    expect(turns.reduce(applyTurn, other)).toBe(SOLVED);
  });
});

describe('beats and seconds', () => {
  it('belong together, whatever the tempo', () => {
    const tempo = new Tempo(120);
    tempo.change(8, 60);
    expect([4, 8, 10].map((beat) => tempo.timeOf(beat))).toEqual([2, 4, 6]);
    expect([2, 4, 6].map((time) => tempo.beatOf(time))).toEqual([4, 8, 10]);
    tempo.change(12, 120);
    tempo.forget(8);
    expect(tempo.bpmAt(20)).toBe(60);
  });

  // The next solve is added while the last one is still under way, and mistakes move everything.
  it.each([[0, 1], [1, 2], [1, 3], [2, 4]])('stay together through a whole run (player %i)', async (skill, seed) => {
    const run = await Run.begin(MIXED, seed);
    const player = new Player(SKILLS[skill], seeded(seed));
    let [before, version] = [0, -1];
    for (let i = 0; i < 40_000 && run.hop.phase === 'play'; i++) {
      run.now += 10;
      run.hop.update(run.now);
      player.play(run.hop, run.now);
      if (i % 5 === 0) await settle();
      if (run.hop.phase !== 'play') break;
      const beat = run.hop.beat(run.now);
      if (beat <= before) throw new Error(`Time went back from beat ${before} to ${beat}`);
      before = beat;
      if (run.hop.version === version) continue;
      version = run.hop.version;
      for (const [tile] of run.hop.tilesFrom(beat + 1)) expect(tile.time).toBeCloseTo(run.hop.tempo.timeOf(tile.beat), 6);
    }
    const { hop } = run;
    expect(hop.phase).toBe('over');
    const all = hop.legs.flatMap(({ tiles }) => tiles);
    expect(all.filter(isHit)).toHaveLength(hop.hits);
    expect(all.filter(isHit).every(({ off }) => Math.abs(off) <= levelOf(0).good)).toBe(true);
    expect(hop.legs.slice(0, 6).map(({ start }) => Math.round(hop.tempo.bpmAt(start)))).toEqual(hop.legs.slice(0, 6).map(({ bpm }) => bpm));
  });
});
