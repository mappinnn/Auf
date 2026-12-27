import type { Subscription } from 'rxjs';
import { FACES, SOLVED, type Facelets, type Turn } from '../cube/model';
import { isRealCube } from '../cube/validate';
import * as gan from '../vendor/gan/gan-cube-definitions';
import { GanGen4CubeEncrypter } from '../vendor/gan/gan-cube-encrypter';
import {
  isValidGanGen2Packet,
  isValidGanGen3Packet,
  isValidGanGen4Packet,
} from '../vendor/gan/gan-gen234-packet-validate';
import { macStringToSaltOrThrow } from '../vendor/gan/gan-mac-salt';
import {
  GanCubeClassicConnection,
  GanGen2ProtocolDriver,
  GanGen3ProtocolDriver,
  GanGen4ProtocolDriver,
  type GanCubeEvent,
} from '../vendor/gan/gan-cube-protocol';
import { advertisedAddress, saveAddress, savedAddress, systemAddress } from './address';
import type { CubeEvent, CubeSource } from './source';

/** The same cube model can speak different protocol generations, so its services decide. */
const GENERATIONS = [
  {
    service: gan.GAN_GEN2_SERVICE,
    command: gan.GAN_GEN2_COMMAND_CHARACTERISTIC,
    state: gan.GAN_GEN2_STATE_CHARACTERISTIC,
    createDriver: () => new GanGen2ProtocolDriver(),
    isValid: isValidGanGen2Packet,
  },
  {
    service: gan.GAN_GEN3_SERVICE,
    command: gan.GAN_GEN3_COMMAND_CHARACTERISTIC,
    state: gan.GAN_GEN3_STATE_CHARACTERISTIC,
    createDriver: () => new GanGen3ProtocolDriver(),
    isValid: isValidGanGen3Packet,
  },
  {
    service: gan.GAN_GEN4_SERVICE,
    command: gan.GAN_GEN4_COMMAND_CHARACTERISTIC,
    state: gan.GAN_GEN4_STATE_CHARACTERISTIC,
    createDriver: () => new GanGen4ProtocolDriver(),
    isValid: isValidGanGen4Packet,
  },
];

const FIRST_STATE_TIMEOUT = 3000;

/** The battery level is asked for again after five minutes, or after 30 seconds if there was no answer. */
const BATTERY_CHECK = 5 * 60_000;
const BATTERY_RETRY = 30_000;

export interface ConnectOptions {
  onEvent(event: CubeEvent): void;
  onProgress(message: string): void;
  /** Asks the user for the address. `rejected` is the last one that didn't work, if any. */
  askAddress(name: string, rejected: string | null): Promise<string | null>;
}

export class ConnectError extends Error {}

/** Opens Chrome's device picker and connects. Resolves to null if the user closes a dialog. */
export async function connectCube(options: ConnectOptions): Promise<CubeSource | null> {
  let device: BluetoothDevice;
  try {
    device = await navigator.bluetooth.requestDevice({
      filters: ['GAN', 'gan', 'MG', 'AiCube'].map((namePrefix) => ({ namePrefix })),
      optionalServices: GENERATIONS.map((generation) => generation.service),
      optionalManufacturerData: gan.GAN_CIC_LIST,
    });
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error;
    // Chrome uses the same error for a closed picker and for missing Bluetooth access.
    if (/cancell?ed/i.test(error.message)) return null;
    throw new ConnectError(
      "Chrome can't use Bluetooth. Turn it on in the settings of your computer. On a Mac, also allow it for Chrome under Privacy & Security, Bluetooth.",
    );
  }

  const name = device.name ?? 'GAN cube';
  if (gan.isGan251Device(name)) throw new ConnectError(`${name} is a 2x2 cube. Auf only works with 3x3 cubes.`);
  options.onProgress(`Connecting to ${name}`);

  // The cube stops advertising once it is connected, so this has to come first.
  const saved = savedAddress(name);
  const advertised = saved ? null : await advertisedAddress(device);

  try {
    await openGatt(device);
    for (const address of [saved, advertised]) {
      const cube = address && (await tryAddress(device, name, address, options));
      if (cube) return cube;
    }

    options.onProgress(`Looking up the address of ${name}`);
    let address = await systemAddress(name);
    let rejected: string | null = null;
    for (;;) {
      address ??= await options.askAddress(name, rejected);
      if (!address) {
        device.gatt?.disconnect();
        return null;
      }
      options.onProgress(`Connecting to ${name}`);
      const cube = await tryAddress(device, name, address, options);
      if (cube) return cube;
      rejected = address;
      address = null;
    }
  } catch (error) {
    device.gatt?.disconnect();
    throw error;
  }
}

async function openGatt(device: BluetoothDevice): Promise<BluetoothRemoteGATTServer> {
  if (device.gatt!.connected) return device.gatt!;
  try {
    return await device.gatt!.connect();
  } catch {
    throw new ConnectError(`${device.name} didn't answer. Turn a side to wake it, then connect again.`);
  }
}

/** Connects with the given address. Resolves to null if the cube's data can't be read with it. */
async function tryAddress(
  device: BluetoothDevice,
  name: string,
  address: string,
  { onEvent }: ConnectOptions,
): Promise<CubeSource | null> {
  const gatt = await openGatt(device);
  const services = await gatt.getPrimaryServices();
  const generation = GENERATIONS.find(({ service }) => services.some(({ uuid }) => uuid.toLowerCase() === service));
  if (!generation) throw new ConnectError(`${name} uses a protocol this app doesn't know.`);

  const service = await gatt.getPrimaryService(generation.service);
  const key = gan.GAN_ENCRYPTION_KEYS[name.startsWith('AiCube') ? 1 : 0];
  // All generations encrypt the same way.
  const encrypter = new GanGen4CubeEncrypter(
    new Uint8Array(key.key),
    new Uint8Array(key.iv),
    macStringToSaltOrThrow(address),
  );
  const connection = (await GanCubeClassicConnection.create(
    device,
    await service.getCharacteristic(generation.command),
    await service.getCharacteristic(generation.state),
    encrypter,
    generation.createDriver(),
    { validateDecrypted: generation.isValid },
  )) as GanCubeClassicConnection;

  let nextBatteryCheck = 0;
  /** Only called when the cube is in use, so that it can fall asleep when nobody turns it. */
  const checkBattery = () => {
    const now = performance.now();
    if (now < nextBatteryCheck) return;
    nextBatteryCheck = now + BATTERY_RETRY;
    connection.sendCubeCommand({ type: 'REQUEST_BATTERY' }).catch(() => {});
  };

  const translator = createTranslator(onEvent);
  let subscription: Subscription | undefined;
  const facelets = await new Promise<Facelets | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), FIRST_STATE_TIMEOUT);
    let accepted = false;
    subscription = connection.events$.subscribe((event) => {
      if (accepted) {
        translator.translate(event);
        if (event.type === 'MOVE') checkBattery();
        if (event.type === 'BATTERY') nextBatteryCheck = performance.now() + BATTERY_CHECK;
      } else if (event.type === 'FACELETS' && isRealCube(event.facelets)) {
        accepted = true;
        clearTimeout(timer);
        resolve(event.facelets);
      } else if (event.type === 'DISCONNECT') {
        clearTimeout(timer);
        resolve(null);
      }
    });
    connection.sendCubeCommand({ type: 'REQUEST_FACELETS' }).catch(() => {});
  });

  if (!facelets) {
    subscription?.unsubscribe();
    await connection.onDisconnect(); // stops listening but keeps the Bluetooth link for the next try
    return null;
  }

  saveAddress(name, address);
  checkBattery();
  return {
    name,
    isDemo: false,
    facelets,
    async markSolved() {
      await connection.sendCubeCommand({ type: 'REQUEST_RESET' });
      onEvent({ type: 'state', facelets: SOLVED });
      // The cube may count its turns from zero again. A new driver picks up the count from the next report.
      connection.driver = generation.createDriver();
      translator.restart();
      await connection.sendCubeCommand({ type: 'REQUEST_FACELETS' });
    },
    disconnect: () => connection.disconnect(),
  };
}

/** The cube tells no more than so many turns a second time. */
const MOST_RECOVERED = 16;

function createTranslator(emit: (event: CubeEvent) => void) {
  let lastTurnSerial: number | null = null;
  /** Up to this turn, a report from before the first turn tells everything. */
  let reported: number | null = null;
  const restart = () => void (lastTurnSerial = reported = null);
  const translate = (event: GanCubeEvent) => {
    switch (event.type) {
      case 'MOVE': {
        // A turn that got lost at first may arrive after a report that contains it already.
        if (reported !== null && ((reported - event.serial) & 0xff) < MOST_RECOVERED) break;
        reported = null;
        lastTurnSerial = event.serial & 0xff;
        const turn: Turn = { face: FACES[event.face], amount: event.direction === 0 ? 1 : 3 };
        emit({ type: 'turn', turn, cubeTime: event.cubeTimestamp, hostTime: event.localTimestamp });
        break;
      }
      case 'FACELETS':
        // The report can overtake turns that are still being recovered. Then it is ahead of us, not right.
        if (lastTurnSerial === null || lastTurnSerial === (event.serial & 0xff)) {
          if (!isRealCube(event.facelets)) break;
          if (lastTurnSerial === null) reported = event.serial & 0xff;
          emit({ type: 'state', facelets: event.facelets });
        }
        break;
      case 'GYRO':
        emit({ type: 'gyro', quaternion: event.quaternion });
        break;
      case 'BATTERY':
        emit({ type: 'battery', level: event.batteryLevel });
        break;
      case 'DISCONNECT':
        emit({ type: 'disconnect' });
        break;
    }
  };
  return { translate, restart };
}
