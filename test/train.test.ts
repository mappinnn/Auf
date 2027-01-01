import { describe, expect, it } from 'vitest';
import { algTurns, caseById, crossOf, identify, PICTURE_HOLD, pictureOf, setById, SETS, topTurnsBefore, type AlgCase } from '../src/algs/library';
import { HOLDS, sameHold, type Hold } from '../src/cube/geometry';
import { applyTurn, applyTurns, formatTurns, parseTurns, simplify, SOLVED, type Facelets, type Turn } from '../src/cube/model';
import { inverseOf, parseAlg, resolve } from '../src/cube/notation';
import { isReached, relevant, variants } from '../src/cube/stages';
import { findRoute } from '../src/scramble/solver';
import { Drill, type DrillResult, type DrillTask } from '../src/train/drill';
import { GripFinder } from '../src/train/grip';
import { AlgGuide } from '../src/train/guide';
import { Rounds } from '../src/train/rounds';
import { ALL_THE_WAY, Repeats } from '../src/train/signs';
import SETUPS from '../src/algs/setups.json';
import { asSeenBy, caseSetup, planFor, randomTarget, setupsOf, SetupTracker, solverSetup, startWith, wayBack, type SetupPlan, type TopTurns } from '../src/train/setup';
import { disguiseFor } from '../src/train/disguise';
import { layerSetup, nextInLayer, randomLayer, type LayerKind } from '../src/train/layer';

/** White cross at the bottom, green in front. */
const HOLD: Hold = { up: 'D', front: 'F' };
const SIDES: Hold[] = ['F', 'R', 'B', 'L'].map((front) => ({ up: 'D', front }) as Hold);
const all = SETS.flatMap((set) => set.cases);
const quarters = (turns: Turn[]): Turn[] =>
  turns.flatMap(({ face, amount }): Turn[] =>
    amount === 2 ? [{ face, amount: 1 }, { face, amount: 1 }] : [{ face, amount }],
  );

const isCase = (facelets: Facelets, item: AlgCase, hold: Hold) =>
  item.set === 'f2l' ? !isReached(facelets, 'f2l', crossOf(hold)) : identify(facelets, item.set, crossOf(hold)) === item;

/** The algorithm backwards. The app never sets up a case like that, but here it makes the turns predictable. */
const backwards = (item: AlgCase, hold: Hold, topTurns: TopTurns) => planFor(inverseOf(parseAlg(item.algs[0]), PICTURE_HOLD), hold, topTurns);

/** Numbers that look random but are the same in every run. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

describe('setups', () => {
  it('stay short after a turn that was meant for the app', () => {
    const item = caseById('oll2-sune')!;
    const random = randomFrom(5);
    for (const [text, expected] of [['D2', 'D2'], ['U2', ''], ['D2 U', 'D2'], ["D D U'", 'D2'], ['L2 U2', 'U2 L2']]) {
      const extra = resolve(parseAlg(text), HOLD).turns;
      const from = applyTurns(SOLVED, extra);
      const back = wayBack(from, quarters(extra), item.stage, HOLD);
      expect(formatTurns(back.map((turn) => asSeenBy(HOLD, turn))), text).toBe(expected);
      const plans = startWith(back, caseSetup(applyTurns(from, back), item, HOLD, 1, item.algs, random)!);
      expect(plans).toHaveLength(text.startsWith('L') ? 1 : 4);
      for (const { hold, turns } of plans) expect(isCase(applyTurns(from, turns), item, hold), text).toBe(true);
      const tracker = new SetupTracker(from, plans);
      let facelets = from;
      for (const turn of quarters(tracker.current.turns)) {
        const before = facelets;
        facelets = applyTurn(facelets, turn);
        tracker.turn(turn, before, facelets);
      }
      expect(tracker.complete, text).toBe(true);
    }
    // Somebody who plays around in between gets help from the solver.
    const far = resolve(parseAlg('R U F D L'), HOLD).turns;
    expect(wayBack(applyTurns(SOLVED, far), far, item.stage, HOLD)).toEqual([]);
  });

  it('lead to the case with any side in front, also after an earlier case', () => {
    const messy = applyTurns(SOLVED, resolve(parseAlg("R U R' U' R' F R2 U' R' U' R U R' F' U"), HOLD).turns);
    const random = randomFrom(3);
    for (const item of all) {
      for (const from of [SOLVED, messy]) {
        const plans = caseSetup(from, item, HOLD, 1, item.algs, random);
        if (!plans) {
          expect(isReached(from, item.stage, 'U')).toBe(false);
          continue;
        }
        expect(plans.map((plan) => plan.hold)).toHaveLength(4);
        for (const { hold, turns } of plans) {
          const start = applyTurns(from, turns);
          expect(isCase(start, item, hold), `${item.label} from ${hold.front}`).toBe(true);
          expect(topTurnsBefore(start, parseAlg(item.algs[0]), hold, item.stage)).not.toBeNull();
        }
      }
    }
    expect(caseSetup(applyTurns(SOLVED, parseTurns('R')), caseById('f2l-1')!, HOLD, 0, [])).toBeNull();
  });

  it('exist for every case, show its picture and never give an algorithm away', () => {
    const setups = SETUPS as Record<string, string[]>;
    expect(Object.keys(setups).sort()).toEqual(all.map((item) => item.id).sort());
    for (const item of all) {
      expect(setups[item.id].length, item.label).toBeGreaterThanOrEqual(12);
      expect(new Set(setups[item.id]).size).toBe(setups[item.id].length);
      const isDisguised = disguiseFor(item.algs.map(algTurns));
      // The colours of a PLL depend on the angle that the top layer had before.
      const pictures = item.set.startsWith('pll')
        ? [0, 1, 2, 3].map((n) => relevant(applyTurns(applyTurns(SOLVED, parseTurns(['', 'U', 'U2', "U'"][n])), inverseOf(parseAlg(item.algs[0]), PICTURE_HOLD)), item.stage))
        : [pictureOf(item)];
      for (const text of setups[item.id]) {
        expect(isDisguised(parseTurns(text)), `${item.label}: ${text}`).toBe(true);
        expect(pictures, `${item.label}: ${text}`).toContain(relevant(applyTurns(SOLVED, parseTurns(text)), item.stage));
      }
    }
  });

  it('stay hidden with any turn of the top and with algorithms of the user', () => {
    const random = randomFrom(21);
    const seen = ({ hold, turns }: SetupPlan) => turns.map((turn) => asSeenBy(hold, turn));
    for (const item of all) {
      const isDisguised = disguiseFor(item.algs.map(algTurns));
      for (const topTurns of [0, 1, 2, 3] as const) {
        for (let i = 0; i < 4; i++) {
          const [plan] = caseSetup(SOLVED, item, HOLD, topTurns, item.algs, random)!;
          expect(isDisguised(seen(plan)), `${item.label}, ${topTurns}`).toBe(true);
        }
      }
    }
    // Whole last layers hide every step, also with the first OLL of the user being an own algorithm.
    const own = formatTurns(inverseOf(parseAlg((SETUPS as Record<string, string[]>)['oll-27'][0]), PICTURE_HOLD));
    const algsOf = (item: AlgCase) => (item.id === 'oll-27' ? [...item.algs, own] : item.algs);
    for (const kind of ['two', 'full'] as const) {
      const later = all.filter(({ set }) => (kind === 'two' ? ['oll2', 'pll2'] : ['pll']).includes(set));
      const hidesLater = disguiseFor(later.flatMap(algsOf).map(algTurns));
      for (let i = 0; i < 200; i++) {
        const [plan] = layerSetup(SOLVED, HOLD, kind, algsOf, random)!;
        const first = nextInLayer(applyTurns(SOLVED, plan.turns), kind, 'U')!;
        const isHidden = hidesLater(seen(plan)) && disguiseFor(algsOf(first).map(algTurns))(seen(plan));
        expect(isHidden, `${first.label}: ${formatTurns(seen(plan))}`).toBe(true);
      }
    }
  });

  it('recognise an algorithm backwards, mirrored and from another side', () => {
    const sune = disguiseFor([algTurns("R U R' U R U2 R'")]);
    for (const text of ["R U R' U R U2 R'", "R U2 R' U' R U' R'", "L' U' L U' L' U2 L", "F U2 F' U' F U' F'", "D R U R' U R U2 R'"]) {
      expect(sune(parseTurns(text)), text).toBe(false);
    }
    expect(sune(parseTurns("R' U L U' R U L' U2"))).toBe(true);
  });

  it('change every time and also hide algorithms of the user', () => {
    const item = caseById('f2l-1')!;
    const random = randomFrom(8);
    const texts = Array.from({ length: 200 }, () => formatTurns(caseSetup(SOLVED, item, PICTURE_HOLD, 0, item.algs, random)![0].turns));
    texts.slice(1).forEach((text, i) => expect(text).not.toBe(texts[i]));
    expect(new Set(texts).size).toBeGreaterThan(10);

    // Somebody who solves the case with one of the setups backwards must not get that one.
    const own = formatTurns(inverseOf(parseAlg(texts[0]), PICTURE_HOLD));
    for (let i = 0; i < 200; i++) {
      const [{ turns }] = caseSetup(SOLVED, item, PICTURE_HOLD, 0, [...item.algs, own], random)!;
      expect(formatTurns(turns)).not.toBe(texts[0]);
    }
  });

  it('can hide the algorithm behind a solver route', () => {
    const random = randomFrom(5);
    for (const id of ['f2l-13', 'oll2-dot', 'oll2-sune', 'pll2-headlights', 'pll2-ua']) {
      const item = caseById(id)!;
      const target = randomTarget(item, item.algs[0], HOLD, 2, random);
      const route = findRoute(SOLVED, target);
      for (const { hold, turns } of solverSetup(SOLVED, item.stage, HOLD, route)) {
        expect(isCase(applyTurns(SOLVED, turns), item, hold), `${id} from ${hold.front}`).toBe(true);
      }
    }
  });

  it('find out which side is in front from the first side turn', () => {
    const plans = backwards(caseById('f2l-9')!, HOLD, 0);
    const tracker = new SetupTracker(SOLVED, plans);
    const real = plans.find((plan) => plan.hold.front === 'R')!;
    let facelets = SOLVED;
    for (const turn of quarters(real.turns)) {
      const before = facelets;
      facelets = applyTurns(facelets, [turn]);
      tracker.turn(turn, before, facelets);
      expect(tracker.hold.front).toBe('R');
      expect(tracker.current.fix).toEqual([]);
    }
    expect(tracker.complete).toBe(true);
  });

  it('keep the side once it is known, so a later mistake is a mistake', () => {
    const plans = backwards(caseById('f2l-9')!, HOLD, 0);
    const tracker = new SetupTracker(SOLVED, plans);
    const [first] = plans[0].turns;
    const wrong = plans[1].turns[0];
    const afterFirst = applyTurns(SOLVED, [first]);
    tracker.turn(first, SOLVED, afterFirst);
    tracker.turn(wrong, afterFirst, applyTurns(afterFirst, [wrong]));
    expect(tracker.hold).toEqual(HOLD);
    expect(tracker.current.fix).not.toEqual([]);
  });
});

describe('algorithm guide', () => {
  it('leads through every algorithm of the library to its goal, for every angle of the top', () => {
    for (const item of all) {
      item.algs.forEach((alg, i) => {
        const hold = SIDES[i % 4];
        const start = applyTurns(SOLVED, backwards(item, hold, (i % 4) as TopTurns)[0].turns);
        const guide = new AlgGuide(start, alg, hold, item.stage);
        let facelets = start;
        // Follow the steps on screen the way a user would, one move at a time.
        for (let guard = 0; guide.steps.some((step) => step.state !== 'done') && guard < 60; guard++) {
          const next = guide.steps.filter((step) => step.state === 'next').map((step) => step.text).join(' ');
          const from = guide.currentHold;
          const upcoming = parseAlg(next);
          const turnMove = upcoming.at(-1)!;
          for (const turn of quarters(resolve([turnMove], from).turns)) {
            facelets = applyTurns(facelets, [turn]);
            guide.turn(turn, facelets);
            expect(guide.fix, `${item.label}: ${alg}`).toEqual([]);
          }
        }
        expect(isReached(facelets, item.stage, 'U'), `${item.label}: ${alg}`).toBe(true);
      });
    }
  });

  it('marks rotations together with the turn after them and merges the first turn of the top', () => {
    const item = caseById('f2l-2')!;
    const start = applyTurns(SOLVED, backwards(item, HOLD, 1)[0].turns);
    const guide = new AlgGuide(start, item.algs[0], HOLD, 'f2l');
    // The case is turned by U, the algorithm starts with y U2: one turn is enough.
    expect(guide.steps.map((step) => step.text).join(' ')).toBe("y U L' U' L U' L' U L");
    expect(guide.steps.map((step) => step.state).slice(0, 3)).toEqual(['next', 'next', '']);
  });

  it('tells how to get back after a wrong turn', () => {
    const item = caseById('oll2-sune')!;
    const start = applyTurns(SOLVED, backwards(item, HOLD, 0)[0].turns);
    const guide = new AlgGuide(start, item.algs[0], HOLD, 'oll');
    let facelets = start;
    for (const turn of resolve(parseAlg('R U F'), HOLD).turns) {
      facelets = applyTurns(facelets, [turn]);
      guide.turn(turn, facelets);
    }
    expect(formatTurns(guide.fix.map((turn) => asSeenBy(HOLD, turn)))).toBe("F'");
    expect(guide.steps.filter((step) => step.state === 'done')).toHaveLength(2);
  });
});

describe('drill', () => {
  function setUp(id: string) {
    let time = 1000;
    const results: DrillResult[] = [];
    const drill = new Drill(HOLD, { onDone: (result) => results.push(result) }, () => time);
    const item = caseById(id)!;
    const begin = (options: { showAlg?: boolean; isRetry?: boolean } = {}) =>
      drill.begin(
        { item, alg: item.algs[0], known: item.algs, showAlg: false, isRetry: false, ...options },
        backwards(item, drill.hold, 0),
      );
    const wait = (ms: number) => void (time += ms);
    const turn = (turns: Turn[], ms = 100) => {
      for (const t of quarters(turns)) {
        wait(ms);
        drill.turn(t, time, time);
      }
    };
    const setUpCase = () => turn(drill.setup!.current.turns);
    const alg = (text: string) => turn(resolve(parseAlg(text), drill.hold).turns);
    return { drill, results, begin, wait, turn, alg, setUpCase };
  }

  it('measures a case from its first to its last turn', () => {
    const { drill, results, begin, wait, alg, setUpCase } = setUp('oll2-sune');
    begin();
    expect(drill.phase).toBe('setup');
    setUpCase();
    expect(drill.phase).toBe('case');
    wait(1400);
    expect([drill.isRunning, drill.elapsed]).toEqual([false, 0]);
    // Trying a turn and taking it back doesn't start the clock either.
    alg("U U'");
    wait(900);
    expect([drill.isRunning, drill.elapsed]).toEqual([false, 0]);
    alg("R U R' U R U2 R'");
    expect(results).toMatchObject([{ caseId: 'oll2-sune', outcome: 'solved', recognition: 2600, execution: 700, turns: 7 }]);
    // The turn that was taken back isn't in it either.
    expect(results[0].recording.gaps).toEqual([0, 100, 100, 100, 100, 100, 100, 100]);
    expect(drill.phase).toBe('idle');
  });

  it('accepts any other way to solve the case', () => {
    const { results, begin, alg, setUpCase } = setUp('oll2-sune');
    begin();
    setUpCase();
    alg("y' R' U2 R U R' U R");
    expect(results[0].outcome).toBe('solved');
  });

  it('notices detours and help', () => {
    const detour = setUp('oll2-sune');
    detour.begin();
    detour.setUpCase();
    detour.alg("F R U F' F U' R' F' R U R' U R U2 R'");
    expect(detour.results[0].outcome).toBe('detour');

    const helped = setUp('oll2-sune');
    helped.begin();
    helped.setUpCase();
    helped.drill.reveal();
    helped.alg("R U R' U R U2 R'");
    expect(helped.results[0].outcome).toBe('helped');

    for (const [options, outcome] of [[{ isRetry: true }, 'helped'], [{ showAlg: true }, 'guided']] as const) {
      const other = setUp('oll2-sune');
      other.begin(options);
      other.setUpCase();
      other.alg("R U R' U R U2 R'");
      expect(other.results[0].outcome).toBe(outcome);
    }
  });

  it('shows the algorithm after a full turn of the left side', () => {
    const { drill, begin, alg, setUpCase } = setUp('f2l-5');
    begin();
    setUpCase();
    alg('L L L');
    expect(drill.revealed).toBe(false);
    alg('L');
    expect(drill.revealed).toBe(true);
    expect(drill.guide!.fix).toEqual([]);
    expect(drill.isRunning).toBe(false);
  });

  it('starts the case over after a full turn of the bottom, but not where it begins anyway', () => {
    const { drill, begin, alg, setUpCase } = setUp('oll2-sune');
    begin();
    setUpCase();
    alg('D D D D');
    expect([drill.revealed, drill.wantsAgain]).toEqual([false, false]);
    alg("R U F D' D' D'");
    expect(drill.wantsAgain).toBe(false);
    alg("D'");
    expect(drill.wantsAgain).toBe(true);
  });

  it('skips a case after a full turn of the right side, also during the setup', () => {
    const { drill, begin, alg, setUpCase } = setUp('oll2-sune');
    begin();
    alg('R R R');
    expect(drill.wantsSkip).toBe(false);
    alg('R');
    expect([drill.phase, drill.wantsSkip]).toEqual(['setup', true]);

    const other = setUp('oll2-sune');
    other.begin();
    other.setUpCase();
    other.alg("U R' R' R' R'");
    expect(other.drill.wantsSkip).toBe(true);
    begin();
    setUpCase();
    expect(drill.wantsSkip).toBe(false);
  });

  it('skips a case also when the cube is already held for a rotation at the start', () => {
    const start = setUp('f2l-5').drill.hold;
    const readySides = new Set<string>();
    for (const { id, algs } of setById('f2l').cases) {
      const { drill, begin, setUpCase } = setUp(id);
      begin();
      setUpCase();
      const { readyHold } = drill.guide!;
      const [right] = resolve(parseAlg('R'), readyHold).turns;
      const side = drill.seen(right).face;
      if (/^y/.test(algs[0])) expect(sameHold(readyHold, start)).toBe(false);
      readySides.add(side);
      for (let i = 0; i < 4; i++) drill.turn(right, null, i);
      // With a half turn of the whole cube, the right side is the left one of the start, which shows the algorithm.
      expect([id, drill.wantsSkip, drill.revealed]).toEqual([id, side !== 'L', side === 'L']);
    }
    expect(readySides.size).toBeGreaterThan(1);
  });

  it('only counts turns of the same layer in a row, and ignores the top', () => {
    const { drill, begin, alg, setUpCase } = setUp('oll2-sune');
    begin();
    setUpCase();
    alg("L L U L L U' L L L' L'");
    expect(drill.revealed).toBe(false);
    alg('U U U U');
    expect([drill.revealed, drill.wantsAgain, drill.wantsSkip]).toEqual([false, false, false]);
    alg("U L' L' L' L'");
    expect(drill.revealed).toBe(true);
  });

  it('knows the left side after a rotation in the algorithm', () => {
    const { drill, begin, alg, setUpCase } = setUp('f2l-2');
    begin({ showAlg: true });
    setUpCase();
    const { text } = drill.guide!.steps[0];
    expect(text).toMatch(/^y/);
    alg(`${drill.guide!.steps.slice(0, 3).map((step) => step.text).join(' ')}`);
    const before = drill.guide!.currentHold;
    expect(sameHold(before, drill.hold)).toBe(false);
    const right = resolve(parseAlg('R R R R'), before).turns;
    for (const turn of right) drill.turn(turn, null, 1);
    expect(drill.wantsSkip).toBe(true);
  });

  it('never needs a full turn for an algorithm or a setup', () => {
    const longest = (turns: Turn[]) => {
      const repeats = new Repeats();
      return Math.max(...quarters(turns).map((turn) => repeats.add(turn, turn.face).count));
    };
    for (const item of all) {
      for (const alg of item.algs) expect(longest(resolve(parseAlg(alg), HOLD).turns), alg).toBeLessThan(ALL_THE_WAY);
      for (const turns of setupsOf(item)) expect(longest(turns), item.id).toBeLessThan(ALL_THE_WAY);
    }
  });

  it('starts to count anew when a slip after the setup is turned back', () => {
    const { results, begin, wait, alg, setUpCase } = setUp('oll2-sune');
    begin();
    setUpCase();
    alg("U U'");
    wait(5000);
    alg("R U R' U R U2 R'");
    expect(results[0]).toMatchObject({ recognition: 5300, execution: 700, turns: 7, outcome: 'solved' });
  });

  it('sets up the next case for the way the cube is held after a rotation', () => {
    const { drill, results, begin, alg, setUpCase } = setUp('f2l-10');
    begin();
    setUpCase();
    alg("y L' U' L");
    expect(results).toHaveLength(1);
    expect(drill.hold).not.toEqual(HOLD);
    begin();
    setUpCase();
    alg("y L' U' L");
    expect(results.map((result) => result.outcome)).toEqual(['solved', 'solved']);
  });

  it('notices when a way back is longer than a new way', () => {
    const { drill, begin, alg } = setUp('oll2-sune');
    begin();
    alg('R U F');
    expect(drill.isLost).toBe(false);
    alg('L D B U R');
    expect(drill.isLost).toBe(true);
  });

  it('lets the user line up the top layer after a case', () => {
    const { drill, results, begin, alg, setUpCase } = setUp('pll2-ua');
    begin();
    alg("U' U'");
    expect(drill.setup!.current.fix).toEqual([]);
    setUpCase();
    expect(drill.phase).toBe('case');
    alg("R U' R U R U R U' R' U' R2");
    expect(results[0].outcome).toBe('solved');
  });

  it('works through every case of the library in a row', () => {
    let time = 0;
    const results: DrillResult[] = [];
    const drill = new Drill(HOLD, { onDone: (result) => results.push(result) }, () => time);
    const play = (turns: Turn[]) => quarters(turns).forEach((t) => drill.turn(t, (time += 100), time));
    for (const item of all) {
      // Every case leaves the cube solved here, apart from the last layer's angle.
      const alg = item.algs[0];
      drill.begin({ item, alg, known: item.algs, showAlg: false, isRetry: false }, backwards(item, drill.hold, 0));
      play(drill.setup!.current.turns);
      expect(drill.phase, item.label).toBe('case');
      play(resolve(parseAlg(alg), drill.hold).turns.slice());
      expect(results.at(-1), item.label).toMatchObject({ caseId: item.id, outcome: 'solved' });
    }
    expect(results).toHaveLength(all.length);
  });

  it('ignores turns while nothing is going on', () => {
    const { drill, results } = setUp('oll2-sune');
    for (const turn of parseTurns("R U R'")) drill.turn(turn, 0, 0);
    expect(results).toEqual([]);
    expect(drill.facelets).toBe(applyTurns(SOLVED, parseTurns("R U R'")));
  });
});

describe('cases on the screen', () => {
  function setUp() {
    let time = 0;
    const results: DrillResult[] = [];
    const finishes: number[] = [];
    const drill = new Drill(HOLD, { onDone: (result) => results.push(result), onFinished: (ms) => finishes.push(ms) }, () => time);
    const play = (turns: Turn[], ms = 100) => {
      for (const turn of quarters(turns)) {
        time += ms;
        drill.turn(turn, time, time);
      }
    };
    const task = (item: AlgCase, options: Partial<DrillTask> = {}): DrillTask => ({ item, alg: item.algs[0], known: item.algs, showAlg: false, isRetry: false, ...options });
    return { drill, results, finishes, play, task, wait: (ms: number) => void (time += ms) };
  }
  /** What somebody turns who sees a case on the screen and holds the real cube in their own way. */
  function solution(start: Facelets, item: AlgCase, alg: string, grip: Hold): Turn[] {
    const moves = parseAlg(alg);
    const amount = topTurnsBefore(start, moves, HOLD, item.stage)!;
    return simplify([...(amount ? [{ face: grip.up, amount } as Turn] : []), ...resolve(moves, grip).turns]);
  }

  it('follow the turns, however the real cube is held', () => {
    const random = randomFrom(11);
    for (const item of all) {
      for (const grip of [HOLDS[0], HOLDS[5], HOLDS[13], HOLDS[22]]) {
        const { drill, results, play, task } = setUp();
        const start = randomTarget(item, item.algs[0], HOLD, Math.floor(random() * 4) as TopTurns, random);
        const alg = item.algs[Math.floor(random() * item.algs.length)];
        drill.show(task(item), start, HOLD);
        expect([drill.phase, drill.isOnScreen, drill.facelets]).toEqual(['case', true, start]);
        play(solution(start, item, alg, grip));
        expect(results, `${item.label} with ${alg} held ${grip.up}${grip.front}`).toHaveLength(1);
        expect(results[0]).toMatchObject({ caseId: item.id, outcome: 'solved', recognition: 100 });
        expect(isReached(drill.facelets, item.stage, 'U')).toBe(true);
      }
    }
  });

  it('remember how the cube was held for the next case', () => {
    const { drill, results, play, task } = setUp();
    const grip: Hold = { up: 'R', front: 'B' };
    for (const id of ['oll2-sune', 'pll2-ua', 'f2l-3']) {
      const item = caseById(id)!;
      const start = randomTarget(item, item.algs[0], HOLD, 0, randomFrom(2));
      drill.show(task(item), start, HOLD);
      const turns = quarters(solution(start, item, item.algs[0], grip));
      turns.forEach((turn, i) => {
        play([turn]);
        // From the second case on, even the first turn is shown right.
        if (results.length && drill.phase === 'case' && id !== 'oll2-sune') {
          const right = quarters(solution(start, item, item.algs[0], HOLD)).slice(0, i + 1);
          expect(drill.facelets).toBe(applyTurns(start, right));
        }
      });
    }
    expect(results.map(({ outcome }) => outcome)).toEqual(['solved', 'solved', 'solved']);
    expect(sameHold(drill.grip!, grip)).toBe(true);
  });

  it('know how the cube is held after an algorithm with rotations', () => {
    const { drill, results, play, task } = setUp();
    const item = caseById('f2l-10')!;
    let grip: Hold = { up: 'U', front: 'R' };
    for (let i = 0; i < 3; i++) {
      const start = randomTarget(item, "y L' U' L", HOLD, 0, randomFrom(4));
      drill.show(task(item, { alg: "y L' U' L", known: ["y L' U' L"] }), start, HOLD);
      const played = resolve(parseAlg("y L' U' L"), grip);
      play(played.turns);
      grip = played.hold;
      expect(results).toHaveLength(i + 1);
      expect(drill.grip).toEqual(grip);
    }
  });

  it('show the algorithm after a full turn of any layer, and ignore the cube between two cases', () => {
    const { drill, results, play, task } = setUp();
    const item = caseById('oll2-sune')!;
    const start = randomTarget(item, item.algs[0], HOLD, 0, randomFrom(6));
    drill.show(task(item), start, HOLD);
    play(parseTurns('L L L'));
    expect(drill.revealed).toBe(false);
    play(parseTurns('L'));
    expect(drill.revealed).toBe(true);
    expect(drill.facelets).toBe(start);
    play(solution(start, item, item.algs[0], HOLDS[3]));
    expect(results[0].outcome).toBe('helped');
    const after = drill.facelets;
    play(parseTurns("R U R'"));
    expect(drill.facelets).toBe(after);
  });

  it('tell the sides apart as soon as a case has shown how the cube is held', () => {
    const grip: Hold = { up: 'R', front: 'B' };
    const four = (face: string) => resolve(parseAlg(`${face} ${face} ${face} ${face}`), grip).turns;
    const { drill, play, task } = setUp();
    const show = (id: string) => {
      const item = caseById(id)!;
      const start = randomTarget(item, item.algs[0], HOLD, 0, randomFrom(2));
      drill.show(task(item), start, HOLD);
      return () => play(solution(start, item, item.algs[0], grip));
    };
    const solve = show('oll2-sune');
    // Before that, every side shows the algorithm.
    expect(drill.knowsSides).toBe(false);
    play(four('R'));
    expect([drill.revealed, drill.wantsSkip]).toEqual([true, false]);
    solve();
    expect(drill.knowsSides).toBe(true);
    expect(drill.seen(resolve(parseAlg('D'), grip).turns[0]).face).toBe('D');
    show('oll2-t');
    play(four('L'));
    expect([drill.revealed, drill.wantsSkip]).toEqual([true, false]);
    play(four('R'));
    expect(drill.wantsSkip).toBe(true);
  });

  it('never take the middle of an algorithm for a solved pair in another grip', () => {
    const item = caseById('f2l-29')!;
    const [alg] = item.algs;
    for (const trust of ['earlier', 'sensed'] as const)
      for (const topTurns of [0, 1, 2, 3] as const) {
        const start = randomTarget(item, alg, HOLD, topTurns, randomFrom(topTurns + 1));
        const moves = parseAlg(alg);
        const top = topTurnsBefore(start, moves, HOLD, 'f2l')!;
        const finder = new GripFinder(start, HOLD, 'f2l', item.algs, HOLD, trust);
        for (const turn of quarters([...(top ? [{ face: HOLD.up, amount: top }] : []), ...resolve(moves, HOLD).turns])) {
          expect(finder.turn(turn, false)).toBe(false);
          expect(finder.grip).toEqual(HOLD);
        }
      }
  });

  it('lead through a wrong turn of the shown algorithm and back', () => {
    const { drill, results, play, task } = setUp();
    const item = caseById('oll2-sune')!;
    const start = randomTarget(item, item.algs[0], HOLD, 0, randomFrom(6));
    const grip: Hold = { up: 'F', front: 'L' };
    drill.show(task(item, { showAlg: true }), start, HOLD);
    play(resolve(parseAlg("R U R' F"), grip).turns);
    expect(drill.guide!.fix).toHaveLength(1);
    play(drill.inHand(drill.guide!.fix));
    expect(drill.guide!.fix).toEqual([]);
    play(drill.inHand(drill.guide!.remaining));
    expect(results[0].outcome).toBe('guided');
  });
});

describe('whole last layers', () => {
  const taskOf = (facelets: Facelets, kind: LayerKind): DrillTask | null => {
    const item = nextInLayer(facelets, kind, 'U');
    return item && { item, alg: item.algs[0], known: item.algs, showAlg: false, isRetry: false, next: (reached) => taskOf(reached, kind) };
  };

  it('lead from OLL through PLL to a solved cube, on the cube and on the screen', () => {
    const random = randomFrom(21);
    const lengths = new Set<number>();
    for (let i = 0; i < 120; i++) {
      const kind = i % 2 ? 'full' : 'two';
      const onScreen = i % 3 > 0;
      let time = 0;
      const results: DrillResult[] = [];
      const finishes: number[] = [];
      let clock = 0;
      const drill = new Drill(HOLD, { onDone: (result) => results.push(result), onFinished: (ms) => finishes.push(ms) }, () => time);
      const play = (turns: Turn[]) =>
        quarters(turns).forEach((turn) => {
          time += 100;
          if (drill.phase !== 'setup' && drill.phase !== 'idle') clock = drill.elapsed;
          drill.turn(turn, time, time);
        });
      if (onScreen) {
        const start = randomLayer(HOLD, random);
        drill.show(taskOf(start, kind)!, start, HOLD);
      } else {
        const plans = layerSetup(SOLVED, HOLD, kind, (item) => item.algs, random)!;
        drill.begin(taskOf(applyTurns(SOLVED, plans[0].turns), kind)!, plans);
        play(plans[0].turns);
      }
      const shown = time;
      let grip = onScreen ? HOLDS[(i * 7) % 24] : drill.hold;
      while (drill.phase === 'case') {
        const { item, alg } = drill.task!;
        const moves = parseAlg(alg);
        const amount = topTurnsBefore(drill.facelets, moves, drill.hold, item.stage)!;
        const before = results.length;
        if (!onScreen) grip = drill.hold;
        const played = resolve(moves, grip);
        play(simplify([...(amount ? [{ face: grip.up, amount } as Turn] : []), ...played.turns]));
        grip = played.hold;
        expect(results.length, `${i}: ${item.label}`).toBe(before + 1);
      }
      if (drill.phase === 'finish') {
        const top = (['U', 'R', 'F', 'D', 'L', 'B'] as const).flatMap((face) => ([1, 2, 3] as const).map((amount) => ({ face, amount })));
        play(drill.inHand([top.find((turn) => applyTurns(drill.facelets, [turn]) === SOLVED)!]));
      }
      expect(drill.facelets).toBe(SOLVED);
      expect(finishes).toHaveLength(1);
      expect(results.every(({ outcome }) => outcome === 'solved')).toBe(true);
      expect(results[0].caseId.startsWith('oll')).toBe(true);
      // Every millisecond belongs to one of the cases or the last turn.
      const sum = results.reduce((total, { recognition, execution }) => total + recognition + execution, finishes[0]);
      expect(sum).toBe(time - shown);
      // The clock on the screen starts with the first turn and runs over all cases.
      expect(clock).toBe(sum - results[0].recognition);
      if (kind === 'two') lengths.add(results.length);
    }
    expect(Math.max(...lengths)).toBe(4);
  });

  it('come up about as often as in real solves', () => {
    const random = randomFrom(77);
    const seen = new Map<string, number>();
    const total = 3000;
    for (let i = 0; i < total; i++) {
      const id = nextInLayer(randomLayer(HOLD, random), 'full', 'U')!.id;
      seen.set(id, (seen.get(id) ?? 0) + 1);
    }
    expect(seen.size).toBe(57);
    // Most cases come up 4 times in 215 layers that aren't oriented yet, symmetric ones 1 or 2 times.
    expect(seen.get('oll-27')! / total).toBeGreaterThan(0.01);
    expect(seen.get('oll-27')! / total).toBeLessThan(0.028);
    for (const item of [caseById('oll-1')!, caseById('oll-27')!]) {
      expect(new Set(variants(pictureOf(item), 'oll', 'D')).size).toBe(item.id === 'oll-1' ? 2 : 4);
    }
  });
});

describe('rounds', () => {
  it('deal every case once and bring missed ones back', () => {
    const rounds = new Rounds(['a', 'b', 'c', 'd', 'e']);
    const seen: string[] = [];
    let last: string | null = null;
    for (let i = 0; i < 6; i++) {
      last = rounds.next(last);
      seen.push(last);
      rounds.answer(last, i !== 0);
    }
    expect(new Set(seen).size).toBe(5);
    expect(seen.filter((id) => id === seen[0])).toHaveLength(2);
    expect(seen[4]).toBe(seen[0]); // three others in between
    expect([rounds.round, rounds.done]).toEqual([1, 5]);
    expect(rounds.next(last)).not.toBe(last);
    expect(rounds.round).toBe(2);
  });

  it('leave skipped cases out of this round only', () => {
    const rounds = new Rounds(['a', 'b', 'c']);
    const skipped = rounds.next(null);
    rounds.skip(skipped);
    expect([rounds.done, rounds.size]).toEqual([0, 2]);
    let last = skipped;
    for (let i = 0; i < 2; i++) {
      last = rounds.next(last);
      expect(last).not.toBe(skipped);
      rounds.answer(last, true);
    }
    expect([rounds.done, rounds.size]).toEqual([2, 2]);
    rounds.next(last);
    expect([rounds.round, rounds.done, rounds.size]).toEqual([2, 0, 3]);
  });

  it('go on after they were saved', () => {
    const rounds = new Rounds(['a', 'b', 'c', 'd']);
    let last = rounds.next(null);
    rounds.answer(last, true);
    last = rounds.next(last);
    rounds.skip(last);
    const again = Rounds.resume(rounds.cases, JSON.parse(JSON.stringify(rounds.save())));
    expect([again.round, again.done, again.size]).toEqual([1, 1, 3]);
    expect([again.next(last), again.next(last)]).toEqual([rounds.next(last), rounds.next(last)]);
  });

  it('count a case once, however often it is repeated', () => {
    const rounds = new Rounds(['a', 'b', 'c', 'd']);
    const first = rounds.next(null);
    rounds.answer(first, true);
    rounds.answer(first, true);
    expect([rounds.done, rounds.size]).toEqual([1, 4]);
    // The last answer decides whether it comes back.
    rounds.answer(first, false);
    rounds.answer(first, false);
    expect(rounds.save().queue.filter((id) => id === first)).toHaveLength(1);
    expect(rounds.done).toBe(0);
    rounds.skip(first);
    expect(rounds.size).toBe(4);
    rounds.answer(first, true);
    expect(rounds.save().queue).not.toContain(first);
    expect(rounds.done).toBe(1);
  });

  it('go on without the count of an older version', () => {
    const old = { queue: ['b'], round: 2, done: 1, skipped: 0 } as unknown as Parameters<typeof Rounds.resume>[1];
    const rounds = Rounds.resume(['a', 'b'], old);
    expect([rounds.round, rounds.done, rounds.next('a')]).toEqual([2, 0, 'b']);
  });

  it('repeats a single case', () => {
    const rounds = new Rounds(['a']);
    expect(rounds.next(null)).toBe('a');
    rounds.answer('a', true);
    expect(rounds.next('a')).toBe('a');
  });
});
