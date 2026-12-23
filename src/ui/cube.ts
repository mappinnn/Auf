import { computed, signal } from '@preact/signals';
import { connectCube, ConnectError } from '../bluetooth/connect';
import type { CubeEvent, CubeSource } from '../bluetooth/source';
import { HOLDS, sameHold, type Hold } from '../cube/geometry';
import { applyTurn, SOLVED, type Facelets, type Turn } from '../cube/model';
import type { Piece } from '../cube/pieces';
import { holdBySensor, type KnownHold, type Quaternion } from '../cube/rotation';
import { enterDemo, guest, leaveDemo, settings } from '../data/store';
import { DemoCube } from '../demoCube';
import type { HeldWay } from '../train/grip';
import { CubeView } from '../view/cubeView';

/** The connected cube, shared by all pages. */
export const cube = signal<CubeSource | null>(null);
export const battery = signal<number | null>(null);
export const connecting = signal(false);
/** What happened to the connection, until the next turn. */
export const notice = signal('');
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

/** Fades everything on the picture except these pieces. Null shows all of them again. */
export const highlight = (pieces: Piece[] | null) => liveView().view.highlight(pieces && pieces.map(({ faces }) => faces));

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
export const resetView = () => liveView().view.resetOrientation();

/** How the cube was turned as a whole lately, as its sensor measures it. */
let rotations: { at: number; rotation: Quaternion }[] = [];

/** The oldest that is kept. Nobody looks at a case for longer without moving the cube. */
const KEEP_ROTATIONS = 60_000;

/** The newest of them that is at least so many milliseconds old, or the oldest one. Null if the cube doesn't tell. */
export const rotationBefore = (age: number): Quaternion | null =>
  (rotations.findLast(({ at }) => at <= performance.now() - age) ?? rotations.at(0))?.rotation ?? null;

/** All of the last milliseconds, and the one before them, because a cube at rest may have nothing to tell. */
export function rotationsWithin(milliseconds: number): Quaternion[] {
  const since = performance.now() - milliseconds;
  return rotations.filter((_, i) => milliseconds >= 0 && (rotations[i + 1]?.at ?? Infinity) > since).map(({ rotation }) => rotation);
}

/** Solved cases that told how the cube was held, oldest first. Without `isSure`, it was only the most likely way. */
let knownHolds: (KnownHold & { at: number; isSure: boolean })[] = [];
const KNOWN_HOLDS = 5;
/** Later, the sensor may have drifted, or the user may sit somewhere else. */
const KNOWN_FOR = 5 * 60 * 1000;

const knownNow = () => knownHolds.filter(({ at }) => at >= performance.now() - KNOWN_FOR);

/** How the cube was held at this rotation. Null if the sensor doesn't clearly tell, or nothing is known to compare with. */
export function heldAt(rotation: Quaternion | null, expected: Hold[] = []): Hold | null {
  const known = knownNow();
  return rotation && known.length ? holdBySensor(known, rotation, HOLDS, expected) : null;
}

/** Turning a layer makes the cube wobble. So many milliseconds before, it was still calm. */
const CALM = 400;

/** How the cube is held right now. If it seems to be tipped over, but was held as expected just before, it only wobbles. */
export function heldNow(expected: Hold[] = []): Hold | null {
  const isExpected = (held: Hold | null) => !!held && expected.some((hold) => sameHold(hold, held));
  const now = heldAt(rotationBefore(0), expected);
  if (isExpected(now) || !expected.length) return now;
  const before = rotationsWithin(CALM).map((rotation) => heldAt(rotation, expected)).findLast(isExpected);
  return before && now?.up !== before.up ? before : now;
}

/**
 * Finds out how the cube was held during a case, and remembers that to compare later rotations with. As every case does
 * this, it doesn't matter if the sensor drifts over time.
 *
 * @param ways what the turns can mean
 * @param start how the cube was turned as a whole before the first of them
 * @param likely how it was probably held then
 */
export function settleHold(ways: HeldWay[], start: Quaternion | null, likely: Hold): { before: Hold; after: Hold | null } | null {
  const end = rotationBefore(0);
  if (!end || !ways.length) return null;
  const [first, last] = [heldAt(start), heldAt(end)];
  const isSame = (a: Hold | null, b: Hold) => !!a && sameHold(a, b);
  const agrees = ({ before, after }: HeldWay) => Number(isSame(first, before)) + Number(isSame(last, after));
  const most = Math.max(...ways.map(agrees));
  let fitting = ways.filter((way) => agrees(way) === most);
  let known = knownNow();
  if (most === 0) {
    // Nothing to compare with, or the turns contradict it. Then they have to be clear, or it was only a guess as well.
    // The same turns can also be done from behind, with the other hand, but never with another side on top.
    const [{ after, isClear }] = ways;
    const isOne = ways.every(({ before }) => sameHold(before, ways[0].before));
    const isWrong = isOne && (isClear || (!!last && last.up !== after.up));
    if (known.some(({ isSure }) => isSure) && !isWrong) return null;
    known = [];
    // The sensor is late. If the last turn tips the cube over, it still tells how the cube was held before that turn. If
    // it already seems to know the end, it was wrong about the start.
    const isLate = ({ before, after, isSteady, isTipped }: HeldWay) =>
      (isSteady || isTipped) && !!start && isSame(holdBySensor([{ hold: before, rotation: start }], end), after);
    const possible = ways.every(({ isSteady }) => isSteady) ? ways : ways.filter(isLate);
    const usual = possible.filter(({ before }) => sameHold(before, likely));
    fitting = usual.length ? usual : isOne ? possible : [];
    if (!fitting.length) return null;
  }
  const [{ before, after, isClear }] = fitting;
  if (!fitting.every((way) => sameHold(way.before, before))) return null;
  const isSure = isClear || known.some((item) => item.isSure);
  const isSteady = fitting.every((way) => way.isSteady && sameHold(way.after, after));
  // While somebody looks at a case, they may lean the cube or still be turning it, so the end is better if it is clear.
  const isKnownAtEnd = isSteady && (most === 0 || isSame(last, after));
  const isKnownAtStart = !!start && (most === 0 || isSame(first, before));
  if (isKnownAtEnd || isKnownAtStart) {
    const now = isKnownAtEnd ? { hold: after, rotation: end } : { hold: before, rotation: start! };
    knownHolds = [...known, { ...now, at: performance.now(), isSure }].slice(-KNOWN_HOLDS);
  }
  return { before, after: isSteady ? after : null };
}

/** Another cube, or the same one after a break, starts to measure anew. */
function forgetRotations(): void {
  rotations = [];
  knownHolds = [];
}

function noteRotation(rotation: Quaternion): void {
  const at = performance.now();
  receiver?.rotated?.(rotation, at);
  rotations.push({ at, rotation });
  // One older one stays, because a cube at rest may have nothing to tell.
  while (rotations.length > 1 && rotations[1].at < at - KEEP_ROTATIONS) rotations.shift();
}

function handleEvent(event: CubeEvent): void {
  switch (event.type) {
    case 'turn':
      notice.value = '';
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
      noteRotation(event.quaternion);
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
        notice.value = 'The cube disconnected. Turn a face to wake it, then connect again.';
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
  facelets.value = source.facelets;
  forgetRotations();
  liveView().view.ignoreGyro();
  liveView().view.show(source.facelets);
  cube.value = source;
  receiver?.moved();
  void keepScreenOn();
}

export async function connect(): Promise<void> {
  connecting.value = true;
  notice.value = "Pick your cube in Chrome's list. If it's missing, turn a face to wake it.";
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

export const disconnect = () => void cube.value?.disconnect();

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
