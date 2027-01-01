import { applyTurn, FACES, parseTurns, SOLVED, type Face, type Turn } from '../src/cube/model';
import { GIIKER_CTRL_SERVICE, GIIKER_DATA_SERVICE } from '../src/vendor/smartcube/giiker';
import { GOCUBE_SERVICE } from '../src/vendor/smartcube/gocube';
import { MOYU_MHC_SERVICE } from '../src/vendor/smartcube/moyu-mhc';
import { MOYU32_SERVICE, Moyu32Encrypter } from '../src/vendor/smartcube/moyu32';
import { crc16modbus, QIYI_SERVICE, QiYiEncrypter } from '../src/vendor/smartcube/qiyi';
import { FakeCharacteristic, type FakeDevice } from './fakeBluetooth';

/** Cubes from other brands at the Web Bluetooth level. They speak their real protocols, as far as the app needs them. */

const uuid16 = (code: string) => `0000${code}-0000-1000-8000-00805f9b34fb`;
/** The characteristics that the app uses, by their services. */
const PARTS: Record<string, string[]> = {
  [MOYU32_SERVICE]: ['b1', 'b2'].map((end) => MOYU32_SERVICE.replace(/b0$/, end)),
  [MOYU_MHC_SERVICE]: ['1001', '1002', '1003'].map(uuid16),
  [QIYI_SERVICE]: [uuid16('fff6')],
  [GOCUBE_SERVICE]: ['2', '3'].map((n) => GOCUBE_SERVICE.replace('6e400001', `6e40000${n}`)),
  [GIIKER_DATA_SERVICE]: [uuid16('aadc')],
  [GIIKER_CTRL_SERVICE]: [uuid16('aaab'), uuid16('aaac')],
};

/** A cube that says nothing by itself. */
export class SilentCube extends EventTarget implements FakeDevice {
  readonly gatt: any;
  readonly parts = new Map<string, FakeCharacteristic>();

  constructor(
    readonly name: string,
    readonly mac: string,
    services: string[],
  ) {
    super();
    const all = services.map((uuid) => {
      const service: any = { uuid, device: this };
      service.characteristics = (PARTS[uuid] ?? []).map((part) => new FakeCharacteristic(part, service));
      for (const part of service.characteristics) this.parts.set(part.uuid, part);
      service.getCharacteristic = async (part: string) => this.parts.get(part);
      return service;
    });
    this.gatt = {
      device: this,
      connected: false,
      connect: async () => ((this.gatt.connected = true), this.gatt),
      disconnect: () => {
        if (!this.gatt.connected) return;
        this.gatt.connected = false;
        this.dispatchEvent(new Event('gattserverdisconnected'));
      },
      getPrimaryServices: async () => all,
      getPrimaryService: async (uuid: string) => {
        const found = all.find((service) => service.uuid === uuid);
        if (!found) throw new DOMException('No such service', 'NotFoundError');
        return found;
      },
    };
  }
}

/** A cube with a position, which it changes with every turn. */
export abstract class FakeCube extends SilentCube {
  /** Where the cube thinks it is. */
  position = SOLVED;
  battery = 82;
  batteryRequests = 0;
  stateRequests = 0;
  protected clock = 5000;

  /** Quarter turns, one message for each. */
  turn(alg: string, milliseconds = 120): void {
    for (const turn of parseTurns(alg)) {
      this.make(turn, milliseconds);
      this.tellTurn(turn);
    }
  }

  /** Quarter turns whose messages get lost. */
  lose(alg: string, milliseconds = 120): void {
    for (const turn of parseTurns(alg)) this.make(turn, milliseconds);
  }

  protected make(turn: Turn, milliseconds: number): void {
    this.clock += milliseconds;
    this.position = applyTurn(this.position, turn);
  }

  protected abstract tellTurn(turn: Turn): void;

  protected on(part: string, onWrite: (data: number[]) => void): void {
    this.parts.get(part)!.onWrite = (data) => void setTimeout(() => this.gatt.connected && onWrite([...data]), 5);
  }

  protected notify(part: string, data: number[]): void {
    this.parts.get(part)!.notify(Uint8Array.from(data));
  }
}

const bitsToBytes = (bits: string) => bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2));
const toBits = (value: number, length: number) => value.toString(2).padStart(length, '0');

/** MoYu with a name like WCU_MY32_A388. It can't be told that it is solved. */
export class FakeMoyu extends FakeCube {
  private readonly encrypter: Moyu32Encrypter;
  private count = 250;
  private readonly made: { code: number; after: number }[] = [];

  constructor(name = 'WCU_MY32_A388', mac = 'CF:30:16:00:A3:88') {
    super(name, mac, [MOYU32_SERVICE]);
    this.encrypter = new Moyu32Encrypter(mac);
    this.on(PARTS[MOYU32_SERVICE][1], (data) => {
      const [code] = this.encrypter.decrypt(data);
      if (code === 163) this.tellState();
      if (code === 164) this.send([164, this.battery]);
      if (code === 163) this.stateRequests++;
      if (code === 164) this.batteryRequests++;
    });
  }

  private send(bytes: number[]): void {
    this.notify(PARTS[MOYU32_SERVICE][0], this.encrypter.encrypt([...bytes, ...new Array(20 - bytes.length).fill(0)]));
  }

  protected make(turn: Turn, milliseconds: number): void {
    super.make(turn, milliseconds);
    this.count = (this.count + 1) & 0xff;
    this.made.unshift({ code: 2 * 'FBUDLR'.indexOf(turn.face) + (turn.amount === 3 ? 1 : 0), after: milliseconds });
  }

  tellState(): void {
    const stickers = [...'FBUDLR'].map((face) => this.position.slice(9 * FACES.indexOf(face as Face)).slice(0, 9));
    const bits = stickers.map((nine) => [...nine.slice(0, 4), ...nine.slice(5)].map((face) => toBits('FBUDLR'.indexOf(face), 3)).join(''));
    this.send([163, ...bitsToBytes(bits.join('')), this.count]);
  }

  tellTurn(): void {
    const last = Array.from({ length: 5 }, (_, i) => this.made[i] ?? { code: 0, after: 0 });
    const bits = last.map(({ after }) => toBits(Math.min(after, 0xffff), 16)).join('') + toBits(this.count, 8) + last.map(({ code }) => toBits(code, 5)).join('');
    this.send([165, ...bitsToBytes(bits.padEnd(152, '0'))]);
  }

  rotate({ x, y, z, w }: { x: number; y: number; z: number; w: number }): void {
    const view = new DataView(new ArrayBuffer(16));
    [w, x, y, z].forEach((value, i) => view.setInt32(4 * i, Math.round(value * 2 ** 30), true));
    this.send([171, ...new Uint8Array(view.buffer)]);
  }
}

/** MoYu with a name like MHC-1234. A turn is when a layer passes the middle, so its angle comes in small steps. */
export class FakeMhc extends FakeCube {
  canReset = true;
  answers = true;
  /** So many milliseconds pass until it answers. */
  delay = 0;
  private request: number[] = [];

  constructor(name = 'MHC-1234', mac = '') {
    super(name, mac, [MOYU_MHC_SERVICE]);
    this.on(uuid16('1001'), (frame) => {
      const [index, total] = [frame[1] & 15, frame[1] >> 4];
      this.request = [...(index ? this.request : []), ...frame.slice(2)];
      const { request } = this;
      if (index === total - 1 && this.answers) setTimeout(() => this.answer(request), this.delay);
    });
  }

  private answer([header]: number[]): void {
    const command = header & 15;
    const isWrite = !!(header & 16);
    if (command === 3) {
      this.batteryRequests++;
      this.respond(header, true, [0, 0, this.battery, 0, 0, 0, 0, 0]);
    } else if (isWrite) {
      if (this.canReset) this.position = SOLVED;
      this.respond(header, this.canReset, []);
    } else {
      this.stateRequests++;
      // Each side from another corner, in its own order
      const cells = [...'DLBRFU'].flatMap((face) => {
        const nine = [...this.position.slice(9 * FACES.indexOf(face as Face)).slice(0, 9)];
        return (face === 'D' || face === 'U' ? nine : nine.reverse()).map((sticker) => 'DLBRFU'.indexOf(sticker));
      });
      const halves = [...cells, 0, 0, 0, 0, 0, 0];
      this.respond(header, true, Array.from({ length: 30 }, (_, i) => halves[2 * i] | (halves[2 * i + 1] << 4)));
    }
  }

  private respond(header: number, isFine: boolean, payload: number[]): void {
    const body = [(header & 0b11101111) | (isFine ? 16 : 0), ...payload];
    const total = Math.ceil(body.length / 18);
    for (let i = 0; i < total; i++) this.notify(uuid16('1002'), [i, i | (total << 4), ...body.slice(18 * i, 18 * (i + 1))]);
  }

  protected tellTurn({ face, amount }: Turn): void {
    const step = this.step(face, amount === 3 ? -108 : 108);
    this.notify(uuid16('1003'), [3, ...step, ...step, ...step]);
  }

  /** Moves the right side a little and back again. */
  wiggle(): void {
    for (const angle of [36, -36]) this.notify(uuid16('1003'), [1, ...this.step('R', angle)]);
  }

  private step(face: Face, angle: number): number[] {
    const time = Math.round((this.clock / 1000) * 65536);
    const bytes = [time >>> 16, time >>> 24, time, time >>> 8].map((value) => value & 0xff);
    return [...bytes, [3, 4, 5, 1, 2, 0].indexOf(FACES.indexOf(face)), angle & 0xff];
  }
}

/** QiYi, and the XMD Tornado with another name. Auf can't tell it that it is solved. */
export class FakeQiyi extends FakeCube {
  private readonly encrypter = new QiYiEncrypter();
  private readonly made: { code: number; time: number }[] = [];
  acknowledged = 0;
  /** What its stickers say instead of the position, after a slice that was too fast. */
  mistaken: string | null = null;

  constructor(name = 'QY-QYSC-S-A0E6       ', mac = 'CC:A3:00:00:A0:E6') {
    super(name, mac, [QIYI_SERVICE]);
    this.on(uuid16('fff6'), (data) => {
      const message = this.encrypter.decrypt(data);
      if (message[1] === 9 && message[2] === 5) {
        this.stateRequests++;
        this.send([5, ...this.time(this.clock), ...this.stickers(), 0, this.battery]);
      } else if (message[1] === 9) this.acknowledged++;
      const address = message.slice(13, 19).reverse().map((byte) => byte.toString(16).padStart(2, '0')).join(':');
      // It ignores everybody who doesn't know its address.
      if (message[1] !== 21 || address.toUpperCase() !== this.mac) return;
      this.stateRequests++;
      this.send([2, ...this.time(this.clock), ...this.stickers(), 0, this.battery]);
    });
  }

  private time = (clock: number) => [24, 16, 8, 0].map((shift) => (Math.round(clock * 1.6) >>> shift) & 0xff);
  private stickers = () => {
    const shown = this.mistaken ?? this.position;
    return Array.from({ length: 27 }, (_, i) => 'LRDUFB'.indexOf(shown[2 * i]) | ('LRDUFB'.indexOf(shown[2 * i + 1]) << 4));
  };

  private send(content: number[]): void {
    const message = [0xfe, content.length + 4, ...content];
    const sum = crc16modbus(message);
    message.push(sum & 0xff, sum >> 8);
    while (message.length % 16) message.push(0);
    this.notify(uuid16('fff6'), this.encrypter.encrypt(message));
  }

  protected make(turn: Turn, milliseconds: number): void {
    super.make(turn, milliseconds);
    this.made.unshift({ code: 2 * [4, 1, 3, 0, 2, 5].indexOf(FACES.indexOf(turn.face)) + (turn.amount === 3 ? 1 : 2), time: this.clock });
  }

  protected tellTurn(): void {
    const [now, ...before] = this.made;
    const history = Array.from({ length: 11 }, (_, i) => (before[i] ? [...this.time(before[i].time), before[i].code] : new Array(5).fill(0xff)));
    this.send([3, ...this.time(now.time), ...this.stickers(), now.code, this.battery, ...history.flat(), this.position === SOLVED ? 1 : 0]);
  }
}

/** GoCube, and Rubik's Connected with another name. */
export class FakeGoCube extends FakeCube {
  canReset = true;
  /** Changes what the next answer about the position says. */
  nextState: string | null = null;

  constructor(name = 'GoCube_1A2B', mac = '') {
    super(name, mac, [GOCUBE_SERVICE]);
    const [write] = PARTS[GOCUBE_SERVICE];
    this.on(write, ([command]) => {
      if (command === 50) {
        this.batteryRequests++;
        this.send(5, [this.battery]);
      } else if (command === 51) {
        this.stateRequests++;
        this.tellState(this.nextState ?? this.position);
        this.nextState = null;
      } else if (command === 53 && this.canReset) this.position = SOLVED;
    });
  }

  private send(type: number, content: number[]): void {
    const message = [0x2a, content.length + 4, type, ...content];
    this.notify(PARTS[GOCUBE_SERVICE][1], [...message, message.reduce((a, b) => a + b, 0) & 0xff, 0x0d, 0x0a]);
  }

  tellState(position: string): void {
    // Each side starts with its centre and goes round from one of its corners.
    const content = [...'BFUDRL'].flatMap((face, i) => {
      const nine = position.slice(9 * FACES.indexOf(face as Face)).slice(0, 9);
      const round = [0, 1, 2, 5, 8, 7, 6, 3].map((_, k, order) => nine[order[(k + [0, 0, 6, 2, 0, 0][i]) % 8]]);
      return [nine[4], ...round].map((sticker) => 'BFUDRL'.indexOf(sticker));
    });
    this.send(2, [...content, 0, 0, 0, 0, 0, 0]);
  }

  tellTurn({ face, amount }: Turn): void {
    this.send(1, [2 * 'BFUDRL'.indexOf(face) + (amount === 3 ? 1 : 0), 0]);
  }

  rotate(text: string): void {
    this.send(3, [...text].map((letter) => letter.charCodeAt(0)));
  }
}

const CORNERS = [[26, 15, 29], [20, 8, 9], [18, 38, 6], [24, 27, 44], [51, 35, 17], [45, 11, 2], [47, 0, 36], [53, 42, 33]];
const EDGES = [[25, 28], [23, 12], [19, 7], [21, 41], [32, 16], [5, 10], [3, 37], [30, 43], [52, 34], [48, 14], [46, 1], [50, 39]];

/** Giiker, and the Mi Smart Magic Cube with another name. It only tells its position. */
export class FakeGiiker extends FakeCube {
  canReset = true;
  /** So many milliseconds pass until the cube believes that it is solved. */
  resetTime = 0;

  constructor(name = 'Giiker i3SE', mac = '') {
    super(name, mac, [GIIKER_DATA_SERVICE, GIIKER_CTRL_SERVICE]);
    this.parts.get(uuid16('aadc'))!.onRead = () => {
      this.stateRequests++;
      return Uint8Array.from(this.state());
    };
    this.on(uuid16('aaac'), ([command]) => {
      if (command === 0xb5) {
        this.batteryRequests++;
        this.notify(uuid16('aaab'), [0xb5, this.battery]);
      } else if (command === 0xa1 && this.canReset) setTimeout(() => (this.position = SOLVED), this.resetTime);
    });
  }

  private state(): number[] {
    /** Which piece is there, and how it is turned. */
    const look = (places: number[][], place: number): [piece: number, twist: number] => {
      const size = places[place].length;
      for (let piece = 0; piece < places.length; piece++) {
        for (let twist = 0; twist < size; twist++) {
          if (places[piece].every((sticker, n) => this.position[places[place][(n + twist) % size]] === SOLVED[sticker])) return [piece, twist];
        }
      }
      throw new Error('No such piece');
    };
    const corners = CORNERS.map((_, i) => look(CORNERS, i));
    const edges = EDGES.map((_, i) => look(EDGES, i));
    const twists = corners.map(([, twist], i) => ([1, 3, 4, 6].includes(i) ? twist : (3 - twist) % 3));
    const flips = [0, 4, 8].map((from) => edges.slice(from, from + 4).reduce((sum, [, flip], i) => sum | (flip << (3 - i)), 0));
    const halves = [...corners.map(([piece]) => piece + 1), ...twists, ...edges.map(([piece]) => piece + 1), ...flips, ...new Array(9).fill(0)];
    return Array.from({ length: 20 }, (_, i) => (halves[2 * i] << 4) | halves[2 * i + 1]);
  }

  protected tellTurn(): void {
    this.notify(uuid16('aadc'), this.state());
  }
}
