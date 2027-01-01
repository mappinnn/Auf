import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addressFromAdvertisement } from '../src/bluetooth/address';
import { BRANDS, NAMES, brandOf, is2x2, isClearName } from '../src/bluetooth/brands';
import { connectCube } from '../src/bluetooth/connect';
import { between } from '../src/bluetooth/correction';
import { turnsBetween } from '../src/bluetooth/others';
import type { CubeEvent } from '../src/bluetooth/source';
import { applyTurns, formatTurn, formatTurns, invert, parseTurns, SOLVED } from '../src/cube/model';
import { solveDuration, turnTimes } from '../src/timer/duration';
import { MOYU32_SERVICE } from '../src/vendor/smartcube/moyu32';
import { FakeGanDevice, installFakeBluetooth, type FakeDevice } from './fakeBluetooth';
import { FakeCube, FakeGiiker, FakeGoCube, FakeMhc, FakeMoyu, FakeQiyi, SilentCube } from './fakeCubes';

interface OtherRecording {
  device: { name: string; mac: string };
  turns: string;
  battery: number | null;
  traffic: [t: number, op: 'notify' | 'read', characteristic: string, data: string][];
}
const recordings: OtherRecording[] = JSON.parse(readFileSync(new URL('./fixtures/other-cubes.json', import.meta.url), 'utf8'));

const SCRAMBLED = applyTurns(SOLVED, parseTurns("R U' F D L' B U R' F D'"));
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g)!, (byte) => parseInt(byte, 16));
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** @param isKnown whether the app has its address from the last time */
function setUp(device: FakeDevice, isKnown = true) {
  installFakeBluetooth(device);
  if (isKnown && device.mac) stored.set('cube-timer.addresses', JSON.stringify({ [device.name.trim()]: device.mac }));
  const events: CubeEvent[] = [];
  const askAddress = vi.fn(async (_name: string, _rejected: string | null): Promise<string | null> => null);
  let shown = SOLVED;
  const connect = async (wait = 200) => {
    const connecting = connectCube({ onEvent: (event) => events.push(event), onProgress: () => {}, askAddress });
    const failure = connecting.then(
      () => null,
      (error: Error) => error,
    );
    await pass(wait);
    const error = await failure;
    if (error) throw error;
    const cube = await connecting;
    if (cube) shown = cube.facelets;
    events.length = 0;
    return cube;
  };
  return {
    events,
    askAddress,
    connect,
    turns: () => events.flatMap((event) => (event.type === 'turn' ? [formatTurn(event.turn)] : [])).join(' '),
    /** What the app shows by now. */
    shown: () => events.reduce((now, event) => (event.type === 'state' ? event.facelets : event.type === 'turn' ? applyTurns(now, [event.turn]) : now), shown),
    of: <T extends CubeEvent['type']>(type: T) => events.filter((event): event is Extract<CubeEvent, { type: T }> => event.type === type),
  };
}

const stored = new Map<string, string>();
beforeEach(() => {
  vi.useFakeTimers();
  stored.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
  vi.stubGlobal('fetch', async () => ({ json: async () => ({ address: null }) }));
});
afterEach(() => void vi.useRealTimers());

describe('recordings of real cubes', () => {
  it.each(recordings.map((recording) => [recording.device.name.trim(), recording] as const))('reads a %s', async (_, { device, turns, battery, traffic }) => {
    const cube = new SilentCube(device.name, device.mac, brandOf(device.name)!.services);
    const app = setUp(cube);
    const asked = traffic.find(([, op]) => op === 'read');
    if (asked) cube.parts.get(asked[2])!.onRead = () => fromHex(asked[3]);

    const events: CubeEvent[] = [];
    const connecting = connectCube({ onEvent: (event) => events.push(event), onProgress: () => {}, askAddress: app.askAddress });
    await pass(50);
    let source = asked ? await connecting : null;
    let t = 0;
    for (const [at, op, part, data] of traffic) {
      await pass(at - t);
      t = at;
      if (op === 'notify') cube.parts.get(part)!.notify(fromHex(data));
      await pass(0);
    }
    source ??= await connecting;
    expect(source!.name).toBe(device.name.trim());
    expect(app.askAddress).not.toHaveBeenCalled();

    // Every turn comes once, and the cube agrees with all of them.
    const made = events.filter((event) => event.type === 'turn');
    expect(formatTurns(made.map(({ turn }) => turn))).toBe(turns);
    expect(events.filter((event) => event.type === 'state')).toEqual([]);
    expect(applyTurns(source!.facelets, parseTurns(turns))).toBe(SOLVED);
    expect(events.filter((event) => event.type === 'battery').map(({ level }) => level)).toContain(battery);

    // The clock of the cube and the arrival of its messages tell nearly the same.
    const hasClock = /^(WCU|QY|XMD)/.test(device.name);
    expect(made.every(({ cubeTime }) => (cubeTime !== null) === hasClock)).toBe(true);
    const byCube = turnTimes(made);
    const byHost = turnTimes(made.map(({ hostTime }) => ({ cubeTime: null, hostTime })));
    byCube.forEach((time, i) => expect(Math.abs(time - byHost[i])).toBeLessThan(200));

    // Only MoYu's sensor knows what is up.
    const rotations = events.filter((event) => event.type === 'gyro');
    expect(rotations.length > 0).toBe(/^(WCU_MY32|XMD|GoCube)/.test(device.name));
    for (const { quaternion, isRelative = false } of rotations) {
      expect(Math.hypot(...Object.values(quaternion))).toBeCloseTo(1);
      expect(isRelative).toBe(!device.name.startsWith('WCU'));
    }
  });
});

const KINDS: [name: string, create: () => FakeCube & { canReset?: boolean }][] = [
  ['MoYu', () => new FakeMoyu()],
  ['MoYu MHC', () => new FakeMhc()],
  ['QiYi', () => new FakeQiyi()],
  ['GoCube', () => new FakeGoCube()],
  ['Giiker', () => new FakeGiiker()],
];

describe.each(KINDS)('a simulated %s', (kind, create) => {
  const ownsAddress = ['MoYu', 'QiYi'].includes(kind);

  it('tells its position, its battery level and every turn', async () => {
    const cube = create();
    cube.position = SCRAMBLED;
    const app = setUp(cube);
    const source = (await app.connect())!;
    expect(source).toMatchObject({ name: cube.name.trim(), isDemo: false, facelets: SCRAMBLED });
    expect(app.askAddress).not.toHaveBeenCalled();
    for (const turn of "R U U F' D L' B B B' U' D".split(' ')) {
      cube.turn(turn);
      await pass(120);
    }
    expect(app.turns()).toBe("R U U F' D L' B B B' U' D");
    expect(app.of('turn').every(({ hostTime }) => hostTime !== null)).toBe(true);
    await pass(3000);
    expect(app.shown()).toBe(cube.position);
    expect(app.of('state')).toEqual([]);
  });

  it('tells the battery level, but is only asked for it while somebody turns it', async () => {
    const cube = create();
    const levels: number[] = [];
    setUp(cube);
    const connecting = connectCube({ onEvent: (event) => event.type === 'battery' && levels.push(event.level), onProgress: () => {}, askAddress: async () => null });
    await pass(200);
    await connecting;
    expect(levels).toEqual([82]);
    const { batteryRequests, stateRequests } = cube;
    await pass(20 * 60_000);
    expect([cube.batteryRequests, cube.stateRequests]).toEqual([batteryRequests, stateRequests]);
    cube.battery = 40;
    cube.turn('R');
    await pass(200);
    cube.turn('U');
    await pass(200);
    expect(levels).toEqual([82, 40]);
  });

  it('never has more than 100% battery', async () => {
    const cube = create();
    cube.battery = 104;
    const levels: number[] = [];
    setUp(cube);
    const connecting = connectCube({ onEvent: (event) => event.type === 'battery' && levels.push(event.level), onProgress: () => {}, askAddress: async () => null });
    await pass(200);
    await connecting;
    expect(levels).toEqual([100]);
  });

  it('gets a lost turn back', async () => {
    const cube = create();
    const app = setUp(cube);
    await app.connect();
    cube.turn('R');
    await pass(120);
    cube.lose('U');
    await pass(120);
    cube.turn('F');
    await pass(2000);
    expect(app.shown()).toBe(cube.position);
    // Only a GoCube and an MHC can't tell when it was.
    if (!['GoCube', 'MoYu MHC'].includes(kind)) expect(app.turns()).toBe('R U F');
  });

  it('gets the last turn back if nothing comes after it', async () => {
    const cube = create();
    const app = setUp(cube);
    await app.connect();
    cube.turn('R');
    await pass(120);
    cube.lose('U');
    await pass(2000);
    expect(app.turns()).toBe('R U');
    expect(app.of('turn')[1]).toMatchObject({ cubeTime: null, hostTime: null });
    // The next message tells it once more.
    cube.turn('F');
    await pass(2000);
    expect(app.turns()).toBe('R U F');
  });

  it('shows the right position after many lost turns', async () => {
    const cube = create();
    const app = setUp(cube);
    await app.connect();
    cube.lose("R U F D L B R U F D L B R U F");
    await pass(120);
    cube.turn('D');
    await pass(2000);
    expect(app.shown()).toBe(cube.position);
    cube.turn('R');
    await pass(2000);
    expect(app.shown()).toBe(cube.position);
  });

  it('can be marked as solved', async () => {
    const cube = create();
    cube.position = SCRAMBLED;
    const app = setUp(cube);
    const source = (await app.connect())!;
    const marking = source.markSolved();
    await pass(5000);
    await marking;
    expect(app.shown()).toBe(SOLVED);
    // Auf has no command for that for MoYu and QiYi.
    expect(cube.position).toBe(ownsAddress ? SCRAMBLED : SOLVED);
    cube.turn('R U');
    await pass(2000);
    cube.lose('F D L B R');
    cube.turn('U');
    await pass(2000);
    expect(app.shown()).toBe(applyTurns(SOLVED, parseTurns('R U F D L B R U')));

    // It still counts after a break.
    await source.disconnect();
    expect(app.of('disconnect')).toHaveLength(1);
    const again = (await setUp(cube).connect())!;
    expect(again.facelets).toBe(applyTurns(SOLVED, parseTurns('R U F D L B R U')));
  });

  it('counts as solved even if it ignores that', async () => {
    const cube = create();
    cube.canReset = false;
    cube.position = SCRAMBLED;
    const app = setUp(cube);
    const source = (await app.connect())!;
    const marking = source.markSolved();
    await pass(10_000);
    await marking;
    expect(app.shown()).toBe(SOLVED);
    cube.turn("R U'");
    await pass(2000);
    expect(app.shown()).toBe(applyTurns(SOLVED, parseTurns("R U'")));
    await source.disconnect();
    expect((await setUp(cube).connect())!.facelets).toBe(applyTurns(SOLVED, parseTurns("R U'")));

    // Its own app has put it right since then.
    cube.gatt.disconnect();
    cube.position = SOLVED;
    expect((await setUp(cube).connect())!.facelets).toBe(SOLVED);
    expect(stored.get('cube-timer.solved-as')).toBe('{}');
  });

  it('says once that the connection is gone, and nothing after that', async () => {
    const cube = create();
    const app = setUp(cube);
    const source = (await app.connect())!;
    cube.turn('R');
    cube.gatt.disconnect();
    cube.turn('U');
    await pass(3000);
    await source.disconnect();
    expect(app.of('disconnect')).toHaveLength(1);
    expect(app.turns()).toBe('R');
    expect(app.events.at(-1)).toEqual({ type: 'disconnect' });
    const marking = expect(source.markSolved()).rejects.toThrow();
    await pass(5000);
    await marking;
  });

  it('ignores damaged messages', async () => {
    const cube = create();
    const app = setUp(cube);
    await app.connect();
    for (const part of cube.parts.values()) {
      for (const length of [0, 1, 3, 7, 16, 19, 20, 48, 96]) part.notify(Uint8Array.from({ length }, (_, i) => (i * 37 + length) & 0xff));
    }
    await pass(3000);
    expect(app.events).toEqual([]);
    cube.turn('R');
    await pass(2000);
    expect(app.shown()).toBe(cube.position);
  });
});

describe('the address', () => {
  it('is guessed from the name, and kept', async () => {
    for (const cube of [new FakeMoyu('WCU_MY33_AF9E', 'CF:30:16:02:AF:9E'), new FakeMoyu('WCU_MY32_A388', 'CF:30:16:02:A3:88'), new FakeQiyi('QY-QYSC-S-A0E6  ', 'CC:A3:00:01:A0:E6'), new FakeQiyi('XMD-TornadoV4-i-034C ', 'CC:A6:00:00:03:4C')]) {
      const app = setUp(cube, false);
      expect((await app.connect(8000))!.name).toBe(cube.name.trim());
      expect(app.askAddress).not.toHaveBeenCalled();
      expect(JSON.parse(stored.get('cube-timer.addresses')!)[cube.name.trim()]).toBe(cube.mac);
      cube.gatt.disconnect();
      const again = setUp(cube, false);
      expect(await again.connect()).not.toBeNull();
    }
  });

  it('comes from macOS first', async () => {
    const cube = new FakeQiyi('QY-QYSC-S-A0E6       ', 'CC:A3:12:34:A0:E6');
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (asked.push(url), { json: async () => ({ address: cube.mac }) }));
    expect(await setUp(cube, false).connect(2000)).not.toBeNull();
    expect(asked).toEqual(['/api/cube-address?name=QY-QYSC-S-A0E6']);
  });

  it('is asked for if no guess works, and a guess is not shown as a mistake', async () => {
    const cube = new FakeMoyu('WCU_MY32_A388', 'AA:BB:CC:DD:A3:88');
    const app = setUp(cube, false);
    app.askAddress.mockResolvedValueOnce('AA:BB:CC:00:A3:88').mockResolvedValueOnce(cube.mac);
    expect(await app.connect(30_000)).not.toBeNull();
    expect(app.askAddress.mock.calls).toEqual([
      ['WCU_MY32_A388', null],
      ['WCU_MY32_A388', 'AA:BB:CC:00:A3:88'],
    ]);
  });

  it('is part of what a QiYi sends out', () => {
    const data = new Map([[0x0504, new DataView(fromHex('e6a00000a3cc0102').buffer)]]) as unknown as BluetoothManufacturerData;
    expect(addressFromAdvertisement(data)).toBe('CC:A3:00:00:A0:E6');
  });

  it('is never asked for if the brand does without', async () => {
    const cube = new SilentCube('GoCube_1A2B', '', brandOf('GoCube')!.services);
    const app = setUp(cube, false);
    await expect(app.connect(10_000)).rejects.toThrow(/^GoCube_1A2B didn't answer\./);
    expect(app.askAddress).not.toHaveBeenCalled();
    expect(cube.gatt.connected).toBe(false);
  });
});

describe('what only some brands do', () => {
  it('takes the rotation of a MoYu as it is, and of a GoCube only as a movement', async () => {
    const moyu = new FakeMoyu();
    const app = setUp(moyu);
    await app.connect();
    moyu.rotate({ x: 0.6, y: 0, z: 0, w: 0.8 });
    const [{ quaternion, ...rest }] = app.of('gyro');
    expect(rest).toEqual({ type: 'gyro' });
    expect(quaternion.x).toBeCloseTo(0.6);
    expect(quaternion.w).toBeCloseTo(0.8);

    const goCube = new FakeGoCube();
    const other = setUp(goCube);
    await other.connect();
    goCube.rotate('0#0#10#0');
    goCube.rotate('0#nonsense');
    expect(other.of('gyro')).toEqual([{ type: 'gyro', quaternion: { x: 0, y: -1, z: -0, w: 0 }, isRelative: true }]);
  });

  it('does not trust a position that a turn has overtaken', async () => {
    const cube = new FakeGoCube();
    const app = setUp(cube);
    await app.connect();
    cube.turn('R');
    await pass(1002);
    // The question is on its way. Then the turn comes first, and after it a position from before it.
    cube.nextState = cube.position;
    cube.turn('U');
    await pass(500);
    expect(app.turns()).toBe('R U');
    // Now the position comes first, with a turn that the cube tells right after it.
    await pass(504);
    cube.lose('F');
    await pass(3);
    await pass(50);
    cube.tellTurn({ face: 'F', amount: 1 });
    await pass(3000);
    expect(app.turns()).toBe('R U F');
    expect(app.shown()).toBe(cube.position);
  });

  it.each<[string, (cube: FakeMoyu) => Promise<void>]>([
    [
      'a position overtakes a turn',
      async (cube) => {
        await pass(1000);
        cube.lose('F', 1000);
        cube.tellState();
        cube.tellTurn();
      },
    ],
    [
      'a pause is longer than it can tell',
      async (cube) => {
        await pass(70_000);
        cube.turn('F', 70_000);
      },
    ],
    [
      'many messages get lost',
      async (cube) => {
        for (const turn of 'R U F D L B R U F D L B R U F'.split(' ')) {
          await pass(150);
          cube.lose(turn, 150);
        }
      },
    ],
    [
      'the messages are late',
      async (cube) => {
        const part = cube.parts.get(MOYU32_SERVICE.replace(/b0$/, 'b1'))!;
        const late: Uint8Array[] = [];
        const notify = vi.spyOn(part, 'notify').mockImplementation((data) => void late.push(data));
        for (let i = 0; i < 10; i++) {
          await pass(250);
          cube.turn('U', 250);
        }
        notify.mockRestore();
        late.forEach((data) => part.notify(data));
      },
    ],
  ])('keeps the time of a MoYu if %s', async (_, happens) => {
    const cube = new FakeMoyu();
    const app = setUp(cube);
    await app.connect();
    const turnTenTimes = async () => {
      for (let i = 0; i < 10; i++) {
        await pass(150);
        cube.turn('R', 150);
      }
    };
    const start = performance.now() + 150;
    await turnTenTimes();
    await happens(cube);
    await turnTenTimes();
    expect(Math.abs(solveDuration(app.of('turn')) - (performance.now() - start))).toBeLessThan(20);
  });

  it('counts both layers of a slice, even if a QiYi tells the same time for them', async () => {
    const cube = new FakeQiyi();
    const app = setUp(cube);
    await app.connect();
    cube.turn('U');
    cube.turn("R L'", 0);
    expect(app.turns()).toBe("U R L'");
    cube.turn('F');
    await pass(3000);
    expect(app.turns()).toBe("U R L' F");
    expect(app.of('state')).toEqual([]);
  });

  it('believes a QiYi that says it is solved, whatever its stickers say', async () => {
    const cube = new FakeQiyi();
    cube.position = applyTurns(SOLVED, parseTurns("R' L"));
    const app = setUp(cube);
    await app.connect();
    cube.turn('R');
    cube.mistaken = cube.position;
    cube.turn("L'");
    expect(app.shown()).toBe(SOLVED);
    await pass(3000);
    expect(app.shown()).toBe(SOLVED);
  });

  it('connects an MHC while somebody moves it a little', async () => {
    const cube = new FakeMhc();
    cube.position = SCRAMBLED;
    cube.delay = 40;
    const app = setUp(cube);
    const moving = setInterval(() => cube.wiggle(), 20);
    setTimeout(() => clearInterval(moving), 1000);
    expect((await app.connect(4000))!.facelets).toBe(SCRAMBLED);
    cube.turn('R');
    expect(app.turns()).toBe('R');
  });

  it.each([
    [20, true],
    [300, true],
    [20, false],
  ])('believes a Giiker that it is solved, even if somebody turns it %i ms after that (answers: %s)', async (wait, answers) => {
    const cube = new FakeGiiker();
    cube.position = SCRAMBLED;
    const app = setUp(cube);
    const source = (await app.connect())!;
    if (!answers) cube.parts.get('0000aadc-0000-1000-8000-00805f9b34fb')!.readValue = () => Promise.reject(new Error('Busy'));
    const marking = source.markSolved();
    await pass(wait);
    cube.turn('R');
    cube.turn('U');
    await pass(5000);
    await marking;
    expect(app.shown()).toBe(applyTurns(SOLVED, parseTurns('R U')));
    expect(stored.get('cube-timer.solved-as')).toBe('{}');
  });

  it('waits for a Giiker that needs a moment to believe that it is solved', async () => {
    const cube = new FakeGiiker();
    cube.position = SCRAMBLED;
    cube.resetTime = 400;
    const app = setUp(cube);
    const marking = (await app.connect())!.markSolved();
    await pass(5000);
    await marking;
    cube.turn('R');
    expect(app.shown()).toBe(applyTurns(SOLVED, parseTurns('R')));
    expect(stored.get('cube-timer.solved-as')).toBe('{}');
  });

  it('notices if that takes much longer', async () => {
    const cube = new FakeGiiker();
    cube.position = SCRAMBLED;
    cube.resetTime = 6000;
    const app = setUp(cube);
    const marking = (await app.connect())!.markSolved();
    await pass(8000);
    await marking;
    expect(app.shown()).toBe(SOLVED);
    cube.turn('R');
    cube.turn('U');
    expect(app.shown()).toBe(applyTurns(SOLVED, parseTurns('R U')));
  });

  it('counts the turns of an MHC that does not tell its position', async () => {
    const cube = new FakeMhc();
    cube.answers = false;
    const app = setUp(cube);
    expect((await app.connect(4000))!.facelets).toBe(SOLVED);
    cube.turn("R U'");
    await pass(8000);
    expect(app.turns()).toBe("R U'");
    expect(app.of('state')).toEqual([]);
  });

  it.each([
    ['MoYu', () => new FakeMoyu(), MOYU32_SERVICE.replace(/b0$/, 'b1')],
    ['QiYi', () => new FakeQiyi(), '0000fff6-0000-1000-8000-00805f9b34fb'],
  ])('ignores a message of a %s that comes once more, or too late', async (_, create, part) => {
    const cube = create();
    const app = setUp(cube);
    await app.connect();
    const messages = parseTurns("R U F' L").map((turn) => {
      cube.turn(formatTurn(turn));
      return new Uint8Array(cube.parts.get(part)!.value!.buffer);
    });
    for (const message of messages) cube.parts.get(part)!.notify(message);
    await pass(3000);
    expect(app.turns()).toBe("R U F' L");
    expect(app.of('state')).toEqual([]);
  });

  it('answers a QiYi that wants to know whether its message has arrived', async () => {
    const cube = new FakeQiyi();
    const app = setUp(cube);
    await app.connect();
    expect(cube.acknowledged).toBe(1);
    cube.turn('R');
    await pass(50);
    expect(cube.acknowledged).toBe(1);
    // It only does when it is solved.
    cube.turn("R'");
    await pass(50);
    expect(cube.acknowledged).toBe(2);
  });

  it('answers it only once, even if the first address was wrong', async () => {
    const cube = new FakeQiyi('QY-QYSC-S-A0E6', 'CC:A3:00:01:A0:E6');
    cube.position = applyTurns(SOLVED, parseTurns("R'"));
    const app = setUp(cube, false);
    await app.connect(8000);
    const { acknowledged } = cube;
    cube.turn('R');
    await pass(50);
    expect(cube.acknowledged - acknowledged).toBe(1);
    expect(app.turns()).toBe('R');
  });
});

describe('the names', () => {
  it('tell the brand, and GAN stays GAN', () => {
    for (const name of ['GANi4_A26E', 'gan', 'MG356', 'AiCube_1', 'GANic251_1234', 'Something']) expect(brandOf(name)).toBeNull();
    for (const { device } of recordings) expect(brandOf(device.name)).not.toBeNull();
    expect(BRANDS.indexOf(brandOf('GoCube_1')!)).toBe(3);
    expect(BRANDS.indexOf(brandOf('Giiker i3SE')!)).toBe(4);
  });

  it('are clear or not', () => {
    for (const name of ['GANi4_A26E', 'WCU_MY32_A388', 'QY-QYSC-S-A0E6', 'GoCube', 'Rubiks_1', 'Mi Smart Magic Cube']) expect(isClearName(name)).toBe(true);
    for (const name of ['MHC-V43D', 'Gigaset', 'Hi-Fi', 'Giiker i3SE', '^S1']) expect(isClearName(name)).toBe(false);
  });

  it('keep a 2x2 out', async () => {
    expect(['GANic251_1234', 'WCU_MY22_1037'].every(is2x2)).toBe(true);
    expect(recordings.some(({ device }) => is2x2(device.name))).toBe(false);
    await expect(setUp(new FakeMoyu('WCU_MY22_1037', 'CF:30:16:01:10:37')).connect()).rejects.toThrow('is a 2x2 cube');
  });

  it('are not enough to be a cube', async () => {
    const speaker = new SilentCube('MHC-V43D', '', ['0000180a-0000-1000-8000-00805f9b34fb']);
    await expect(setUp(speaker).connect()).rejects.toThrow("MHC-V43D uses a protocol this app doesn't know.");
    expect(speaker.gatt.connected).toBe(false);
  });

  it('are all offered in the list of the browser, with what the app needs to read', async () => {
    const requestDevice = vi.fn(async (_options: any) => new FakeGanDevice('GANi4_A26E', '0C:3D:5E:BD:A2:6E'));
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice } });
    stored.set('cube-timer.addresses', '{"GANi4_A26E":"0C:3D:5E:BD:A2:6E"}');
    const connecting = connectCube({ onEvent: () => {}, onProgress: () => {}, askAddress: async () => null });
    await pass(200);
    expect(await connecting).not.toBeNull();
    const [options] = requestDevice.mock.calls[0];
    expect(options.filters.map(({ namePrefix }: { namePrefix: string }) => namePrefix)).toEqual(NAMES);
    for (const { services } of BRANDS) expect(options.optionalServices).toEqual(expect.arrayContaining(services));
    expect(options.optionalManufacturerData).toContain(0x0504);
  });
});

describe('positions', () => {
  it('tell the one or two turns between them', () => {
    for (const alg of ['R', "U'", 'R R', "F B'", "D' L"]) expect(applyTurns(SCRAMBLED, turnsBetween(SCRAMBLED, applyTurns(SCRAMBLED, parseTurns(alg)))!)).toBe(applyTurns(SCRAMBLED, parseTurns(alg)));
    expect(turnsBetween(SCRAMBLED, applyTurns(SCRAMBLED, parseTurns('R U F')))).toBeNull();
  });

  it('tell what has happened since another one', () => {
    const turns = parseTurns("R U2 F' L D B2 U'");
    expect(between(SCRAMBLED, applyTurns(SCRAMBLED, turns))).toBe(applyTurns(SOLVED, turns));
    expect(between(SCRAMBLED, SCRAMBLED)).toBe(SOLVED);
    expect(between(applyTurns(SOLVED, turns), SOLVED)).toBe(applyTurns(SOLVED, invert(turns)));
  });
});
