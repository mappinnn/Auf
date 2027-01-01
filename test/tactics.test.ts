import { describe, expect, it } from 'vitest';
import { ALL_TURNS } from '../src/cross/table';
import { setById } from '../src/algs/library';
import { FACES, HOLDS, type Face } from '../src/cube/geometry';
import { applyTurn, applyTurns, invert, SOLVED, type Facelets } from '../src/cube/model';
import { parseAlg, resolve } from '../src/cube/notation';
import { CROSS_VIEWS, isPieceHome, isSlotSolved } from '../src/cube/pieces';
import { isRealCube } from '../src/cube/validate';
import { holdFor, isJoined } from '../src/guide/pairs';
import { turnTopFirst } from '../src/train/guide';
import { isGoal, makePuzzle, puzzleFrom, type Puzzle } from '../src/tactics/puzzle';
import type { TacticTry } from '../src/data/records';
import { FIRST_RATING, nextRating, nextWish, ratingOf, ratingsOf, streakOf, triesOn } from '../src/tactics/rating';
import { dayOf } from '../src/train/review';
import { homeWays } from '../src/tactics/search';
import { TacticTrainer } from '../src/tactics/trainer';
import { THEME_IDS, THEMES, type Theme } from '../src/tactics/themes';

const lengths = (theme: Theme) => Object.keys(THEMES[theme].levels).map(Number);

/** Whether the goal can be reached with fewer turns, without any clever table. */
function hasShorterWay(puzzle: Puzzle, most: number): boolean {
  let layer = new Set<Facelets>([puzzle.start]);
  for (let i = 0; i <= most; i++) {
    for (const position of layer) if (isGoal(position, puzzle)) return true;
    if (i === most) break;
    const next = new Set<Facelets>();
    for (const position of layer) for (const turn of ALL_TURNS) next.add(applyTurn(position, turn));
    layer = next;
  }
  return false;
}

describe.each(THEME_IDS)('puzzles of the kind "%s"', (theme) => {
  it.each(lengths(theme))('are solved in %i turns, and every solution works', (turns) => {
    for (let i = 0; i < 4; i++) {
      const cross = FACES[i === 0 ? 0 : Math.floor(Math.random() * 6)];
      const puzzle = makePuzzle({ theme, turns, cross });
      expect(puzzle.turns).toBe(turns);
      expect(isRealCube(puzzle.start)).toBe(true);
      expect(isGoal(puzzle.start, puzzle)).toBe(false);
      expect(puzzle.solutions.length).toBeGreaterThan(0);
      for (const way of puzzle.solutions) {
        expect(way).toHaveLength(turns);
        expect(isGoal(applyTurns(puzzle.start, way), puzzle)).toBe(true);
        // On the way there, the goal isn't reached earlier.
        for (let n = 1; n < turns; n++) expect(isGoal(applyTurns(puzzle.start, way.slice(0, n)), puzzle)).toBe(false);
      }
      expect(puzzle.level).toBeGreaterThan(300);
      expect(puzzleFrom(JSON.parse(JSON.stringify(puzzle)))).toMatchObject({ turns, level: puzzle.level });
    }
  });

  it('have no shorter way', () => {
    const turns = lengths(theme)[1];
    for (let i = 0; i < 3; i++) expect(hasShorterWay(makePuzzle({ theme, turns, cross: 'U' }), Math.min(2, turns - 1))).toBe(false);
  });
});

const attempt = (change: Partial<TacticTry> = {}): TacticTry => ({
  id: crypto.randomUUID(), date: '2026-12-22T10:00:00', theme: 'cross', turns: 2, level: 700, solved: true, start: SOLVED, cross: 'U', ...change,
});
const day = (date: string) => dayOf(Date.parse(`${date}T12:00:00`));
const on = (day: string, count: number) => Array.from({ length: count }, () => attempt({ date: `${day}T12:00:00` }));

describe('the goals', () => {
  it('want a pair with both pieces on top', () => {
    // Every start and all positions two turns around it: the search and the goal agree on what is together.
    for (let i = 0; i < 40; i++) {
      const puzzle = makePuzzle({ theme: 'pair', turns: 3 + (i % 2), cross: 'U' });
      expect(isGoal(puzzle.start, puzzle)).toBe(false);
      expect(hasShorterWay(puzzle, 1)).toBe(false);
    }
    // In some cases, corner and edge are together, but stand upright: only the corner is on top.
    const slot = CROSS_VIEWS.U.slots[0];
    const open = applyTurns(SOLVED, [{ face: slot.faces[0], amount: 1 }]);
    const upright = setById('f2l').cases.flatMap((item) =>
      [0, 1, 2, 3].map((top) => applyTurns(SOLVED, invert(resolve(turnTopFirst(parseAlg(item.algs[0]), top), holdFor(slot, 'D')).turns))),
    ).filter((position) => isJoined(position, slot) && slot.edge.stickers.every((i) => slot.edge.faces.includes(position[i] as Face)));
    expect(upright.length).toBeGreaterThan(0);
    for (const position of upright) expect(isGoal(position, { theme: 'pair', start: open, cross: 'U', slot: slot.faces })).toBe(false);
  });
});

describe('a puzzle in the hands', () => {
  it('shows in colour what it is about and what has to stay', () => {
    for (const theme of THEME_IDS) {
      for (let i = 0; i < 6; i++) {
        const puzzle = makePuzzle({ theme, turns: lengths(theme)[i % lengths(theme).length], cross: FACES[i] });
        const trainer = new TacticTrainer(() => {});
        const { crossEdges, slots, top } = CROSS_VIEWS[puzzle.cross];
        trainer.begin(puzzle, { up: top, front: HOLDS.find(({ up }) => up === top)!.front }, true);
        const { lit } = trainer;
        if (theme === 'solve') expect(lit).toBeNull();
        else if (theme === 'cross') expect(lit).toEqual(crossEdges);
        else {
          const wanted = slots.filter((slot) => isSlotSolved(puzzle.start, slot) || slot.faces.every((face) => puzzle.slot!.includes(face)));
          expect(new Set(lit)).toEqual(new Set([...crossEdges, ...wanted.flatMap(({ corner, edge }) => [corner, edge])]));
          const before = [...lit!];
          trainer.turn(puzzle.solutions[0][0], 0);
          expect(trainer.lit).toEqual(before);
        }
      }
    }
  });

  const [up, front, right] = (['U', 'F', 'R'] as const).map((face) => ({ face, amount: 1 as const }));
  const begin = () => {
    const trainer = new TacticTrainer(() => {});
    const start = applyTurns(SOLVED, [up, front, right, up, front].reverse().map((turn) => ({ ...turn, amount: 3 })));
    // The user sees the raw layer U as the bottom.
    trainer.begin({ theme: 'solve', turns: 5, level: 0, start, cross: 'U', solutions: [[up, front, right, up, front]] } as unknown as Puzzle, { up: 'D', front: 'F' }, true);
    return trainer;
  };

  it('is back at its start after a full turn, even if the turn before was the same', () => {
    for (const before of [[], [front], [up], [front, up], [{ ...up, amount: 3 as const }]]) {
      const trainer = begin();
      before.forEach((turn) => trainer.turn(turn, 0));
      for (let i = 1; i <= 4; i++) trainer.turn(up, i * 150);
      expect(trainer).toMatchObject({ turns: [], position: trainer.puzzle!.start, phase: 'try' });
      // A turn of the same layer a moment later is meant.
      trainer.turn(up, 2000);
      expect(trainer.turns).toEqual([up]);
      for (const turn of [front, right, up, front]) trainer.turn(turn, 2100);
      expect(trainer.isSolved).toBe(true);
    }
  });
});

describe('the rating', () => {
  it('rises with solved puzzles, more with hard ones, and falls with missed ones', () => {
    const easy = nextRating(1000, 700, true, 50);
    const hard = nextRating(1000, 1300, true, 50);
    expect(easy).toBeGreaterThan(1000);
    expect(hard).toBeGreaterThan(easy);
    expect(nextRating(1000, 700, false, 50)).toBeLessThan(nextRating(1000, 1300, false, 50));
    expect(nextRating(300, 2000, false, 0)).toBe(300);
    expect(ratingsOf([])).toEqual([]);
    expect(ratingOf([])).toBe(FIRST_RATING);
  });

  it('finds somebody\'s strength', () => {
    // Somebody who solves half of the puzzles with a level of 1400.
    const tries: TacticTry[] = [];
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const { theme, turns } = nextWish(tries, 'mix', random);
      const level = THEMES[theme].levels[turns];
      tries.push(attempt({ theme, turns, level, solved: random() < 1 / (1 + 10 ** ((level - 1400) / 400)) }));
    }
    const late = ratingsOf(tries).slice(-150);
    expect(late.reduce((a, b) => a + b) / late.length).toBeGreaterThan(1250);
    expect(late.reduce((a, b) => a + b) / late.length).toBeLessThan(1550);
  });

  it('begins with easy puzzles, and all kinds take turns', () => {
    for (let i = 0; i < 50; i++) {
      const { theme, turns } = nextWish([], 'mix');
      expect(THEMES[theme].levels[turns]).toBeLessThan(1050);
    }
    const tries: TacticTry[] = [];
    for (let i = 0; i < 40; i++) tries.push(attempt({ theme: nextWish(tries, 'mix').theme }));
    for (let i = 4; i <= 40; i++) expect(new Set(tries.slice(i - 4, i).map(({ theme }) => theme)).size).toBe(4);
    expect(nextWish(tries, 'solve').theme).toBe('solve');
  });

  it('counts days in a row, and today only when it is done', () => {
    const tries = [...on('2026-12-19', 5), ...on('2026-12-20', 7), ...on('2026-12-21', 5)];
    expect(streakOf(tries, day('2026-12-21'))).toBe(3);
    expect(streakOf(tries, day('2026-12-22'))).toBe(3);
    expect(streakOf([...tries, ...on('2026-12-22', 5)], day('2026-12-22'))).toBe(4);
    expect(streakOf(tries, day('2026-12-23'))).toBe(0);
    expect(streakOf([...on('2026-02-28', 5), ...on('2026-03-01', 5)], day('2026-03-01'))).toBe(2);
    expect(streakOf([...on('2025-12-31', 5), ...on('2026-01-01', 4)], day('2026-01-01'))).toBe(1);

    // An evening ends at four in the morning, like for the reviews.
    const late = [...Array(3).fill('2026-12-21T23:40:00'), ...Array(2).fill('2026-12-22T00:20:00')].map((date) => attempt({ date }));
    expect(triesOn(late, day('2026-12-21'))).toHaveLength(5);
    expect(streakOf(late, day('2026-12-21'))).toBe(1);
  });
});

describe('the way home for single pieces', () => {
  const { slots } = CROSS_VIEWS.D;
  const cross = CROSS_VIEWS.D.crossEdges;

  it('is the shortest one and leaves everything else in', () => {
    // A corner and an edge of different slots, a whole slot, and only corners.
    const wishes = [[slots[0].corner, slots[1].edge], [slots[2].corner, slots[2].edge, slots[0].corner], slots.map(({ corner }) => corner)];
    for (const wanted of wishes) {
      for (let i = 0; i < 5; i++) {
        const mixed = Array.from({ length: 4 }, () => ALL_TURNS[Math.floor(Math.random() * ALL_TURNS.length)]);
        const start = applyTurns(SOLVED, mixed);
        const isDone = (position: Facelets) => [...cross, ...wanted].every((piece) => isPieceHome(position, piece));
        const ways = homeWays(start, 'D', wanted, 6);
        expect(ways.length).toBeGreaterThan(0);
        for (const way of ways) expect(isDone(applyTurns(start, way))).toBe(true);
        // One turn less isn't enough, whatever the turns are.
        let layer = new Set<Facelets>([start]);
        for (let n = 0; n < ways[0].length; n++) {
          expect([...layer].some(isDone)).toBe(false);
          if (n < ways[0].length - 1) layer = new Set([...layer].flatMap((position) => ALL_TURNS.map((turn) => applyTurn(position, turn))));
        }
      }
    }
  });

  it('gives up if it would take too long', () => {
    // An edge that is in the wrong way round.
    const flipped = applyTurns(SOLVED, resolve(parseAlg("U R U' R' U' F' U F U2 U R U' R' U' F' U F"), HOLDS[0]).turns);
    const wanted = slots.flatMap(({ corner, edge }) => [corner, edge]);
    const ways = homeWays(flipped, 'D', wanted, 4);
    expect(ways).toEqual([]);
  });
});
