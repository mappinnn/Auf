import { describe, expect, it } from 'vitest';
import { Player, seeded, SKILLS } from './hopPlayers';
import { applyTurn, applyTurns, SOLVED, type Facelets, type Turn } from '../src/cube/model';
import { BAR, Hop, isHit, levelOf, LIVES, mixTurns, ROW, spread, type Leg, type Listener, type Tile } from '../src/game/hop';
import { solveInLegs, tidy } from '../src/game/legs';
import { SOLVED_CUBE } from '../src/game/points';
import { Tempo } from '../src/game/tempo';
import { blindIn, tideOf, TIDES, triggersIn } from '../src/game/tides';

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
const alg = (text: string) => text.split(' ').map(([face, much]) => ({ face, amount: much === '2' ? 2 : much ? 3 : 1 }) as Turn);
const MIXED = applyTurns(SOLVED, mixTurns(seeded(9), 14));

describe('a run over the islands', () => {
  it('always has something to turn, even if a solution is the mix turned back', async () => {
    for (const seed of [172, 528, 609, 1602, 1798]) {
      expect(tidy([{ kind: 'mix', name: '', turns: mixTurns(seeded(seed)) }, ...solveInLegs(applyTurns(SOLVED, mixTurns(seeded(seed))))]), `${seed}`).toEqual([]);
      const { hop } = await Run.begin(SOLVED, seed);
      expect(hop.legs[0].kind, `${seed}`).toBe('mix');
      expect(hop.next, `${seed}`).toBeTruthy();
    }
  });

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
    // After that, no hand is any faster.
    const levels = Array.from({ length: 30 }, (_, i) => levelOf(i));
    const pace = ({ bpm, perBar }: (typeof levels)[number]) => (perBar * bpm) / 60 / BAR;
    levels.slice(1).forEach((level, i) => {
      expect(level.bpm).toBeGreaterThanOrEqual(levels[i].bpm);
      expect(pace(level)).toBeGreaterThan(pace(levels[i]));
    });
    expect(pace(levels[0])).toBeLessThan(1.2);
    // A solve has eight parts, and after two of them it is really fast.
    expect(pace(levels[16])).toBeGreaterThan(3);
  });

  it('grades a turn by its moment', async () => {
    const run = await Run.begin();
    await run.to(0.02);
    run.turn();
    await run.to(-0.1);
    run.turn();
    expect(run.heard).toEqual(['perfect', 'good']);
    expect(run.hop).toMatchObject({ hits: 2, perfect: 1, streak: 2, lives: LIVES, points: { total: 200 } });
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

  it('waits for a turn that is still on its way from the cube, also when the next one is close', async () => {
    const run = await Run.begin();
    const { hop } = run;
    const [one, two] = hop.leg!.tiles.slice(1);
    await run.to(0);
    run.turn();
    two.time = one.time + 0.24;
    // It was made on the beat, but the message needs 0.2 seconds.
    hop.update(hop['startedAt'] + (one.time + 0.2) * 1000);
    expect(one.grade).toBeNull();
    hop.turn({ face: one.face, amount: one.way! }, hop['startedAt'] + one.time * 1000);
    expect(one.grade).toBe('perfect');
    expect(hop.lives).toBe(LIVES);
  });

  it('gives a sticker back for a long row of right turns, and shows from afar where', async () => {
    const run = await Run.begin();
    const { hop } = run;
    const spares = () => hop.legs.flatMap(({ tiles }) => tiles).filter(({ hasSpare, grade }) => hasSpare && !grade);
    const play = async () => {
      const { tile } = run;
      await run.to(0);
      run.turn();
      if (!tile.way) run.turn({ face: tile.face, amount: 1 });
    };
    expect(spares()).toEqual([]);
    expect(hop.untilSpare).toBeNull();
    await run.to(0.5);
    await run.to(0.5);
    expect(hop.lives).toBe(LIVES - 2);
    // Two are lost, so two lie on the way.
    const left = hop.legs.flatMap(({ tiles }) => tiles).filter(({ grade }) => !grade);
    expect(spares()[0]).toBe(left[ROW - 1]);
    expect(spares()[1]).toBe(left[2 * ROW - 1]);
    for (let i = 0; i < 5; i++) await play();
    expect(hop.untilSpare).toBe(ROW - 5);
    // A mistake puts it further away.
    await run.to(0.5);
    expect(hop.untilSpare).toBe(ROW);
    for (let i = 0; i < ROW - 1; i++) await play();
    expect(hop).toMatchObject({ lives: LIVES - 3, streak: ROW - 1 });
    expect(run.tile.hasSpare).toBe(true);
    await play();
    expect(hop).toMatchObject({ lives: LIVES - 2, streak: ROW });
    expect(hop.untilSpare).toBe(ROW);
  });

  it('knows which turns had enough time to tell how late somebody is', async () => {
    const { hop } = await Run.begin(MIXED);
    const { tiles } = hop.leg!;
    expect(hop.hadTime(tiles.find(({ way }) => way)!)).toBe(true);
    expect(tiles.filter(({ way }) => !way).some((tile) => hop.hadTime(tile))).toBe(false);
  });

  it('gives nothing for turns in a break, and knows the way after them', async () => {
    const run = await Run.begin(applyTurns(SOLVED, alg("R U' F'")));
    const { hop } = run;
    await run.to(0);
    run.turn();
    expect(hop.points.total).toBe(150);
    hop.pause(run.now);
    // The rest of the solve, and half a turn more to go on.
    while (hop.next && hop.leg!.round === 0) run.turn();
    hop.turn({ face: 'U', amount: 2 }, run.now);
    expect(hop).toMatchObject({ solves: 0, points: { total: 150 } });
    hop.goOn(run.now);
    await run.until(hop.time(run.now) + 0.1);
    const left = hop.legs.filter(({ round }) => round === 1).flatMap(({ tiles }) => tiles).map(({ face, way }): Turn => ({ face, amount: way ?? 2 }));
    expect(left.length).toBeGreaterThan(20);
    expect(left.reduce(applyTurn, hop.facelets)).toBe(SOLVED);
    expect(run.tile.time).toBeGreaterThan(hop.time(run.now));
  });

  it('is solved with a last turn that comes too late, without a word about the beat', async () => {
    const run = await Run.begin(applyTurns(SOLVED, alg('F U')));
    await run.to(0);
    run.turn();
    const last = run.asked();
    const { tile } = run;
    await run.until(tile.time + 0.6);
    expect(run.heard).toEqual(['perfect', 'missed']);
    run.turn(last);
    expect(run.heard).toEqual(['perfect', 'missed', 'leg']);
    expect(run.hop).toMatchObject({ solves: 1, hits: 1, points: { total: 150 + SOLVED_CUBE } });
  });

  it('never begins a cross with the side that has mixed the cube last', async () => {
    for (let seed = 1; seed < 40; seed++) {
      const { legs } = (await Run.begin(SOLVED, seed)).hop;
      expect(legs[1].tiles[0].face).not.toBe(legs[0].tiles.at(-1)!.face);
      const turns = legs.filter(({ round }) => !round).flatMap(({ tiles }) => tiles).map(({ face, way }): Turn => ({ face, amount: way ?? 2 }));
      expect(turns.reduce(applyTurn, SOLVED)).toBe(SOLVED);
    }
  });

  it('can be stopped at any time, also in a break', async () => {
    const run = await Run.begin();
    await run.to(0);
    run.turn();
    run.hop.pause(run.now);
    const time = run.hop.time(run.now);
    run.now += 4000;
    run.hop.stop(run.now);
    expect(run.hop).toMatchObject({ phase: 'over', isPaused: false, lives: LIVES });
    expect(run.hop.time(run.now + 5000)).toBeCloseTo(time, 9);
    expect(run.heard.at(-1)).toBe('over');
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

  it('still knows how far it has got until there is one', async () => {
    const run = await Run.begin(MIXED);
    const { hop } = run;
    while (hop.leg!.index < 2 || !hop.leg!.tiles[0].grade) {
      await run.to(0);
      const { way } = run.tile;
      run.turn();
      if (!way) run.turn();
      hop.update(run.now);
      if (!hop['isAsking']) await settle();
    }
    const { index } = hop.leg!;
    hop.correct(applyTurn(hop.facelets, { face: 'F', amount: 1 }));
    expect(hop.leg).toBeUndefined();
    expect(hop.reached!.index).toBe(index);
  });

  it('also finds one if that happens while the next solve is being worked out', async () => {
    const run = await Run.begin(MIXED);
    const { hop } = run;
    // Nearly done with the first solve, so the game asks for the next one.
    while (hop['at'] < hop.legs.length - 3) {
      await run.to(0);
      if (hop['at'] >= hop.legs.length - 3) break;
      const { way } = run.tile;
      run.turn();
      if (!way) run.turn();
      hop.update(run.now);
      if (!hop['isAsking']) await settle();
    }
    expect(hop['isAsking']).toBe(true);
    const other = applyTurn(hop.facelets, { face: 'F', amount: 1 });
    hop.correct(other);
    await settle();
    const { round } = hop.leg!;
    const turns = hop.legs.filter((leg) => leg.round === round).flatMap(({ tiles }) => tiles).filter(({ grade }) => !grade).map(({ face, way }): Turn => ({ face, amount: way ?? 2 }));
    expect(turns.reduce(applyTurn, other)).toBe(SOLVED);
  });

  it('never lets another song begin in a trigger or right after a half turn', async () => {
    const { hop } = await Run.begin(MIXED);
    const tiles = hop.legs.flatMap((leg) => leg.tiles);
    const bar = hop.leg!.start + BAR;
    const next = tiles.find(({ beat }) => beat >= bar)!;
    const before = tiles[tiles.indexOf(next) - 1];
    Object.assign(next, { trigger: null });
    Object.assign(before, { way: 1, beat: bar - 0.5 });
    expect(hop.canRetune(bar)).toBe(true);
    before.way = null;
    expect(hop.canRetune(bar)).toBe(false);
    before.beat = bar - 1;
    expect(hop.canRetune(bar)).toBe(true);
    next.trigger = 1;
    expect(hop.canRetune(bar)).toBe(false);
    next.trigger = 0;
    expect(hop.canRetune(bar)).toBe(true);
  });
});

describe('special tiles', () => {
  const [first, blind, rip, spring] = TIDES;

  it('are triggers: a slot is opened, the top turned and the slot closed again', () => {
    const found = (text: string, tide = rip) => [...triggersIn(alg(text), tide)];
    expect(found("U R U R' F2")).toEqual([[1, 3]]);
    expect(found("R U R' U' R U R'")).toEqual([[0, 4], [4, 3]]);
    // The first tide has short ones only, and one for each part.
    expect(found("R U R' U' R U R'", first)).toEqual([[0, 3]]);
    // Not without a new grip, not with a half turn, and not without going back.
    for (const text of ["B U B'", "R U2 R'", 'R U R', "R D R'", "R U L'"]) expect(found(text)).toEqual([]);
  });

  it('go twice as fast as the beat, and stay in one piece', () => {
    const turns = alg("U R U R' U' F' U' F U2 R U' R' L D2 R U R' U'");
    for (let perBar = 2; perBar < 8; perBar += 0.25) {
      for (const from of [0, 2, 8]) {
        const tiles = spread(turns, from, perBar, { triggers: 9, tide: rip });
        expect(tiles.map(({ name }) => name)).toEqual(turns.map(({ face, amount }) => face + ['', '', '2', "'"][amount]));
        expect(tiles[0].beat).toBe(from);
        tiles.slice(1).forEach(({ beat, trigger }, i) => {
          expect(beat).toBeGreaterThan(tiles[i].beat);
          if (trigger) expect(beat - tiles[i].beat).toBe(0.5);
          if (!tiles[i].way) expect(beat - tiles[i].beat).toBeGreaterThanOrEqual(1);
        });
        // As long as there is room, every one begins on a full beat.
        if (perBar <= 4) for (const { beat, trigger } of tiles) if (trigger === 0) expect(beat % 1).toBe(0);
        // With seven turns in a bar, everything is as fast as a trigger, so there is nothing special about it.
        if (perBar < 5.5) expect(tiles.filter(({ trigger }) => trigger === 0)).toHaveLength(4);
      }
    }
  });

  it('keep the pace, with triggers or without', () => {
    const turns = Array.from({ length: 12 }, () => alg("R U R' F D' L U F'")).flat();
    for (const perBar of [2, 2.5, 3, 4, 5]) {
      const length = (triggers: number) => spread(turns, 0, perBar, { triggers, tide: rip }).at(-1)!.beat;
      expect(Math.abs(length(9) / length(0) - 1), `${perBar} in a bar`).toBeLessThan(0.12);
    }
  });

  it('are blind ones, never two in a row, at the start of a part or in a trigger', () => {
    const turns = alg("U R U R' D F L2 D' B U2 L F' D R2");
    for (let seed = 0; seed < 40; seed++) {
      const places = [...blindIn(turns, blind, 0, seeded(seed))].map((after) => turns.length - 1 - after).sort((a, b) => a - b);
      expect(places.length).toBeGreaterThan(2);
      expect(places[0]).toBeGreaterThan(3); // R U R' is a trigger
      places.slice(1).forEach((place, i) => expect(place - places[i]).toBeGreaterThan(1));
    }
    expect(blindIn(turns, first, 0, seeded(1)).size).toBe(0);
    expect(blindIn(turns, first, 1, seeded(1)).size).toBe(1);
    expect(blindIn(alg('R U'), spring, 3, seeded(1)).size).toBe(0);
  });

  it('come with the first solve already, and each solve is another tide', async () => {
    for (let seed = 0; seed < 12; seed++) {
      const { hop } = await Run.begin(SOLVED, seed);
      const [mix, cross] = hop.legs;
      expect(mix.tide.name).toBe('First tide');
      expect(mix.tiles.filter(({ trigger }) => trigger === 0)).toHaveLength(1);
      expect(cross.tiles.filter(({ isBlind }) => isBlind)).toHaveLength(cross.tiles.length > 2 ? 1 : 0);
    }
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((round) => tideOf(round).name)).toEqual(['First tide', 'Blind tide', 'Rip tide', 'Spring tide', 'Blind tide', 'Rip tide', 'Spring tide', 'Blind tide']);
  });

  it('can be seen for a while before they go dark, also after a mistake', async () => {
    const run = await Run.begin(MIXED, 4);
    for (let i = 0; i < 6; i++) {
      await run.to(0.5);
      const { leg } = run.hop;
      const beat = leg!.tiles.find(({ grade }) => !grade)!.beat;
      for (const tile of leg!.tiles) if (tile.isBlind && !tile.grade) expect(tile.beat - beat).toBeGreaterThanOrEqual(4);
    }
  });

  it('bring twice as many points for a clean trigger', async () => {
    const run = await Run.begin(applyTurns(SOLVED, alg("R U' R'")));
    for (let i = 0; i < 3; i++) {
      await run.to(0);
      run.turn();
    }
    // The cube is solved after it, too.
    expect(run.hop.solves).toBe(1);
    expect(run.hop.points.total).toBe(6 * 150 + SOLVED_CUBE);
  });

  it('praise a trigger only if all of it was right', async () => {
    const run = await Run.begin(applyTurns(SOLVED, alg("R U' R'")));
    expect(run.hop.leg!.tiles.map(({ trigger }) => trigger)).toEqual([0, 1, 2]);
    const heard: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      const { tile } = run;
      await run.to(0);
      const ends = run.hop.endsTrigger.bind(run.hop);
      const { listener } = run.hop as unknown as { listener: Listener };
      listener.hit = () => void heard.push(ends(tile));
      run.turn();
    }
    expect(heard).toEqual([false, false, true]);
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
