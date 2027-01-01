import { FACES, SOLVED, applyTurn, type Facelets, type Turn } from '../cube/model';
import { isRealCube } from '../cube/validate';
import { GattWriteQueue } from '../vendor/gan/gan-write-queue';
import { writeGattCharacteristicValue } from '../vendor/gan/gatt-characteristic-write';
import type { SmartCubeEvent, SmartCubeLink } from '../vendor/smartcube/types';
import { createBatteryCheck } from './battery';
import type { Brand } from './brands';
import { between, saveCorrection, savedCorrection } from './correction';
import type { CubeEvent, CubeSource } from './source';

/** The connection to a cube that is not from GAN. The brands differ in what they tell, and this evens it out. */

export const FIRST_STATE_TIMEOUT = 3000;

/** So long after the last turn, the cube is asked for its position. Maybe a turn got lost. */
const CALM = 1000;
/** A position can overtake the message about the turn that led to it, by no more than this. */
const OVERTAKEN = 200;
/** So often, and so long, a cube is asked whether it counts as solved now. */
const RESET_ATTEMPTS = 3;
const RESET_ANSWER = 500;

const QUARTERS: Turn[] = FACES.flatMap((face) => [{ face, amount: 1 } as const, { face, amount: 3 } as const]);

/** The one or two quarter turns between two positions. Null if it takes more. */
export function turnsBetween(from: Facelets, to: Facelets): Turn[] | null {
  for (const turn of QUARTERS) if (applyTurn(from, turn) === to) return [turn];
  for (const first of QUARTERS) {
    const middle = applyTurn(from, first);
    for (const second of QUARTERS) if (applyTurn(middle, second) === to) return [first, second];
  }
  return null;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Connects with the given address. Resolves to null if the cube tells nothing that makes sense. */
export async function openOther(
  gatt: BluetoothRemoteGATTServer,
  name: string,
  address: string,
  brand: Brand,
  onEvent: (event: CubeEvent) => void,
): Promise<CubeSource | null> {
  const { device } = gatt;
  let isOpen = false;
  let isOver = false;
  const emit = (event: CubeEvent) => void (isOpen && onEvent(event));

  /** Where the cube thinks it is. */
  let position: Facelets | null = null;
  /** Where it thinks it is when it is solved. */
  let solvedAs = SOLVED;
  const asShown = (own: Facelets) => (solvedAs === SOLVED ? own : between(solvedAs, own));

  const { link, close } = openLink(gatt, (event) => void (isOver || handle(event)));
  const driver = brand.createDriver(link, name, address);
  const battery = createBatteryCheck(() => void driver.send('REQUEST_BATTERY').catch(() => {}));
  let batteryLevel: number | null = null;

  /** Counts all turns, to see whether there was one since the cube was asked for its position. */
  let turns = 0;
  let turnsWhenAsked = 0;
  let calmTimer: ReturnType<typeof setTimeout> | undefined;
  let overtakenTimer: ReturnType<typeof setTimeout> | undefined;
  /** Gets the next position, and nobody else does. */
  let onAnswer: ((facelets: Facelets | null) => void) | null = null;

  const ask = () => {
    turnsWhenAsked = turns;
    driver.send('REQUEST_FACELETS').catch(() => {});
  };

  /** The next position that the cube tells, or null if there is none in time. */
  const answer = (timeout: number) =>
    new Promise<Facelets | null>((resolve) => {
      const timer = setTimeout(() => onAnswer?.(null), timeout);
      onAnswer = (facelets) => {
        clearTimeout(timer);
        onAnswer = null;
        resolve(facelets);
      };
    });

  const turned = (turn: Turn, cubeTime: number | null, hostTime: number | null) => {
    if (position) position = applyTurn(position, turn);
    emit({ type: 'turn', turn, cubeTime, hostTime });
    battery.check();
    clearTimeout(calmTimer);
    calmTimer = setTimeout(ask, CALM);
  };

  /** Whether `correct` has found another position than the turns could explain. */
  let hasJumped = false;
  /** The cube is somewhere else than its turns have told. */
  const correct = (facelets: Facelets, hostTime: number | null) => {
    const missing = turnsBetween(position!, facelets);
    if (missing) return missing.forEach((turn, i) => turned(turn, null, i === missing.length - 1 ? hostTime : null));
    position = facelets;
    hasJumped = true;
    // The cube counts as solved again, because of its own app or because it took its time to believe that.
    if (solvedAs !== SOLVED && (facelets === SOLVED || turnsBetween(SOLVED, facelets)?.length === 1)) {
      solvedAs = SOLVED;
      saveCorrection(name, null);
    }
    emit({ type: 'state', facelets: asShown(facelets) });
  };

  const handle = (event: SmartCubeEvent) => {
    switch (event.type) {
      case 'MOVE':
        turns++;
        clearTimeout(overtakenTimer);
        turned({ face: FACES[event.face], amount: event.direction === 0 ? 1 : 3 }, event.cubeTimestamp, event.localTimestamp);
        break;
      case 'FACELETS': {
        const { facelets, localTimestamp = null, mayOvertake } = event;
        if (!isRealCube(facelets)) break;
        if (onAnswer) onAnswer(facelets);
        else if (!position) position = facelets;
        else if (facelets === position) break;
        else if (!mayOvertake) correct(facelets, localTimestamp);
        else if (turns === turnsWhenAsked) {
          clearTimeout(overtakenTimer);
          overtakenTimer = setTimeout(() => correct(facelets, null), OVERTAKEN);
        }
        break;
      }
      case 'GYRO':
        emit({ type: 'gyro', quaternion: event.quaternion, ...(!event.knowsUp && { isRelative: true }) });
        break;
      case 'BATTERY': {
        const level = Math.min(100, event.batteryLevel);
        if (!Number.isFinite(level)) break;
        battery.answered();
        if (level === batteryLevel) break;
        batteryLevel = level;
        emit({ type: 'battery', level });
        break;
      }
    }
  };

  const stop = () => {
    isOver = true;
    clearTimeout(calmTimer);
    clearTimeout(overtakenTimer);
    onAnswer?.(null);
    close();
    device.removeEventListener('gattserverdisconnected', onDisconnected);
  };
  const onDisconnected = () => {
    stop();
    emit({ type: 'disconnect' });
  };
  device.addEventListener('gattserverdisconnected', onDisconnected);

  try {
    await driver.start();
  } catch (error) {
    stop();
    if (gatt.connected) throw error;
    return null;
  }
  if (!isOver) position ??= await answer(FIRST_STATE_TIMEOUT);
  if (isOver || !position) {
    stop(); // keeps the Bluetooth link for the next try
    return null;
  }

  const saved = savedCorrection(name);
  if (saved && isRealCube(saved) && position !== SOLVED) solvedAs = saved;
  else if (saved) saveCorrection(name, null);

  isOpen = true;
  if (batteryLevel === null) battery.check();
  else emit({ type: 'battery', level: batteryLevel });
  return {
    name,
    isDemo: false,
    facelets: asShown(position),
    async markSolved() {
      clearTimeout(overtakenTimer);
      const before = position!;
      hasJumped = false;
      const canReset = await driver.send('REQUEST_RESET').catch(() => false);
      let told: Facelets | null = null;
      for (let attempt = 0; canReset && told !== SOLVED && attempt < RESET_ATTEMPTS; attempt++) {
        if (attempt) await pause(RESET_ANSWER);
        const next = answer(RESET_ANSWER);
        ask();
        told = (await next) ?? told;
      }
      if (isOver) throw new Error('The cube is gone');

      // Without an answer, the cube probably did what it was told. If it has jumped, it surely did, and was turned since.
      const isReset = told === SOLVED || (canReset && (hasJumped || told !== position));
      if (isReset && !hasJumped) position = told ?? SOLVED;
      solvedAs = isReset ? SOLVED : before;
      saveCorrection(name, solvedAs === SOLVED ? null : solvedAs);
      emit({ type: 'state', facelets: asShown(position!) });
    },
    async disconnect() {
      if (!isOver) onDisconnected();
      gatt.disconnect();
    },
  };
}

/** What the drivers need of Web Bluetooth. Only one thing happens at a time, because Chrome refuses a second one. */
function openLink(gatt: BluetoothRemoteGATTServer, emit: SmartCubeLink['emit']): { link: SmartCubeLink; close(): void } {
  const queue = new GattWriteQueue();
  const known = new Map<string, BluetoothRemoteGATTCharacteristic>();
  const listeners = new AbortController();

  const use = <T>(service: string, uuid: string, work: (characteristic: BluetoothRemoteGATTCharacteristic) => Promise<T>) =>
    queue.enqueue(async () => {
      const characteristic = known.get(uuid) ?? (await (await gatt.getPrimaryService(service)).getCharacteristic(uuid));
      known.set(uuid, characteristic);
      return work(characteristic);
    });

  return {
    link: {
      emit,
      listen: (service, uuid, onMessage) =>
        use(service, uuid, async (characteristic) => {
          const listener = () => onMessage(characteristic.value!);
          characteristic.addEventListener('characteristicvaluechanged', listener, { signal: listeners.signal });
          await characteristic.startNotifications();
        }),
      read: (service, uuid) => use(service, uuid, (characteristic) => characteristic.readValue()),
      write: (service, uuid, data) => use(service, uuid, (characteristic) => writeGattCharacteristicValue(characteristic, data)),
    },
    close: () => listeners.abort(),
  };
}
