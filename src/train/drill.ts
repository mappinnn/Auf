import { algTurns, crossOf, type AlgCase } from '../algs/library';
import { holdMap, sameHold, type Face, type Hold } from '../cube/geometry';
import { applyTurn, SOLVED, type Facelets, type Turn } from '../cube/model';
import { isReached } from '../cube/stages';
import { solveDuration, type TimedTurn } from '../timer/duration';
import { countTurns } from '../timer/breakdown';
import { recordTurns, type Recording } from '../timer/recording';
import { SLIP_TURNS } from '../timer/session';
import { GripFinder, heldWays, isOneHanded, type HeldWay, type Trust } from './grip';
import { AlgGuide } from './guide';
import { HeldGuess } from './held';
import { asSeenBy, SetupTracker, type SetupPlan } from './setup';
import { ALL_THE_WAY, Repeats } from './signs';

export type Outcome =
  /** Solved from memory. */
  | 'solved'
  /** Solved without help, but with many more turns than any known algorithm needs. */
  | 'detour'
  /** The algorithm had to be shown, or the case set up a second time. */
  | 'helped'
  /** The algorithm was on screen from the start, so this was practice and no test. */
  | 'guided';

export interface DrillResult {
  caseId: string;
  outcome: Outcome;
  /** Milliseconds before the first turn. They only count between the cases of a whole last layer. */
  recognition: number;
  /** Milliseconds from the first to the last turn: the time of the case. */
  execution: number;
  turns: number;
  /** The turns as they looked on the screen. */
  recording: Recording;
}

export interface DrillTask {
  item: AlgCase;
  /** The algorithm to show. */
  alg: string;
  /** All algorithms that count as the direct way. */
  known: string[];
  /** Shows the algorithm from the start. */
  showAlg: boolean;
  /** The first try went wrong, so even a perfect solution isn't from memory any more. */
  isRetry: boolean;
  /**
   * For a whole last layer: finds the case that comes next on the same cube. Null if there is none and
   * only the top has to be lined up.
   */
  next?: (facelets: Facelets) => DrillTask | null;
}

/** What a layer that goes all the way round can mean during a case. */
export type Wish = 'show' | 'again' | 'skip';

export type DrillPhase =
  /** Nothing to do yet. */
  | 'idle'
  /** The user turns the cube to the case. */
  | 'setup'
  /** The user solves the case. */
  | 'case'
  /** All cases of a last layer are solved, but the top isn't lined up yet. */
  | 'finish';

export interface DrillEvents {
  onDone(result: DrillResult): void;
  /** The whole cube is solved after a last layer, `time` milliseconds after its last case. */
  onFinished?(time: number): void;
  /** How the real cube is held right now, if its sensor tells. These ways to hold it are more likely than others. */
  heldNow?(expected: Hold[]): Hold | null;
  /** The same just before the first turn of the current case. Null as well if there was no time to hold the cube still. */
  heldAtRest?(): Hold | null;
  /** Whether it was held like this at some moment since the current case came up. */
  wasHeld?(hold: Hold): boolean;
  /** How the real cube is held now, if it was held like `before` at that moment. */
  heldSince?(before: Hold): Hold | null;
  /** Compares what the turns of a solved case say with the sensor. Returns what fits both, or null if that isn't clear. */
  settle?(ways: HeldWay[], likely: Hold): { before: Hold; after: Hold | null } | null;
}

/** Turns of side layers that a solution may have beyond the longest known algorithm. */
const EXTRA_TURNS = 4;
/** So many turns away from the way, a new one is easier than going back. */
const LOST_AFTER = 6;

/**
 * The course of one case after another: set up, solve. The clock starts with the first turn. A case is either set up on the real
 * cube, or it is only on the screen and the user pretends to have it in their hands. Knows nothing about
 * Bluetooth or the page.
 */
export class Drill {
  phase: DrillPhase = 'idle';
  /** The cube to look at: the real one, or the one on the screen. */
  facelets: Facelets = SOLVED;
  task: DrillTask | null = null;
  setup: SetupTracker | null = null;
  guide: AlgGuide | null = null;
  /** The algorithm is on screen. */
  revealed = false;
  /** How the cube is held, as far as the turns so far tell. */
  hold: Hold;
  /** The user asked with the cube to start the case over. */
  wantsAgain = false;
  /** The user asked with the cube for another case. */
  wantsSkip = false;
  /** Which side is on the left and which in front, not only what is on top. On the screen, only a solved case tells. */
  knowsSides = true;
  /** The case is solved, but all of its turns got lost at first, so nobody knows how long they took. */
  isUntimed = false;
  /** Position at the start of the case. */
  caseStart: Facelets = SOLVED;
  /** How the real cube is held, if the case is only on the screen. */
  grip: Hold | null = null;
  /** The same as it seemed before the first turn of the case. */
  private gripAtFirst: Hold | null = null;
  /** The last turn as it looks on the screen. */
  lastTurn: Turn | null = null;
  /** How the real cube was held at the start of the last case, and at its end. */
  heldBefore: Hold | null = null;
  heldAfter: Hold | null = null;
  /** The end in another way, as long as the turns alone leave that open. */
  heldIfTipped: Hold | null = null;
  /** How the user holds the real cube at the start of a case, as far as earlier ones tell. */
  private usual: Hold | null = null;
  /** Another start than the usual one. Only the second one in a row is a new habit. */
  private unusual: Hold | null = null;
  /** The last case wasn't solved, although it had begun. */
  private isBrokenOff = false;

  private finder: GripFinder | null = null;
  private held: HeldGuess | null = null;
  private readySince = 0;
  /** When the clock started: with the first turn of a case or of a whole last layer. */
  private clockSince: number | null = null;
  private startedAt = 0;
  /** An earlier case of the same last layer was just solved. */
  follows = false;
  private timed: TimedTurn[] = [];
  /** Turns of the current case, as seen on the screen and as the cube reported them. */
  private turns: Turn[] = [];
  private reported: Turn[] = [];
  private readonly sign = new Repeats();

  constructor(
    hold: Hold,
    private readonly events: DrillEvents,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.hold = hold;
  }

  /** Leads the real cube to the case. */
  begin(task: DrillTask, plans: SetupPlan[]): void {
    this.clear();
    this.knowsSides = true;
    this.task = task;
    this.setup = new SetupTracker(this.facelets, plans);
    this.phase = 'setup';
    if (this.setup.complete) this.presentSetup();
  }

  /**
   * Shows a case on the screen only. Earlier cases tell how the real cube is held, unless it was put down.
   *
   * @param isFixed the cube is always held as on the screen, like the one for the keyboard
   */
  show(task: DrillTask, facelets: Facelets, hold: Hold, isFixed = false): void {
    this.clear();
    this.facelets = facelets;
    this.hold = hold;
    const held = isFixed ? hold : this.sensed;
    const grip = isFixed ? hold : this.grip && (this.usual ?? this.grip);
    if (isFixed || !grip) this.knowsSides = !!held;
    this.present(task, { grip: grip ?? held ?? hold, trust: isFixed ? 'fixed' : grip ? 'earlier' : 'guess' });
  }

  stop(): void {
    this.clear();
    this.phase = 'idle';
  }

  private clear(): void {
    if (this.started) this.isBrokenOff = true;
    this.task = null;
    this.setup = null;
    this.guide = null;
    this.finder = null;
    this.held = null;
    this.revealed = false;
    this.wantsAgain = false;
    this.wantsSkip = false;
    this.isUntimed = false;
    this.sign.reset();
  }

  /** Takes over the position of the real cube. The current case can't go on from there. */
  setFacelets(facelets: Facelets): void {
    this.facelets = facelets;
    this.grip = null;
    this.usual = null;
    this.unusual = null;
    this.heldIfTipped = null;
    this.stop();
  }

  turn(turn: Turn, cubeTime: number | null, hostTime: number | null): void {
    const { face, count } = this.sign.add(turn, this.seenByUser(turn));
    const isSign = count === ALL_THE_WAY;
    if (isSign) this.sign.reset();
    if (this.phase === 'case') {
      if (this.timed.length === 0) {
        this.startedAt = hostTime ?? this.now();
        this.clockSince ??= this.startedAt;
        if (this.finder && this.finder.trust !== 'fixed') this.chooseGrip(this.finder);
      }
      this.timed.push({ cubeTime, hostTime, noticed: this.now() });
      this.reported.push(turn);
      this.held!.turn(turn);
      if (this.finder?.turn(turn, this.revealed)) this.retell(this.reported.slice(0, -1));
      this.lastTurn = this.finder?.onScreen(turn) ?? turn;
      this.solveWith(this.lastTurn, isSign ? face : null);
      return;
    }
    // Between two cases on the screen, the real cube means nothing.
    if (this.phase === 'idle' && this.grip) return;

    const before = this.facelets;
    this.lastTurn = this.alignedBy(turn) ?? this.finder?.onScreen(turn) ?? turn;
    this.facelets = applyTurn(before, this.lastTurn);
    if (this.phase === 'setup') {
      this.setup!.turn(turn, before, this.facelets);
      this.hold = this.setup!.hold;
      if (this.setup!.complete) return this.presentSetup();
    } else if (this.phase === 'finish' && this.facelets === SOLVED) {
      return this.end();
    }
    this.wantsSkip = isSign && face === 'R' && this.phase !== 'idle';
  }

  /** To line up the top, people turn what is on top in their hands, even if they turned the cube back after the last case. */
  private alignedBy({ face, amount }: Turn): Turn | null {
    const held = this.phase === 'finish' && this.finder && this.finder.trust !== 'fixed' ? this.sensed : null;
    return held && { face: holdMap(this.hold).toCube[holdMap(held).toHolder[face]], amount };
  }

  /** After the case, the real cube turned out to be held in the other way. */
  tip(): void {
    [this.heldAfter, this.heldIfTipped] = [this.heldIfTipped, this.heldAfter];
    if (this.grip) this.grip = this.heldAfter;
  }

  /**
   * Before the first turn: how the real cube is held while the one on the screen is held as shown. Most people always
   * begin in the same way, and turn the cube back to it after an algorithm that has left it in another one.
   */
  private chooseGrip(finder: GripFinder): void {
    const { usual } = this;
    const atRest = this.events.heldAtRest?.() ?? null;
    this.gripAtFirst = atRest ?? this.grip;
    if (!atRest) {
      const others = [this.heldAfter, this.heldIfTipped, this.hold].filter((hold) => hold !== null);
      return finder.regrip(this.grip!, finder.trust, others);
    }
    // Whoever turns the whole cube only after looking at the case turns the one on the screen along with it.
    const wasUsual = !!usual && !!this.events.wasHeld?.(usual);
    this.grip = wasUsual ? usual : atRest;
    finder.regrip(this.grip, 'sensed', this.otherGrips(atRest, wasUsual));
  }

  /** Grips that the first turns may tell instead, because often they make sense in one of them only. */
  private otherGrips(atRest: Hold, wasUsual: boolean): Hold[] {
    const { usual, sensed } = this;
    if (!usual || sameHold(atRest, usual)) return [];
    // Nobody tips the cube over on purpose before they begin, but some look at the case from another side.
    if (wasUsual) return atRest.up === usual.up ? [atRest] : [];
    // A cube that is moving may be on its way back.
    return sensed && sameHold(sensed, atRest) ? [] : [usual];
  }

  /**
   * The sensor is late. Only after the first turn, it may tell that the whole cube was turned back right before it.
   *
   * @returns whether the turns since then meant something else
   */
  turnBack(held: Hold): boolean {
    const { finder, usual } = this;
    if (!this.started || !finder || finder.trust === 'fixed' || !usual || !sameHold(held, usual) || sameHold(finder.grip, usual)) return false;
    finder.regrip(usual, 'sensed', [finder.grip]);
    this.grip = this.gripAtFirst = usual;
    this.retell(this.reported);
    return true;
  }

  private get sensed(): Hold | null {
    return this.events.heldNow?.(this.phase === 'case' ? [] : this.expected) ?? null;
  }

  /** How the real cube is most likely held between two cases. A try that was broken off may have left it in any way. */
  get expected(): Hold[] {
    return this.started || this.isBrokenOff ? [] : [this.heldAfter, this.heldIfTipped, this.usual].filter((hold) => hold !== null);
  }

  private tipIfSensed(): boolean {
    const held = this.sensed;
    const isTipped = !!held && !!this.heldIfTipped && sameHold(held, this.heldIfTipped);
    if (isTipped) this.tip();
    return isTipped;
  }

  /** What the user calls the layer that was turned. */
  seenByUser(turn: Turn): Face {
    const held = this.sensed;
    if (held) return asSeenBy(held, turn).face;
    if (this.phase === 'idle') return asSeenBy(this.heldAfter ?? this.hold, turn).face;
    if (this.phase === 'case') return asSeenBy(this.heldInCase, turn).face;
    return asSeenBy(this.hold, this.finder?.onScreen(turn) ?? turn).face;
  }

  /** How the real cube is held in the middle of a case, if its sensor has nothing to compare with yet. */
  private get heldInCase(): Hold {
    const { before, now } = this.finder ? this.held!.tell(this.gripAtFirst!, this.finder.trust) : this.held!.tell(this.hold, 'fixed');
    // The sensor notices when the cube is tipped over. Which side was in front at first is less certain.
    const since = this.events.heldSince?.(before);
    return since && since.up !== now.up ? since : now;
  }

  /** @param sign the layer that was just turned all the way round */
  private solveWith(turn: Turn, sign: Face | null): void {
    this.facelets = applyTurn(this.facelets, turn);
    this.turns.push(turn);
    this.guide!.turn(turn, this.facelets);
    if (isReached(this.facelets, this.task!.item.stage, crossOf(this.hold))) {
      this.isUntimed = this.timed.every(({ cubeTime, hostTime }) => cubeTime === null && hostTime === null);
      if (!this.isUntimed) this.finish();
      return;
    }
    if (sign) this.obey(sign, turn);
    // Turned too far during the setup, and back again: the solution hasn't begun yet.
    if (this.facelets === this.caseStart && this.turns.length <= SLIP_TURNS) {
      this.timed = [];
      this.turns = [];
      this.reported = [];
      if (!this.follows) this.clockSince = null;
      this.finder?.restart();
      this.held!.restart();
    }
  }

  /** The cube is held differently than it seemed, so these turns meant something else. */
  private retell(turns: Turn[]): void {
    this.facelets = this.caseStart;
    this.turns = [];
    this.guide = this.createGuide();
    for (const turn of turns) {
      const seen = this.finder!.onScreen(turn);
      this.lastTurn = seen;
      this.facelets = applyTurn(this.facelets, seen);
      this.turns.push(seen);
      this.guide.turn(seen, this.facelets);
    }
  }

  /**
   * The layer that the user seems to be turning all the way round, and what for. Until it is round, that looks like a
   * wrong turn. A single turn of the right side is one more often than not.
   */
  get asking(): { face: Face; wish: 'again' | 'skip' } | null {
    const { face, count } = this.sign;
    if (this.phase !== 'case' || !this.guide!.fix.length || !'DR'.includes(face) || count < (face === 'D' ? 1 : 2)) return null;
    const wish = this.wishFor(face, this.reported.at(-1)!, this.turns.length > count);
    return wish === 'again' || wish === 'skip' ? { face, wish } : null;
  }

  /** Shows the algorithm. */
  reveal(): void {
    if (this.phase === 'case') this.revealed = true;
  }

  /** Too far away from the setup or the shown algorithm to go back. */
  get isLost(): boolean {
    const way = this.setup?.current ?? this.guide;
    return (way?.fix.length ?? 0) > LOST_AFTER;
  }

  /** After so many turns, every known algorithm would have solved the case. */
  get shouldBeSolved(): boolean {
    return this.phase === 'case' && this.turnsBeyond >= 0;
  }

  get started(): boolean {
    return this.phase === 'case' && this.timed.length > 0;
  }

  private get recording(): Recording {
    return recordTurns(this.caseStart, this.turns, this.timed);
  }

  /** What was turned in a case that isn't solved. Null if there is nothing, or if nobody knows when it was. */
  get unfinished(): Recording | null {
    return this.started && this.timed.some(({ cubeTime, hostTime }) => cubeTime !== null || hostTime !== null) ? this.recording : null;
  }

  /** Milliseconds since the case came up. */
  get waited(): number {
    return this.now() - this.readySince;
  }

  /** The case is only on the screen. */
  get isOnScreen(): boolean {
    return this.finder !== null;
  }

  /** What to do with the real cube for turns on the screen. */
  inHand(turns: Turn[]): Turn[] {
    return this.finder ? turns.map((turn) => this.finder!.inHand(turn)) : turns;
  }

  /** Milliseconds since the first turn of the case, or of the whole last layer. */
  get elapsed(): number {
    return this.isRunning ? Math.max(0, this.now() - this.clockSince!) : 0;
  }

  /** The clock is running. */
  get isRunning(): boolean {
    return this.clockSince !== null && (this.phase === 'case' || this.phase === 'finish');
  }

  private presentSetup(): void {
    this.hold = this.setup!.hold;
    this.setup = null;
    this.present(this.task!, null);
  }

  private present(task: DrillTask, screen: { grip: Hold; trust: Trust } | null, follows = false): void {
    this.task = task;
    this.phase = 'case';
    this.revealed = task.showAlg;
    this.wantsAgain = false;
    this.sign.reset();
    this.timed = [];
    this.turns = [];
    this.reported = [];
    this.caseStart = this.facelets;
    this.guide = this.createGuide();
    const algs = [task.alg, ...task.known.filter((alg) => alg !== task.alg)];
    this.finder = screen && new GripFinder(this.facelets, this.hold, task.item.stage, algs, screen.grip, screen.trust);
    this.held = new HeldGuess(this.facelets, this.hold, task.item.stage, algs);
    this.grip = this.gripAtFirst = screen?.grip ?? null;
    this.readySince = this.now();
    this.follows = follows;
    if (!follows) this.clockSince = null;
  }

  private createGuide(): AlgGuide {
    return new AlgGuide(this.caseStart, this.task!.alg, this.hold, this.task!.item.stage);
  }

  private finish(): void {
    const { item, showAlg, isRetry, next } = this.task!;
    const result: DrillResult = {
      caseId: item.id,
      outcome: showAlg ? 'guided' : this.revealed || isRetry ? 'helped' : this.turnsBeyond > EXTRA_TURNS ? 'detour' : 'solved',
      recognition: Math.max(0, Math.round(this.startedAt - this.readySince)),
      execution: Math.round(solveDuration(this.timed)),
      turns: countTurns(this.turns),
      recording: this.recording,
    };
    // Whoever follows the algorithm ends up holding the cube as it says.
    const { finder } = this;
    const guide = this.guide!;
    const before = this.hold;
    if (guide.fix.length === 0 && guide.done > 0) this.hold = guide.currentHold;
    if (crossOf(this.hold) !== crossOf(guide.hold)) this.hold = guide.hold;
    // On the screen, the picture turns along only if it was this algorithm. The real cube always did.
    if (finder) this.grip = sameHold(before, this.hold) ? finder.after : finder.gripFor(this.hold);
    this.heldBefore = finder?.before ?? guide.hold;
    this.heldAfter = this.grip ?? this.hold;
    this.heldIfTipped = finder ? (finder.trust === 'fixed' ? null : finder.tipped) : guide.remaining.length ? null : guide.holdIfTipped;
    const isProven = !this.heldIfTipped && (finder ? finder.isClear : !guide.remaining.length && !isOneHanded(guide.alg));
    if (finder?.isUnique || isProven) this.knowsSides = true;
    if (finder?.trust !== 'fixed') this.compareWithSensor(isProven);

    this.isBrokenOff = false;
    this.timed = [];
    const following = next?.(this.facelets);
    const trust = this.finder?.trust;
    if (!next) this.stop();
    this.events.onDone(result);
    if (!next) return;
    if (following) return this.present(following, this.grip && { grip: this.grip, trust: trust === 'fixed' ? 'fixed' : 'earlier' }, true);

    this.phase = 'finish';
    this.guide = null;
    this.revealed = false;
    this.readySince = this.now();
    if (this.facelets === SOLVED) this.end();
  }

  /** The same turns can mean several ways to hold the cube, for example with the other hand. The sensor knows better. */
  private compareWithSensor(isProven: boolean): void {
    const { alg, known } = this.task!;
    const likely = this.gripAtFirst ?? this.heldBefore!;
    const told = this.events.settle?.(heldWays(this.reported, [...new Set([alg, ...known])]), likely);
    if (told) this.heldBefore = told.before;
    if (told?.after) {
      this.heldAfter = told.after;
      this.heldIfTipped = null;
      if (this.grip) this.grip = told.after;
    } else {
      const held = this.sensed;
      if (!this.tipIfSensed() && this.grip && held?.up === this.grip.up && !isProven) this.grip = this.heldAfter = held;
    }
    if (this.follows) return;
    // The first turn of the whole cube may already have belonged to the algorithm.
    const { usual, unusual } = this;
    const before = this.heldBefore!;
    const atRest = this.events.heldAtRest?.() ?? null;
    const isUsual = !!usual && [before, atRest].some((hold) => hold && sameHold(hold, usual));
    // Without the sensor, the last case is all there is to go by.
    const isHabit = !usual || !atRest || (!!unusual && sameHold(unusual, before));
    this.unusual = isUsual || isHabit ? null : before;
    if (!isUsual && isHabit) this.usual = before;
  }

  private end(): void {
    const time = Math.max(0, Math.round(this.now() - this.readySince));
    this.stop();
    this.events.onFinished?.(time);
  }

  /** Many algorithms begin with a rotation. Whoever holds the cube ready for one has another side on the right. */
  private isRightWhenReady(turn: Turn): boolean {
    return this.facelets === this.caseStart && asSeenBy(this.guide!.readyHold, turn).face === 'R';
  }

  /** Quarter turns beyond the longest known algorithm, without those of the top. */
  private get turnsBeyond(): number {
    const quarters = (turns: Turn[], ignored: Face) =>
      turns.reduce((sum, { face, amount }) => sum + (face === ignored ? 0 : amount === 2 ? 2 : 1), 0);
    const longest = Math.max(...this.task!.known.map((alg) => quarters(algTurns(alg), 'U')));
    return quarters(this.turns, this.guide!.hold.up) - longest;
  }

  /**
   * What the user asks for without letting go of the cube: the left side for the algorithm, the bottom to start over
   * and the right side to skip the case. The top does nothing, because people turn it while they think. At the start,
   * the front and the back count as the left side, because somebody may have turned the cube without telling the app.
   * Later on, the turns tell, and the cube was rather tipped over by a wide turn. Once the algorithm is there, any side
   * skips the case, so nobody gets stuck if the app takes the right side for another one.
   *
   * @param canStartOver there are turns to take back
   */
  private wishFor(sign: Face, turn: Turn, canStartOver: boolean): Wish | null {
    if (sign === 'D' && canStartOver) return 'again';
    if ((sign === 'F' || sign === 'B') && canStartOver) return 'again';
    // Any layer will do as long as the app doesn't know which one it is.
    if (!this.knowsSides) return !this.revealed ? 'show' : canStartOver ? 'again' : 'skip';
    if (sign === 'D' || sign === 'U') return null;
    if (sign === 'R' || (!canStartOver && sign !== 'L' && !this.sensed && this.isRightWhenReady(turn))) return 'skip';
    return this.revealed ? 'skip' : 'show';
  }

  private obey(sign: Face, turn: Turn): void {
    const wish = this.wishFor(sign, turn, this.facelets !== this.caseStart);
    if (wish === 'show') this.reveal();
    this.wantsAgain = wish === 'again';
    this.wantsSkip = wish === 'skip';
  }
}
