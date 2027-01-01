import { crossOf, type AlgCase } from '../algs/library';
import { bestCross } from '../cross/table';
import type { Face, Hold } from '../cube/geometry';
import { appendTurn, applyTurn, invert, SOLVED, type Facelets, type Turn } from '../cube/model';
import { CORNERS, CROSS_VIEWS, EDGES, finishedPieces, isSlotSolved, type Piece, type Slot } from '../cube/pieces';
import type { GuidedStep } from '../data/records';
import { ScrambleTracker } from '../scramble/tracker';
import type { TimedTurn } from '../timer/duration';
import { recordTurns, type Recording } from '../timer/recording';
import { AlgGuide } from '../train/guide';
import { nextInLayer, type LayerKind } from '../train/layer';
import { asSeenBy } from '../train/setup';
import { ALL_THE_WAY, IN_CASE, Repeats, type Meaning } from '../train/signs';
import { nextPair, pairCase, type AlgOf, type PairPlan } from './pairs';
import { needsLastTurn, openSlots, stepsDone, stepsFor, type GuideStepId } from './steps';

/** What the app shows: nothing, where to look, or the turns. */
export type Help = GuidedStep['help'];

export type Plan =
  /** The shortest way to the cross. */
  | { kind: 'cross'; tracker: ScrambleTracker }
  | { kind: 'pair'; pair: PairPlan; guide: AlgGuide }
  | { kind: 'case'; item: AlgCase; guide: AlgGuide }
  /** Something came apart, or the user wants to start the step over. */
  | { kind: 'back'; tracker: ScrambleTracker; isAsked: boolean };

export interface CourseOptions {
  /** The algorithm to show for a case. */
  algOf: AlgOf;
  /** What the user calls a layer while the app shows the cube like this, if its sensor tells. */
  seenByUser?(turn: Turn, hold: Hold, meaning: Meaning): Face;
  /** What a step shows before anybody asks. */
  startsWith(): Help;
  /** The cube is solved. The recording is null if some of the turns are unknown. */
  onDone(steps: GuidedStep[], recording: Recording | null): void;
}

/** Everything needed to go on later. */
export interface SavedCourse {
  phase: Phase;
  kind: LayerKind;
  hold: Hold;
  steps: GuidedStep[];
  help: Help;
  level: Help;
  made: Turn[];
  start: Facelets;
  good: Facelets;
  target: Facelets | null;
}

/** `finish` is the last turn of the top. */
type Phase = 'idle' | 'scramble' | 'solve' | 'finish' | 'done';

/** Too far away from the turns to follow them again. */
const LOST_AFTER = 6;
/** Nobody wants to undo more turns than a solver needs to get there from anywhere. */
const LONGEST_UNDO = 12;

/** A whole solve without a clock. The app always knows which step comes next, and helps as much as the user wants. */
export class GuidedCourse {
  phase: Phase = 'idle';
  kind: LayerKind = 'two';
  hold: Hold = { up: 'U', front: 'F' };
  facelets: Facelets = SOLVED;
  /** Steps that are done. */
  steps: GuidedStep[] = [];
  /** What is on the screen for the current step, and the most that was. */
  level: Help = 0;
  help: Help = 0;
  plan: Plan | null = null;
  scramble: ScrambleTracker | null = null;
  /** The position a solver has to find a way to. */
  wanted: Facelets | null = null;
  private target: Facelets | null = null;
  /** The step began here. */
  private start: Facelets = SOLVED;
  private sinceStart: Turn[] | null = [];
  /** The latest position in which everything that was done still was. */
  private good: Facelets = SOLVED;
  private sinceGood: Turn[] | null = [];
  /** All turns of this step. */
  private made: Turn[] = [];
  private lastSlot: Slot | null = null;
  /** The whole solve. Null if the app has missed a part of it. */
  private log: { start: Facelets; turns: Turn[]; timed: TimedTurn[] } | null = null;
  private readonly sign = new Repeats();

  constructor(private readonly options: CourseOptions) {}

  get cross(): Face {
    return crossOf(this.hold);
  }

  get stepIds(): GuideStepId[] {
    return stepsFor(this.kind);
  }

  get step(): GuideStepId | null {
    return this.stepIds[this.steps.length] ?? null;
  }

  /** Nothing of what was done before has come apart. */
  get isGood(): boolean {
    return this.facelets === this.good;
  }

  /** The step has begun. */
  get hasTurned(): boolean {
    return this.facelets !== this.start;
  }

  /** The scramble has to be found anew. */
  get isLost(): boolean {
    return (this.scramble?.fix.length ?? 0) > LOST_AFTER;
  }

  /** @param turns lead to the scrambled cube. Without any, the cube is solved as it is. */
  begin(facelets: Facelets, hold: Hold, kind: LayerKind, turns: Turn[]): void {
    Object.assign(this, { facelets, hold, kind, steps: [], plan: null, wanted: null });
    this.sign.reset();
    this.scramble = turns.length ? new ScrambleTracker(facelets, turns) : null;
    this.target = turns.length ? turns.reduce(applyTurn, facelets) : null;
    if (this.scramble) this.phase = 'scramble';
    else this.beginSolve();
  }

  private beginSolve(): void {
    this.phase = 'solve';
    this.scramble = null;
    this.target = null;
    this.log = { start: this.facelets, turns: [], timed: [] };
    this.beginStep();
    this.advance();
  }

  private beginStep(): void {
    this.sign.reset();
    this.start = this.good = this.facelets;
    this.sinceStart = [];
    this.sinceGood = [];
    this.made = [];
    this.lastSlot = null;
    this.level = this.help = this.options.startsWith();
    this.plan = null;
    this.wanted = null;
  }

  turn(turn: Turn, cubeTime: number | null = null, hostTime: number | null = null, noticed = performance.now()): void {
    this.facelets = applyTurn(this.facelets, turn);
    if (this.phase === 'scramble') {
      // Without a scramble, a solver is still looking for the way.
      this.scramble?.turn(turn, this.facelets);
      if (this.scramble?.complete) this.beginSolve();
      return;
    }
    if (this.phase !== 'solve' && this.phase !== 'finish') return;
    this.log?.turns.push(turn);
    this.log?.timed.push({ cubeTime, hostTime, noticed });
    this.sinceStart &&= appendTurn(this.sinceStart, turn);
    this.sinceGood &&= appendTurn(this.sinceGood, turn);
    this.follow(turn);
    if (this.phase === 'finish') return this.finish();
    this.made = appendTurn(this.made, turn);
    const { face, count } = this.sign.add(turn, this.seen(turn));
    if (count === ALL_THE_WAY) this.sign.reset();
    this.advance();
    if (count !== ALL_THE_WAY) return;
    if (face === 'D') this.goBack();
    else if (face !== 'U') this.showMore();
  }

  /** The cube was turned while nobody looked, or it is another one. */
  place(facelets: Facelets): void {
    if (facelets === this.facelets) return;
    this.facelets = facelets;
    this.sign.reset();
    this.plan = null;
    this.sinceStart = this.sinceGood = this.log = null;
    if (this.phase === 'finish') return this.finish();
    if (this.phase !== 'solve') return;
    this.advance();
  }

  /** What the user calls the turn. Without a sensor, that is only right if they hold the cube as the app says. */
  seen(turn: Turn, meaning = IN_CASE): Face {
    return this.options.seenByUser?.(turn, this.hold, meaning) ?? asSeenBy(this.hold, turn).face;
  }

  /** The user is stuck: first where to look, then every turn. */
  showMore(): void {
    if (this.phase !== 'solve' || (this.level === 2 && this.plan)) return;
    this.level = Math.min(this.level + 1, 2) as Help;
    this.help = Math.max(this.help, this.level) as Help;
    if (this.plan?.kind !== 'back') this.plan = null;
    this.update();
  }

  /** Leads back to where the step began. */
  goBack(): void {
    if (this.phase !== 'solve' || !this.hasTurned) return;
    this.lead(this.start, this.sinceStart, true);
  }

  /** A solver has found the way to the position it was asked for. */
  foundWay(from: Facelets, turns: Turn[]): void {
    if (!this.wanted || from !== this.facelets) return;
    this.plan = { kind: 'back', tracker: new ScrambleTracker(from, turns), isAsked: this.wanted === this.start };
    this.wanted = null;
  }

  private lead(to: Facelets, since: Turn[] | null, isAsked: boolean): void {
    this.wanted = null;
    if (since && since.length <= LONGEST_UNDO) this.plan = { kind: 'back', tracker: new ScrambleTracker(this.facelets, invert(since)), isAsked };
    else {
      this.plan = null;
      this.wanted = to;
    }
  }

  private follow(turn: Turn): void {
    const { plan } = this;
    if (plan && 'guide' in plan) plan.guide.turn(turn, this.facelets);
    else if (plan) plan.tracker.turn(turn, this.facelets);
  }

  /** Notes what is done, however it was done. */
  private advance(): void {
    const { cross, kind } = this;
    const done = stepsDone(this.facelets, cross, kind);
    const before = this.steps.length;
    if (done > before) {
      const caseId = this.solvedCase();
      if (this.plan && 'guide' in this.plan && !this.plan.guide.remaining.length) {
        const { holdAfter } = this.plan.guide;
        // Some algorithms leave the cube tipped over. It goes back before the next step.
        if (crossOf(holdAfter) === cross) this.hold = holdAfter;
      }
      this.stepIds.slice(before, done).forEach((step, i) => {
        const isNow = i === 0;
        this.steps.push({ step, help: isNow ? this.help : 0, turns: isNow ? this.made.length : 0, ...(isNow && caseId ? { caseId } : {}) });
      });
      // A step that was done from the start wasn't helped with.
      if (!this.made.length) this.steps[before].help = 0;
      this.beginStep();
      if (done === this.stepIds.length) return this.finish();
    } else if (done === before) {
      this.good = this.facelets;
      this.sinceGood = [];
    }
    this.update();
  }

  /** Only the top has to be lined up, unless the user turns something else by mistake. */
  private finish(): void {
    if (this.facelets === SOLVED) {
      this.phase = 'done';
      this.plan = null;
      this.options.onDone(this.steps, this.log?.turns.length ? recordTurns(this.log.start, this.log.turns, this.log.timed) : null);
      return;
    }
    this.phase = 'finish';
    if (needsLastTurn(this.facelets, this.cross)) {
      this.good = this.facelets;
      this.sinceGood = [];
      this.plan = null;
      this.wanted = null;
    } else if (this.plan?.kind !== 'back' && (this.sinceGood?.length ?? LOST_AFTER) > 1) this.lead(this.good, this.sinceGood, false);
  }

  /** The case that this step was about: how the pair looked that is in its slot now, or the last layer. */
  private solvedCase(): string | null {
    const { step, start, good, cross, kind, facelets } = this;
    if (!step || step === 'cross') return null;
    if (step !== 'pair') return nextInLayer(start, kind, cross)?.id ?? null;
    const filled = openSlots(start, cross).find((slot) => isSlotSolved(facelets, slot));
    if (!filled) return null;
    // If a piece was stuck at first, it's the case that came after freeing it.
    const shown = this.plan?.kind === 'pair' && this.plan.pair.slot === filled ? this.plan.pair.item : null;
    return (pairCase(start, filled, cross) ?? shown ?? pairCase(good, filled, cross))?.id ?? null;
  }

  /** Brings the help in line with the cube. */
  private update(): void {
    const { plan } = this;
    this.wanted = null;
    if (plan?.kind === 'back') {
      const { fix, complete } = plan.tracker;
      if (!complete && !(this.isGood && !plan.isAsked)) {
        if (fix.length > LOST_AFTER) this.lead(plan.isAsked ? this.start : this.good, plan.isAsked ? this.sinceStart : this.sinceGood, plan.isAsked);
        return;
      }
      this.plan = null;
    }
    if (this.isGood) {
      if (this.keeps(this.plan)) return;
      this.plan = this.level ? this.next() : null;
      this.picture = { start: this.facelets, lit: this.lit };
      if (this.plan && this.plan.kind === 'pair') this.hold = this.plan.pair.hold;
    } else if (this.level > 0 && (!this.plan || this.isOff(this.plan))) this.lead(this.good, this.sinceGood, false);
  }

  /** Whether the user is in the middle of the turns on the screen. */
  private keeps(plan: Plan | null): boolean {
    if (this.level < 2 || !plan || plan.kind === 'back') return false;
    if (plan.kind === 'cross') return plan.tracker.fix.length === 0;
    // After freeing a piece, the next pair has to be found.
    return plan.guide.done > 0 && plan.guide.fix.length === 0 && plan.guide.remaining.length > 0;
  }

  private isOff(plan: Plan): boolean {
    // Whoever only looks where the pieces are finds their own way.
    if (this.level < 2) return false;
    return 'guide' in plan && plan.guide.fix.length > LOST_AFTER;
  }

  /** What comes next from here. */
  private next(): Plan | null {
    const { facelets, hold, cross, step } = this;
    if (step === 'cross') {
      const best = bestCross(facelets, cross, (turn) => asSeenBy(hold, turn));
      return { kind: 'cross', tracker: new ScrambleTracker(facelets, best) };
    }
    if (step === 'pair') {
      const pair = nextPair(facelets, hold, this.options.algOf, this.lastSlot);
      if (!pair) return null;
      this.lastSlot = pair.slot;
      return { kind: 'pair', pair, guide: new AlgGuide(facelets, pair.alg, pair.hold, pair.topTurns) };
    }
    const item = step && nextInLayer(facelets, this.kind, cross);
    return item ? { kind: 'case', item, guide: new AlgGuide(facelets, this.options.algOf(item), hold, item.stage) } : null;
  }

  /** The pieces that matter now, and those that are finished. Null if that is all of them. */
  get lit(): Piece[] | null {
    const { plan, facelets, good, cross, level } = this;
    if (!plan || level === 0 || this.phase !== 'solve') return null;
    const view = CROSS_VIEWS[cross];
    switch (plan.kind) {
      case 'back':
        return null;
      case 'cross':
        return view.crossEdges;
      case 'pair': {
        const { slot, kind } = plan.pair;
        const pair = kind === 'insert' ? [slot.corner, slot.edge] : [pieceAt(facelets, slot.corner), pieceAt(facelets, slot.edge)];
        // Some of them leave their places for a moment while the pair goes in.
        return [...finishedPieces(good, view), ...pair];
      }
      case 'case': {
        const { stage } = plan.item;
        if (stage === 'oll-edges') return [...EDGES, ...CORNERS.filter(({ faces }) => !faces.includes(view.top))];
        return stage === 'pll-corners' ? [...CORNERS, ...EDGES.filter(({ faces }) => !faces.includes(view.top))] : null;
      }
    }
  }

  /** What to show in a picture: the cube as it was when the turns on the screen began, and the pieces that mattered. */
  picture: { start: Facelets; lit: Piece[] | null } = { start: SOLVED, lit: null };

  /** How to hold the cube at this moment. */
  get currentHold(): Hold {
    const { plan } = this;
    return plan && 'guide' in plan && this.level === 2 && !plan.guide.fix.length ? plan.guide.currentHold : this.hold;
  }

  save(): SavedCourse {
    const { phase, kind, hold, steps, help, level, made, start, good, target } = this;
    return { phase, kind, hold, steps, help, level, made, start, good, target };
  }

  /** Goes on with a solve. The cube tells where it is as soon as it is connected. */
  restore(saved: SavedCourse): void {
    const { target, ...rest } = saved;
    Object.assign(this, rest, { target, facelets: saved.good, plan: null, wanted: null, scramble: null });
    this.steps = [...saved.steps];
    this.sinceStart = this.sinceGood = this.log = null;
    if (this.phase === 'solve') this.update();
  }

  /** The scramble the user was on the way to. */
  get scrambled(): Facelets | null {
    return this.phase === 'scramble' ? this.target : null;
  }

  stop(): void {
    Object.assign(this, { phase: 'idle', plan: null, wanted: null, scramble: null, steps: [], target: null });
  }
}

/** The piece that is at a place now. */
function pieceAt(facelets: Facelets, { stickers }: Piece): Piece {
  const colors = stickers.map((i) => facelets[i] as Face);
  return [...EDGES, ...CORNERS].find(({ faces }) => faces.length === colors.length && faces.every((face) => colors.includes(face)))!;
}
