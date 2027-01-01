import { parseTurns, type Face, type Turn } from '../src/cube/model';
import { GanGen4CubeEncrypter } from '../src/vendor/gan/gan-cube-encrypter';
import * as gan from '../src/vendor/gan/gan-cube-definitions';
import { macStringToSaltOrThrow } from '../src/vendor/gan/gan-mac-salt';

export interface Recording {
  device: { name: string; mac: string };
  traffic: { t: number; op: string; data?: string }[];
  events: { t: number; event: any }[];
}

const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g)!, (byte) => parseInt(byte, 16));

const encrypterFor = (mac: string) => {
  const { key, iv } = gan.GAN_ENCRYPTION_KEYS[0];
  return new GanGen4CubeEncrypter(new Uint8Array(key), new Uint8Array(iv), macStringToSaltOrThrow(mac));
};

/** What the fake cubes have in common. */
export interface FakeDevice extends EventTarget {
  readonly name: string;
  readonly mac: string;
  readonly gatt: any;
}

export class FakeCharacteristic extends EventTarget {
  value?: DataView;
  readonly properties = { write: true, writeWithoutResponse: false };
  readonly written: Uint8Array[] = [];
  onWrite?: (data: Uint8Array) => void;
  onRead?: () => Uint8Array;

  constructor(readonly uuid: string, readonly service: { device: FakeDevice }) {
    super();
  }
  async startNotifications() {
    return this;
  }
  async stopNotifications() {
    return this;
  }
  async readValue() {
    return (this.value = new DataView(this.onRead!().slice().buffer));
  }
  async writeValueWithResponse(data: Uint8Array) {
    this.written.push(new Uint8Array(data));
    this.onWrite?.(new Uint8Array(data));
  }
  notify(data: Uint8Array) {
    this.value = new DataView(data.slice().buffer);
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }
}

/** A GAN Gen4 cube at the Web Bluetooth level. It speaks the real, encrypted protocol. */
export class FakeGanDevice extends EventTarget {
  readonly service: any;
  readonly command: FakeCharacteristic;
  readonly state: FakeCharacteristic;
  readonly gatt: any;
  /** In percent, or null for a cube that doesn't answer. */
  battery: number | null = 82;
  batteryRequests = 0;
  protected serial = 0;
  private clock = 5000;
  private readonly history = new Map<number, Turn>();
  private readonly encrypter;

  constructor(
    readonly name: string,
    readonly mac: string,
  ) {
    super();
    this.encrypter = encrypterFor(mac);
    this.service = { uuid: gan.GAN_GEN4_SERVICE, device: this };
    this.command = new FakeCharacteristic(gan.GAN_GEN4_COMMAND_CHARACTERISTIC, this.service);
    this.state = new FakeCharacteristic(gan.GAN_GEN4_STATE_CHARACTERISTIC, this.service);
    this.service.characteristics = [this.command, this.state];
    this.service.getCharacteristic = async (uuid: string) =>
      uuid === this.command.uuid ? this.command : this.state;
    this.gatt = {
      connected: false,
      connect: async () => ((this.gatt.connected = true), this.gatt),
      disconnect: () => {
        if (!this.gatt.connected) return;
        this.gatt.connected = false;
        this.dispatchEvent(new Event('gattserverdisconnected'));
      },
      getPrimaryServices: async () => [this.service],
      getPrimaryService: async () => this.service,
    };
    this.command.onWrite = (data) => {
      const request = this.encrypter.decrypt(data);
      if (request[0] === 0xdd && request[3] === 0xed) setTimeout(() => this.sendSolvedState(), 5);
      if (request[0] === 0xd2) this.serial = 0;
      if (request[0] === 0xd1) setTimeout(() => this.sendHistory(request[2], request[4]), 5);
      if (request[0] === 0xdd && request[3] === 0xef) {
        this.batteryRequests++;
        const { battery } = this;
        if (battery !== null) setTimeout(() => this.send([0xef, 0x02, 0, battery]), 5);
      }
    };
  }

  /** Sends an already encrypted packet, as recorded from a real cube. */
  replay(hex: string) {
    this.state.notify(fromHex(hex));
  }

  protected send(bytes: number[]) {
    const packet = new Uint8Array(20);
    packet.set(bytes);
    this.state.notify(this.encrypter.encrypt(packet));
  }

  /** Some cubes say so before they fall asleep. */
  sayGoodbye() {
    this.send([0xea, 1, 0]);
  }

  sendSolvedState() {
    const bits: string[] = [];
    const push = (value: number, length: number) => bits.push(value.toString(2).padStart(length, '0'));
    push(0xed, 8);
    push(0x10, 8);
    push(this.serial & 0xff, 8);
    push(this.serial >> 8, 8);
    for (let i = 0; i < 7; i++) push(i, 3);
    for (let i = 0; i < 7; i++) push(0, 2);
    push(0, 2);
    for (let i = 0; i < 11; i++) push(i, 4);
    for (let i = 0; i < 11; i++) push(0, 1);
    this.send(bits.join('').padEnd(160, '0').match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
  }

  /** Quarter turns whose packets get lost. The cube tells them again when the app asks. */
  lose(alg: string) {
    for (const turn of parseTurns(alg)) this.count(turn);
  }

  protected count(turn: Turn): number {
    this.serial = (this.serial + 1) & 0xffff;
    this.history.set(this.serial & 0xff, turn);
    return this.serial;
  }

  /** Two turns in each byte, the latest first. */
  private sendHistory(serial: number, amount: number) {
    const codes: Record<Face, number> = { D: 0, U: 1, B: 2, F: 3, L: 4, R: 5 };
    const nibbles = Array.from({ length: amount }, (_, i) => {
      const turn = this.history.get((serial - i) & 0xff);
      return turn ? (codes[turn.face] << 1) | (turn.amount === 3 ? 1 : 0) : 0b1110;
    });
    this.send([0xd1, 1 + amount / 2, serial, ...Array.from({ length: amount / 2 }, (_, i) => (nibbles[2 * i] << 4) | nibbles[2 * i + 1])]);
  }

  /** Tells how the cube is turned as a whole. Each number has a sign and 15 bits. */
  rotate({ x, y, z, w }: { x: number; y: number; z: number; w: number }) {
    const words = [w, x, y, z].map((value) => (value < 0 ? 0x8000 : 0) | Math.round(Math.min(1, Math.abs(value)) * 0x7fff));
    this.send([0xec, 0x10, ...words.flatMap((word) => [word >> 8, word & 0xff])]);
  }

  /** Sends quarter turns. All turns of one call share a packet, as a real cube does for slice moves. */
  turn(alg: string, milliseconds = 120) {
    const mask: Record<Face, number> = { U: 2, R: 32, F: 8, D: 1, L: 16, B: 4 };
    this.send(
      parseTurns(alg).flatMap((turn: Turn) => {
        const { face, amount } = turn;
        this.count(turn);
        this.clock += milliseconds;
        const time = [0, 8, 16, 24].map((shift) => (this.clock >> shift) & 0xff);
        const direction = amount === 3 ? 1 : 0;
        return [0x01, 0x07, ...time, this.serial & 0xff, this.serial >> 8, (direction << 6) | mask[face]];
      }),
    );
  }
}

/** Puts the device behind `navigator.bluetooth`, as if the user had picked it in Chrome's dialog. */
export function installFakeBluetooth(device: FakeDevice): void {
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: { requestDevice: async () => device },
  });
}
