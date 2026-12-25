import { sameHold, type Hold } from '../cube/geometry';
import { rather } from '../cube/holdSensor';
import { applyTurn, type Facelets, type Turn } from '../cube/model';
import { isApart, type Quaternion } from '../cube/rotation';
import { settings } from '../data/store';
import { Drill, type DrillEvents, type DrillTask } from '../train/drill';
import { trainingHold } from '../train/hold';
import { cube, expectHold, heldAt, heldDuring, heldNow, lastMoment, learnPicture, learnTurn, pretend, pretendTurn, rotationBefore, rotationsWithin, seenNow, settleHold } from './cube';

/** Before a case begins, only the last seconds tell how the cube was held. */
const LOOKING = 3000;
const STEP = 100;
/** So many steps are longer than a movement of the hand. */
const STEADY = 6;
/** After a last wide turn, the sensor needs a moment until it tells how the cube is held. */
const SETTLED = 350;
/** So long after the first turn, the sensor may still tell how the cube was held before it. */
const LATE = 300;
/** Turned by so many degrees, the cube wasn't still. */
const STILL = 60;
/** The sensor tells so much later how the cube was held at the first turn. */
const DELAY = 200;
/** So sure has it to be that the user turned the cube back. */
const SURE = 0.7;

/** The demo cube isn't in anybody's hands. It turns along with the picture. */
export function basicGrip(): Hold | null {
  const { basicGrip: isOn, cross } = settings.value;
  return isOn && !cube.value?.isDemo ? trainingHold(cross) : null;
}

/** Somebody who solves cases with the cube in their hands: how they hold it, what they turn, and what the picture shows of it. */
export class Hands {
  readonly drill: Drill;
  /** How the cube was turned as a whole during the moment before the current case began. */
  private resting: Quaternion[] = [];
  /** The same at every moment since the case came up, but not longer ago than `LOOKING`. */
  private looking: Quaternion[] = [];
  /** When the first turn of the current case was noticed. */
  private begunAt = -Infinity;

  constructor(events: Pick<DrillEvents, 'onDone' | 'onFinished'>) {
    this.drill = new Drill(trainingHold(settings.value.cross), {
      ...events,
      basicGrip,
      heldNow,
      seenNow,
      heldAtRest: (likely) => heldDuring(this.resting, likely),
      wasHeld: (hold, now) => this.wasHeld(hold, now),
      settle: (ways, likely) => settleHold(ways, this.startedFrom(), likely),
    });
  }

  /** Shows a case without setting it up. The user pretends that the cube in their hands looks like it. */
  show(task: DrillTask, position: Facelets): void {
    const hold = trainingHold(settings.value.cross);
    this.drill.show(task, position, hold, cube.value!.isDemo || settings.value.basicGrip);
    pretend(position, hold);
  }

  turn(turn: Turn, cubeTime: number | null, hostTime: number | null): void {
    const { drill } = this;
    const { phase, hold, facelets: before, isOnScreen } = drill;
    if (phase === 'case' && !drill.started) this.noteRest();
    if (phase === 'case') learnTurn(turn, hold);
    else if (phase === 'setup' && !drill.setup?.current.fix.length) learnPicture(turn, hold);
    drill.turn(turn, cubeTime, hostTime);
    if (isOnScreen) this.showTurn(before);
  }

  /** @param before how the cube was held before the last turn */
  turnPicture(before: Hold): void {
    const { hold, guide, revealed } = this.drill;
    if (!sameHold(before, hold)) expectHold(hold);
    // Without a gyro, the picture turns along with the rotations of the algorithm.
    else if (guide && revealed && !guide.fix.length) expectHold(guide.currentHold);
  }

  /** The cube was turned as a whole. Returns whether that changes what the last turns meant. */
  rotated(rotation: Quaternion, at: number): boolean {
    const { drill } = this;
    if (at > this.begunAt + LATE || !drill.started) return false;
    const held = heldAt(rotation, rather([drill.grip ?? drill.hold]));
    if (held.certainty < SURE || !drill.turnBack(held.hold)) return false;
    this.resting = [rotation];
    pretend(drill.facelets, drill.hold);
    return true;
  }

  /** Moves the cube on the screen. Sometimes a turn tells that the ones before it meant something else. */
  private showTurn(before: Facelets): void {
    const { lastTurn, facelets: after, hold } = this.drill;
    if (applyTurn(before, lastTurn!) === after) pretendTurn(lastTurn!, after);
    else pretend(after, hold);
  }

  private noteRest(): void {
    const { waited, follows } = this.drill;
    this.begunAt = performance.now();
    // Only within a last layer, the turn before was one that can tip the cube over.
    this.resting = lastMoment(follows ? waited - SETTLED : undefined);
    this.looking = rotationsWithin(Math.min(LOOKING, waited - SETTLED), STEP);
  }

  private wasHeld(hold: Hold, now: Hold): boolean {
    const { looking } = this;
    return looking.some((_, i) => {
      const moment = looking.slice(i, i + STEADY);
      if (i % 2 || moment.length < STEADY) return false;
      const [held] = heldDuring(moment, rather([hold, now]))!;
      return held.certainty >= SURE && sameHold(held.hold, hold);
    });
  }

  /** How the cube was turned as a whole at the first turn. Null if somebody turned it right before that or right then. */
  private startedFrom(): Quaternion | null {
    const before = this.resting.at(-1);
    const then = rotationBefore(Math.max(0, performance.now() - this.begunAt - DELAY));
    return before && then && [...this.resting, then].every((one) => !isApart(before, one, STILL)) ? before : null;
  }
}
