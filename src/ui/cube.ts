import { computed, signal } from '@preact/signals';
import type { AlgCase } from '../algs/library';
import { connectCube, ConnectError } from '../bluetooth/connect';
import type { CubeEvent, CubeSource } from '../bluetooth/source';
import { FACES, sameHold, type Face, type Hold } from '../cube/geometry';
import { applyTurn, SOLVED, type Facelets, type Turn } from '../cube/model';
import { CORNERS, EDGES, type Piece } from '../cube/pieces';
import { checkHold, type Asked, type Holding } from '../cube/holdCheck';
import { atFirst, HoldSensor, rather, turning, withTop, type Held, type Likely } from '../cube/holdSensor';
import { isApart, type Quaternion } from '../cube/rotation';
import { enterDemo, guest, leaveDemo, settings } from '../data/store';
import { DemoCube } from '../demoCube';
import { withEitherHand, type HeldWay } from '../train/grip';
import { cubeSpeed } from '../timer/clockSpeed';
import { asSeenBy } from '../train/setup';
import type { Meaning, Seen } from '../train/signs';
import { CubeView } from '../view/cubeView';
import { play, prepareSounds } from './sound';
import { words } from '../words';

/** The connected cube, shared by all pages. */
export const cube = signal<CubeSource | null>(null);
export const battery = signal<number | null>(null);
export const connecting = signal(false);
/** What happened to the connection, until the next turn. */
export const notice = signal('');
/** What was lost with the connection. It stays when the cube is back, until the next solve or round begins. */
export const lost = signal('');
/** The user has let go of the cube by hand, for example to use it with another app. */
export const isReleased = signal(false);
/** The cube's position. Changes with every turn. */
export const facelets = signal<Facelets>(SOLVED);

export const canConnect = 'bluetooth' in navigator;

/** The page that currently cares about turns. */
export interface TurnReceiver {
  turn(turn: Turn, cubeTime: number | null, hostTime: number | null): void;
  /** The position changed without a turn: another cube, or the cube corrected itself. */
  moved(): void;
  /** The cube was turned as a whole, as its sensor measures it. */
  rotated?(rotation: Quaternion, at: number): void;
  /** A guest has come or gone, and what the other one had under way goes on. */
  handOver?(): void;
}

let receiver: TurnReceiver | null = null;

/** Whether this page is there already. Until then, there is no use in preparing anything for it. */
export const isReceiving = (who: TurnReceiver): boolean => receiver === who;

const solver = computed(() => guest.value?.since ?? '');
let isFirst = true;
solver.subscribe(() => {
  if (isFirst) return void (isFirst = false);
  // First, every training has to put back what belongs to whoever is solving now.
  queueMicrotask(() => receiver?.handOver?.());
});

/** The page can't be seen, or only since a moment ago. A phone lets go of the cube then. */
let isAway = document.hidden;
/** The news of a lost connection may only arrive once the page is back. */
const NEWS = 1500;
let awayTimer: ReturnType<typeof setTimeout>;
document.addEventListener('visibilitychange', () => {
  clearTimeout(awayTimer);
  if (document.hidden) isAway = true;
  else awayTimer = setTimeout(() => (isAway = false), NEWS);
});

/** Whether the cube is gone because the user has left the app, and not because of the cube. */
export const hasLeft = (): boolean => isAway && words.leavingEnds;

/** Something under way is lost, because the cube is gone. */
export function noteLost(what: 'solve' | 'round'): void {
  // A demo that ends says nothing.
  if (!notice.value) return;
  lost.value = hasLeft()
    ? `Your ${what} isn't saved, because you left Auf. To use another app at the same time, open both in split screen.`
    : `The cube disconnected during your ${what}, so it isn't saved.`;
  notice.value = `${lost.value} ${words.connectAgain}`;
}

export function receiveTurns(next: TurnReceiver): () => void {
  receiver = next;
  next.moved();
  return () => {
    if (receiver === next) receiver = null;
  };
}

let view: CubeView | null = null;
const host = document.createElement('div');
host.className = 'cube-host';

/** The live 3D cube. There is only one, which moves from page to page. */
export function liveView(): { view: CubeView; host: HTMLElement } {
  view ??= new CubeView(host);
  return { view, host };
}

export function expectHold(hold: Hold): void {
  liveView().view.expectHold(hold);
  if (cube.value instanceof DemoCube) cube.value.hold = hold;
}

export const confirmHold = (hold: Hold) => liveView().view.confirmHold(hold);

/** Everything on the picture is grey except these pieces. Null shows all colours again. */
export const highlight = (pieces: Piece[] | null) => liveView().view.highlight(pieces && pieces.map(({ faces }) => faces));

/**
 * Shows a case with what matters for it. The pieces of a pair can be at the back, where only one sticker shows, so the last
 * layer is grey: nobody mixes them up. `highlight(null)` shows all colours again.
 */
export function lookAt({ stage }: AlgCase, { up }: Hold): void {
  if (stage !== 'f2l') return highlight(null);
  const below = [...EDGES, ...CORNERS].filter(({ faces }) => !faces.includes(up));
  highlight(below);
}

/** The picture shows a case that the real cube doesn't have. */
let isPretending = false;

/** Shows any position, and nothing of the real cube until `stopPretending`. */
export function pretend(position: Facelets, hold: Hold): void {
  isPretending = true;
  liveView().view.place(position, hold);
  if (cube.value instanceof DemoCube) cube.value.hold = hold;
}

/** Shows a turn of the cube on the screen. `next` is the position after it. */
export function pretendTurn(turn: Turn, next: Facelets): void {
  liveView().view.turn(turn, next);
}

/** Shows the real cube again. Returns whether that changes anything. */
export function stopPretending(): boolean {
  if (!isPretending) return false;
  isPretending = false;
  liveView().view.show(facelets.value);
  return true;
}

/** How the cube was turned as a whole lately, as its sensor measures it. */
let rotations: { at: number; rotation: Quaternion }[] = [];

/** The oldest that is kept. Nobody looks at a case for longer without moving the cube. */
const KEEP_ROTATIONS = 60_000;

/** The newest of them that is at least so many milliseconds old, or the oldest one. Null if the cube doesn't tell. */
export const rotationBefore = (age: number): Quaternion | null =>
  (rotations.findLast(({ at }) => at <= performance.now() - age) ?? rotations.at(0))?.rotation ?? null;

/** What the sensor said in the last so many milliseconds, once every `step` of them. A cube at rest may say nothing new. */
export function rotationsWithin(milliseconds: number, step: number): Quaternion[] {
  const ages = Array.from({ length: Math.max(0, Math.floor(milliseconds / step)) }, (_, i) => i * step);
  return ages.map(rotationBefore).filter((rotation) => rotation !== null).reverse();
}

const sensor = new HoldSensor();

const byCertainty = (all: Held[]) => all.sort((a, b) => b.certainty - a.certainty);

/** The ways to hold the cube during a moment, the most likely one first. Null if it has no sensor. */
export const heldDuring = (moment: Quaternion[], likely: Likely): Held[] | null => (moment.length ? byCertainty(sensor.tell(moment, likely)) : null);
export const heldAt = (rotation: Quaternion, likely: Likely): Held => byCertainty(sensor.tell([rotation], likely))[0];

/** A hand is never quite still, so what the sensor said within so many milliseconds counts together. */
const MOMENT = 700;
/** What the sensor has said just now. */
export function lastMoment(length = MOMENT): Quaternion[] {
  const since = performance.now() - Math.min(length, MOMENT);
  return rotations.filter(({ at }, i) => at > since || i === rotations.length - 1).map(({ rotation }) => rotation);
}

/** The most likely way in which the cube is held now. */
export const heldNow = (likely: Likely): Held | null => heldDuring(lastMoment(), likely)?.[0] ?? null;

/** So long, the cube has to be held in the same way until the page believes it. */
const STILL = 300;

/** How far the cube is held as asked for. Null if there is none, or if it has no sensor. */
export function holdingNow(asked: Asked, before: Holding | null): Holding | null {
  if (!cube.value) return null;
  // The demo cube turns along with the picture.
  if (cube.value.isDemo) return { top: true, front: true, seen: null };
  const moment = lastMoment(STILL);
  return moment.length ? checkHold(asked, moment, sensor, before) : null;
}

/** The cube is on its way to another hold if it turns by more degrees than this in a moment. */
const MOVES = 7;
/** The picture is straight enough if it is off by no more degrees than this. */
const STRAIGHT = 12;

/**
 * The picture shows how the cube is really held, even if the page asks for something else. Returns false as long as the
 * hands still move, because then the picture would end up crooked.
 */
export function showHeld(hold: Hold): boolean {
  const moment = lastMoment(STILL);
  if (!moment.length || isApart(moment[0], moment.at(-1)!, MOVES)) return false;
  if (settings.value.followRotation && !isPretending) liveView().view.turnTo(hold, STRAIGHT);
  return true;
}

/** The user says that the cube is held like this now. Everything the turns have told before was wrong. */
export function teachHold(hold: Hold): void {
  const rotation = rotationBefore(0);
  if (!rotation) return;
  sensor.forget();
  sensor.learn(rotation, rather([hold], 0.95));
}

/**
 * What the user calls a layer of the real cube. It counts how the cube is probably held, and also which layers mean
 * something at the moment. Null if the cube has no sensor.
 */
export function seenNow(turn: Turn, likely: Likely, meaning: Meaning): Seen | null {
  const all = heldDuring(lastMoment(), likely);
  if (!all) return null;
  const sums = FACES.map((face) => all.reduce((sum, { hold, certainty }) => sum + (asSeenBy(hold, turn).face === face ? certainty : 0), 0) * meaning[face]);
  const most = Math.max(...sums);
  return { face: FACES[sums.indexOf(most)], certainty: most / sums.reduce((sum, value) => sum + value, 0), isMeasured: true };
}

/**
 * The same while the page shows the cube held like `hold`. Without a sensor, or for somebody who always goes back to that
 * grip, the picture is right.
 */
export function seenByUser(turn: Turn, hold: Hold, meaning: Meaning): Face {
  const seen = settings.value.basicGrip ? null : seenNow(turn, withTop(hold), meaning);
  return seen?.face ?? asSeenBy(hold, turn).face;
}

/** The sensor is late by about this many milliseconds. */
const LATE = 150;
/** What turns have told about the hands, until the sensor has caught up. */
let lessons: { at: number; likely: Likely }[] = [];
/** The layer that was turned last, and how often in a row. */
let lastLayer: { face: Face; count: number } | null = null;
/** Nobody turns a layer three times in a row to solve something. It is a sign. */
const SIGN = 3;

/**
 * Remembers how the cube is probably held during a turn. A sign tells nothing about that, because it is often done with
 * another layer, or with a cube that was turned as a whole.
 */
function learn({ face }: Turn, likely: Likely): void {
  lastLayer = { face, count: lastLayer?.face === face ? lastLayer.count + 1 : 1 };
  if (lastLayer.count === 1 && rotations.length) lessons.push({ at: performance.now(), likely });
  else if (lastLayer.count === SIGN && !lessons.pop()) sensor.takeBack();
}

/** Whoever follows turns on the page holds the cube as it shows. */
export const learnPicture = (turn: Turn, hold: Hold) => learn(turn, rather([hold], 0.8));

/** Somebody who solves on their own mostly keeps the same side on top, but not always the same one in front. */
export const learnTop = (turn: Turn, hold: Hold) => learn(turn, withTop(hold));

/**
 * Somebody who solves has turned this layer. Most layers are turned with the same few sides in the hand.
 *
 * @param picture how the page shows the cube, for the very first turn
 */
export function learnTurn(turn: Turn, picture?: Hold): void {
  const turned = turning(turn.face);
  const expected = picture && sensor.isNew && !lessons.length ? atFirst(picture) : () => 1;
  learn(turn, (hold) => turned(hold) * expected(hold));
}

/** So sure has it to be how the cube was held. */
const SURE = 0.6;

/**
 * Finds out how the cube was held during a case, and remembers it.
 *
 * @param ways what the turns can mean
 * @param start how the cube was turned as a whole before the first of them. Null if it was just being turned.
 * @param likely how it was probably held then
 */
export function settleHold(ways: HeldWay[], start: Quaternion | null, likely: Hold): { before: Hold; after: Hold | null } | null {
  const end = rotationBefore(0);
  if (!end || !ways.length) return null;
  const all = ways.flatMap((way) => (way.isClear ? [way] : withEitherHand(way)));
  const certainties = sensor.settle(start, end, all.map(({ before, after, isSteady }) => ({ before, after: isSteady ? after : null, likely: sameHold(before, likely) ? 1 : 0.2 })));
  const certainty = (fits: (way: HeldWay) => boolean) => all.reduce((sum, way, i) => sum + (fits(way) ? certainties[i] : 0), 0);
  const best = all[certainties.indexOf(Math.max(...certainties))];
  if (certainty(({ before }) => sameHold(before, best.before)) < SURE) return null;
  return { before: best.before, after: certainty(({ after, isSteady }) => isSteady && sameHold(after, best.after)) < SURE ? null : best.after };
}

/** Another cube, or the same one after a break, starts to measure anew. */
function forgetRotations(): void {
  rotations = [];
  lessons = [];
  lastLayer = null;
  sensor.forget();
}

function noteRotation(rotation: Quaternion): void {
  const at = performance.now();
  receiver?.rotated?.(rotation, at);
  rotations.push({ at, rotation });
  // One older one stays, because a cube at rest may have nothing to tell.
  while (rotations.length > 1 && rotations[1].at < at - KEEP_ROTATIONS) rotations.shift();
  while (lessons.length && lessons[0].at <= at - LATE) sensor.learn(rotation, lessons.shift()!.likely);
}

function handleEvent(event: CubeEvent): void {
  switch (event.type) {
    case 'turn':
      notice.value = '';
      cubeSpeed.note(event.cubeTime, event.hostTime);
      facelets.value = applyTurn(facelets.value, event.turn);
      if (!isPretending) liveView().view.turn(event.turn, facelets.value);
      receiver?.turn(event.turn, event.cubeTime, event.hostTime);
      break;
    case 'state':
      if (event.facelets !== facelets.value) {
        facelets.value = event.facelets;
        if (!isPretending) liveView().view.show(event.facelets);
        receiver?.moved();
      }
      break;
    case 'gyro':
      if (!event.isRelative) noteRotation(event.quaternion);
      // A case on the screen stays as it is: only its turns count, not how the cube is held.
      if (settings.value.followRotation && !isPretending) liveView().view.followGyro(event.quaternion);
      break;
    case 'battery':
      battery.value = event.level;
      break;
    case 'disconnect':
      if (!cube.value) break;
      if (cube.value.isDemo) {
        facelets.value = SOLVED;
        liveView().view.show(SOLVED);
      } else {
        notice.value = isReleased.value ? words.released : `The cube disconnected. ${words.connectAgain}`;
        // Whoever is looking at something else has put it away.
        if (!isReleased.value && !document.hidden) play('lost');
      }
      cube.value = null;
      battery.value = null;
      forgetRotations();
      leaveDemo();
      liveView().view.ignoreGyro();
      receiver?.moved();
      void wakeLock?.release();
      break;
  }
}

function useCube(source: CubeSource): void {
  notice.value = '';
  if (!source.isDemo) {
    isReleased.value = false;
    // Otherwise the turns of the real cube would count as demo times, and nothing would be saved.
    leaveDemo();
  }
  if (cube.value instanceof DemoCube) cube.value.stop();
  cubeSpeed.forget();
  facelets.value = source.facelets;
  forgetRotations();
  liveView().view.ignoreGyro();
  liveView().view.show(source.facelets);
  cube.value = source;
  receiver?.moved();
  prepareSounds();
  void keepScreenOn();
}

export async function connect(): Promise<void> {
  connecting.value = true;
  notice.value = words.pickCube;
  try {
    const source = await connectCube({
      onEvent: handleEvent,
      onProgress: (message) => void (notice.value = message),
      askAddress,
    });
    notice.value = '';
    if (source) useCube(source);
  } catch (error) {
    console.error(error);
    notice.value =
      error instanceof ConnectError
        ? error.message
        : 'Connecting failed. Check that Bluetooth is on and no other app or phone uses the cube, then try again.';
  } finally {
    connecting.value = false;
  }
}

export function startDemo(): void {
  enterDemo();
  useCube(new DemoCube(handleEvent));
}

export function disconnect(): void {
  isReleased.value = cube.value?.isDemo === false;
  void cube.value?.disconnect();
}

/** Tells the cube that it is solved, in case it has lost track. Returns whether that worked. */
export async function markSolved(): Promise<boolean> {
  try {
    await cube.value?.markSolved();
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

/** Lets the demo cube perform turns by itself. */
export function playDemo(turns: Turn[]): void {
  if (cube.value instanceof DemoCube) cube.value.play(turns);
}

/** Turns that are still to come belong to something that is over. */
export function stopDemo(): void {
  if (cube.value instanceof DemoCube) cube.value.play([]);
}

export interface AddressRequest {
  name: string;
  /** The last address that didn't work. */
  rejected: string | null;
  answer(address: string | null): void;
}

export const addressRequest = signal<AddressRequest | null>(null);

function askAddress(name: string, rejected: string | null): Promise<string | null> {
  return new Promise((resolve) => {
    addressRequest.value = {
      name,
      rejected,
      answer(address) {
        addressRequest.value = null;
        resolve(address);
      },
    };
  });
}

let wakeLock: WakeLockSentinel | null = null;

/** Turning a smart cube doesn't count as activity, so the screen would go dark during a session. */
async function keepScreenOn(): Promise<void> {
  if (!cube.value || document.hidden || (wakeLock && !wakeLock.released)) return;
  wakeLock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
}

document.addEventListener('visibilitychange', () => void keepScreenOn());
