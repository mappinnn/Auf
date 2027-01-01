import { describe, expect, it } from 'vitest';
import { caseById, setById } from '../src/algs/library';
import { ALL_TURNS } from '../src/cross/table';
import { FACES, type Face } from '../src/cube/geometry';
import { applyTurns, invert, SOLVED, type Facelets, type Turn } from '../src/cube/model';
import { inverseOf, parseAlg } from '../src/cube/notation';
import { CORNERS, CROSS_VIEWS, EDGES, isPieceHome, isSlotSolved } from '../src/cube/pieces';
import type { GuidedStep } from '../src/data/records';
import { GuidedCourse, type Help } from '../src/guide/course';
import { easyAlg } from '../src/guide/pairs';
import { hintFor } from '../src/guide/words';
import { trainingHold } from '../src/train/hold';
import type { LayerKind } from '../src/train/layer';

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const mix = (count = 30) => Array.from({ length: count }, () => pick(ALL_TURNS));
const quarters = (turns: Turn[]): Turn[] => turns.flatMap((turn) => (turn.amount === 2 ? [{ ...turn, amount: 1 as const }, { ...turn, amount: 1 as const }] : [turn]));

function open(startsWith: Help, from: Facelets, cross: Face = 'U', kind: LayerKind = 'two') {
  const done: GuidedStep[][] = [];
  const course = new GuidedCourse({ algOf: (item) => easyAlg(item, item.algs[0], false), startsWith: () => startsWith, onDone: (steps) => done.push(steps) });
  course.begin(from, trainingHold(cross), kind, []);
  const play = (turns: Turn[]) => quarters(turns).forEach((turn) => course.turn(turn));
  let followed = 0;
  /** Does what is on the screen. */
  const follow = () => {
    const { plan } = course;
    if (++followed > 60) throw new Error(`goes round in circles in ${course.step}, ${plan?.kind}`);
    play(plan!.kind === 'cross' || plan!.kind === 'back' ? plan!.tracker.remaining : plan!.guide.remaining);
  };
  const lineUp = () => play([ALL_TURNS.find((turn) => applyTurns(course.facelets, [turn]) === SOLVED)!]);
  /** Quarter turns of a layer as somebody sees it who holds the cube like the app says. */
  const sign = (seen: Face) => {
    const face = FACES.find((side) => course.seen({ face: side, amount: 1 }) === seen)!;
    play(Array.from({ length: 4 }, () => ({ face, amount: 1 as const })));
  };
  return { course, done, play, follow, lineUp, sign };
}

/** Follows every hint until the cube is solved. */
function solve({ course, follow, lineUp }: ReturnType<typeof open>): number {
  let looks = 0;
  while (course.phase !== 'done') {
    if (++looks > 40) throw new Error(`stuck in ${course.step} (${course.phase})`);
    if (course.phase === 'finish') lineUp();
    else follow();
  }
  return looks;
}

describe('a guided solve', () => {
  it('leads any cube to the end, with every cross and both ways to finish', () => {
    for (let i = 0; i < 90; i++) {
      const kind = i % 2 ? 'full' : 'two';
      const app = open(2, applyTurns(SOLVED, mix()), FACES[i % 6], kind);
      solve(app);
      const [steps] = app.done;
      expect(app.done).toHaveLength(1);
      expect(steps).toHaveLength(kind === 'two' ? 9 : 7);
      expect(steps.filter(({ help }) => help === 0).every(({ turns }) => turns === 0)).toBe(true);
      expect(steps.every(({ caseId }) => caseId === undefined || caseById(caseId))).toBe(true);
      expect(steps.filter(({ step, turns }) => step === 'pair' && turns > 0).every(({ caseId }) => caseId?.startsWith('f2l-'))).toBe(true);
    }
  });

  it('shows the cross, the finished pairs and the next pair in colour, and in the last layer what the case is about', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 24; i++) {
      const cross = FACES[i % 6];
      const { top, crossEdges, slots } = CROSS_VIEWS[cross];
      const app = open(2, applyTurns(SOLVED, mix()), cross, i % 2 ? 'full' : 'two');
      const { course } = app;
      while (course.phase === 'solve') {
        const { plan, lit, facelets } = course;
        if (plan!.kind === 'cross') expect(lit).toEqual(crossEdges);
        if (plan!.kind === 'pair') {
          const finished = slots.filter((slot) => isSlotSolved(facelets, slot));
          expect(lit).toHaveLength(4 + 2 * finished.length + 2);
          expect(new Set(lit).size).toBe(lit!.length);
          expect(lit).toEqual(expect.arrayContaining([...crossEdges, ...finished.flatMap(({ corner, edge }) => [corner, edge])]));
          // What isn't at home yet is the pair.
          expect(lit!.slice(0, -2).every((piece) => isPieceHome(facelets, piece))).toBe(true);
          if (plan!.pair.kind === 'insert') expect(lit).toEqual(expect.arrayContaining([plan!.pair.slot.corner, plan!.pair.slot.edge]));
        }
        if (plan!.kind === 'case') {
          const grey = lit ? [...EDGES, ...CORNERS].filter((piece) => !lit.includes(piece)) : [];
          const length = { 'oll-edges': 3, 'pll-corners': 2 }[plan!.item.stage as string];
          expect(grey).toHaveLength(length ? 4 : 0);
          expect(grey.every(({ faces }) => faces.length === length && faces.includes(top))).toBe(true);
        }
        seen.add(plan!.kind === 'case' ? plan!.item.stage : plan!.kind);
        app.follow();
      }
    }
    expect([...seen].sort()).toEqual(['cross', 'oll', 'oll-edges', 'pair', 'pll', 'pll-corners']);
  });

  it('notes a scramble first and begins when it is done', () => {
    const app = open(0, SOLVED);
    const turns = mix(20);
    app.course.begin(SOLVED, trainingHold('U'), 'two', turns);
    expect(app.course.phase).toBe('scramble');
    app.play(app.course.scramble!.remaining);
    expect(app.course).toMatchObject({ phase: 'solve', plan: null, level: 0 });
  });

  it('gives a hint first and the turns when asked again', () => {
    const app = open(0, applyTurns(SOLVED, mix()));
    const { course } = app;
    if (course.step !== 'cross') return;
    const before = course.facelets;
    expect(course.lit).toBeNull();
    app.sign('F');
    expect(course).toMatchObject({ facelets: before, level: 1, help: 1 });
    expect(course.plan!.kind).toBe('cross');
    expect(course.lit).toHaveLength(4);
    app.sign('R');
    expect(course.level).toBe(2);
    app.sign('D');
    app.follow();
    expect(course.steps[0]).toMatchObject({ step: 'cross', help: 2 });
    // The next step starts without help.
    expect(course.level).toBe(0);
  });

  it('leads back when something came apart, before it goes on', () => {
    for (let i = 0; i < 30; i++) {
      const app = open(2, applyTurns(SOLVED, mix()));
      const { course } = app;
      while (course.steps.length < 3) app.follow();
      course.level = 0;
      course.plan = null;
      const { length } = course.steps;
      const position = course.facelets;
      const away: Turn[] = [{ face: 'R', amount: 1 }, { face: 'D', amount: 1 }, { face: 'F', amount: 3 }];
      app.play(away);
      expect(course.isGood).toBe(false);
      app.sign('B');
      expect(course.plan).toMatchObject({ kind: 'back', isAsked: false });
      app.follow();
      expect(course.facelets).toBe(position);
      expect(course.steps).toHaveLength(length);
      expect(course.level).toBe(1);
      expect(course.plan!.kind).toBe('pair');
      course.level = 2;
      solve({ ...app, follow: () => (course.level === 2 ? app.follow() : app.sign('B')) });
    }
  });

  it('starts a step over, and asks a solver when that is far away', () => {
    const app = open(1, applyTurns(SOLVED, mix()));
    const { course } = app;
    const start = course.facelets;
    const away = [{ face: 'U', amount: 1 }, { face: 'R', amount: 2 }] as Turn[];
    app.play(away);
    app.sign('D');
    expect(course.plan).toMatchObject({ kind: 'back', isAsked: true });
    app.follow();
    expect(course.facelets).toBe(start);
    // Many turns later.
    course.stop();
    const far = open(1, applyTurns(SOLVED, mix()));
    const from = far.course.facelets;
    const wild = (['R', 'U', 'F', 'L', 'U', 'B', 'R', 'F', 'U', 'L', 'F', 'R', 'U', 'B'] as const).map((face) => ({ face, amount: 1 as const }));
    far.play(wild);
    if (far.course.steps.length) return;
    far.sign('D');
    expect(far.course.wanted).toBe(from);
    far.course.foundWay(far.course.facelets, invert(wild));
    far.follow();
    expect(far.course.facelets).toBe(from);
  });

  it('goes on after a break, wherever the cube is then', () => {
    const app = open(2, applyTurns(SOLVED, mix()));
    while (app.course.steps.length < 4) app.follow();
    const saved = JSON.parse(JSON.stringify(app.course.save()));
    const other = open(2, SOLVED);
    other.course.restore(saved);
    expect(other.course.steps).toHaveLength(app.course.steps.length);
    const moved = applyTurns(app.course.facelets, [{ face: 'R', amount: 1 }]);
    other.course.place(moved);
    expect(other.course.wanted).toBe(app.course.facelets);
    other.course.foundWay(moved, [{ face: 'R', amount: 3 }]);
    solve(other);
    expect(other.done[0]).toHaveLength(9);
  });

  it('tells when the last turn was the wrong one', () => {
    const app = open(2, applyTurns(SOLVED, [{ face: 'D', amount: 1 }]));
    expect(app.course.phase).toBe('finish');
    app.play([{ face: 'R', amount: 1 }, { face: 'F', amount: 1 }]);
    expect(app.course.plan).toMatchObject({ kind: 'back' });
    app.follow();
    expect(app.course).toMatchObject({ phase: 'finish', plan: null });
    app.lineUp();
    expect(app.done).toHaveLength(1);
  });

  it('keeps the top on top after algorithms that tip the cube over', () => {
    let tipped = 0;
    for (const { cases } of [setById('pll')]) {
      for (const item of cases) {
        const start = applyTurns(SOLVED, [...inverseOf(parseAlg(item.algs[0]), trainingHold('U')), { face: 'D', amount: 1 }]);
        const app = open(2, start, 'U', 'full');
        const { plan } = app.course;
        if (plan?.kind !== 'case') throw new Error(`no case for ${item.id}`);
        if (plan.guide.holdAfter.up !== 'D') tipped++;
        app.follow();
        expect(app.course.hold.up, item.id).toBe('D');
        if (app.course.phase === 'finish') app.lineUp();
        expect(app.done, item.id).toHaveLength(1);
      }
    }
    expect(tipped).toBeGreaterThan(0);
  });

  it('counts down the turns to the cross', () => {
    const { course, play } = open(2, applyTurns(SOLVED, mix()));
    const titles: string[] = [];
    while (course.step === 'cross' && course.plan?.kind === 'cross') {
      const { remaining } = course.plan.tracker;
      titles.push(hintFor(course.plan, course.facelets, 'U').title);
      expect(titles.at(-1)).toContain(remaining.length === 1 ? '1 turn away' : `${remaining.length} turns away`);
      play([remaining[0]]);
    }
    expect(new Set(titles).size).toBe(titles.length);
  });
});
