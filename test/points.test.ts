import { describe, expect, it } from 'vitest';
import type { Tile } from '../src/game/hop';
import { Points, SOLVED_CUBE } from '../src/game/points';

const tile = (grade: 'perfect' | 'good', more: Partial<Tile> = {}): Tile => ({ beat: 0, face: 'R', way: 1, time: 0, isBlind: false, hasSpare: false, trigger: null, grade, off: 0, hitAt: 0, ...more }) as Tile;
/** So many right turns in a row. */
function play(points: Points, turns: number, grade: 'perfect' | 'good' = 'good'): void {
  for (let i = 0; i < turns; i++) points.hit(tile(grade, { hitAt: i }), []);
}

describe('the points of a run', () => {
  it('are more for a turn that is right on the beat', () => {
    const points = new Points();
    expect(points.hit(tile('perfect'), [])).toEqual({ points: 150, step: null });
    expect(points.hit(tile('good'), [])).toEqual({ points: 50, step: null });
    expect(points.total).toBe(200);
  });

  it('are twice as many without a letter', () => {
    expect(new Points().hit(tile('good', { isBlind: true }), []).points).toBe(100);
  });

  it('count all turns of a clean trigger once more', () => {
    const points = new Points();
    const trigger = (['perfect', 'good', 'perfect'] as const).map((grade, at) => tile(grade, { trigger: at }));
    points.hit(trigger[0], []);
    points.hit(trigger[1], []);
    expect(points.hit(trigger[2], trigger).points).toBe(150 + 350);
    expect(points.total).toBe(700);
  });

  it('grow with every step of the combo, from the turn after it', () => {
    const points = new Points();
    const steps = Array.from({ length: 130 }, () => points.hit(tile('perfect'), []).step);
    expect(steps.flatMap((step, i) => (step ? [[i + 1, step]] : []))).toEqual([[10, 2], [25, 3], [50, 4], [100, 5]]);
    expect(points.total).toBe(150 * (10 + 15 * 2 + 25 * 3 + 50 * 4 + 30 * 5));
    expect(points.fromCombo).toBe(points.total - 130 * 150);
  });

  it('start again at the first step after a mistake, but nothing gets lost', () => {
    const points = new Points();
    play(points, 26);
    const { total } = points;
    points.slip(40);
    expect(points).toMatchObject({ total, row: 0, combo: 1, highest: 3 });
    expect(points.hit(tile('good'), []).points).toBe(50);
    // The next mistake changes nothing any more.
    points.slip(41);
    expect(points.course).toEqual([{ time: 9, combo: 2 }, { time: 24, combo: 3 }, { time: 40, combo: 1 }]);
  });

  it('are always the same for a solved cube', () => {
    const points = new Points();
    play(points, 30);
    const { total } = points;
    points.solved();
    expect(points.total).toBe(total + SOLVED_CUBE);
  });
});
