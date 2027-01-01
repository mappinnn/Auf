import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { connectCube } from '../src/bluetooth/connect';
import type { CubeEvent } from '../src/bluetooth/source';
import { applyTurns, formatTurn, SOLVED } from '../src/cube/model';
import { FakeGanDevice, installFakeBluetooth, type Recording } from './fakeBluetooth';

const recording: Recording = JSON.parse(
  readFileSync(new URL('./fixtures/gan-i4-gen4.json', import.meta.url), 'utf8'),
);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const turnsOf = (events: CubeEvent[]) => events.flatMap((e) => (e.type === 'turn' ? [formatTurn(e.turn)] : []));

function setUp(mac: string, name = 'GANi4_A26E') {
  const device = new FakeGanDevice(name, mac);
  installFakeBluetooth(device);
  const events: CubeEvent[] = [];
  const askAddress = vi.fn(async (_name: string, _rejected: string | null): Promise<string | null> => null);
  const connect = () => connectCube({ onEvent: (e) => events.push(e), onProgress: () => {}, askAddress });
  return { device, events, askAddress, connect };
}

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  });
  // The local address lookup finds nothing unless a test says otherwise.
  vi.stubGlobal('fetch', async () => ({ json: async () => ({ address: null }) }));
});

const macKnows = (address: string) => vi.stubGlobal('fetch', async () => ({ json: async () => ({ address }) }));

describe('recording of a real GAN i4', () => {
  it('yields the same turns, positions, gyro and battery data as the reference decoder', async () => {
    macKnows(recording.device.mac);
    const { device, events, connect } = setUp(recording.device.mac);
    const packets = recording.traffic.filter((entry) => entry.op === 'notify').map((entry) => entry.data!);

    device.command.onWrite = undefined; // the recorded packets are the cube's only answers
    const connecting = connect();
    while (device.command.written.length === 0) await tick();
    for (const packet of packets) {
      device.replay(packet);
      await tick();
    }
    const cube = await connecting;
    expect(cube?.facelets).toBe(SOLVED);

    const expected = recording.events.map(({ event }) => event);
    expect(turnsOf(events)).toEqual(expected.filter((e) => e.type === 'MOVE').map((e) => e.move));
    expect(events.flatMap((e) => (e.type === 'turn' ? [e.cubeTime] : []))).toEqual(
      expected.filter((e) => e.type === 'MOVE').map((e) => e.cubeTimestamp),
    );
    expect(events.filter((e) => e.type === 'gyro').length).toBeGreaterThan(50);
    expect(events).toContainEqual({ type: 'battery', level: 37 });

    // Every position the cube reported must match the position we get by following its turns.
    let facelets = SOLVED;
    let compared = 0;
    for (const event of events) {
      if (event.type === 'turn') facelets = applyTurns(facelets, [event.turn]);
      if (event.type === 'state') {
        expect(event.facelets).toBe(facelets);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(5);
  });
});

describe('connecting', () => {
  const mac = 'C0:FF:EE:12:A2:6E';

  it('reads two turns from one packet', async () => {
    macKnows(mac);
    const { device, events, connect } = setUp(mac);
    await connect();
    device.turn("R L'");
    device.turn('U');
    await tick();
    expect(turnsOf(events)).toEqual(['R', "L'", 'U']);
  });

  it('asks again when an address is wrong, then remembers the right one', async () => {
    const { askAddress, connect, device } = setUp(mac);
    askAddress.mockResolvedValueOnce('11:22:33:44:55:66').mockResolvedValueOnce(mac);
    const cube = await connect();
    expect(cube?.facelets).toBe(SOLVED);
    expect(askAddress.mock.calls).toEqual([
      ['GANi4_A26E', null],
      ['GANi4_A26E', '11:22:33:44:55:66'],
    ]);

    device.gatt.disconnect();
    askAddress.mockClear();
    expect((await connect())?.facelets).toBe(SOLVED);
    expect(askAddress).not.toHaveBeenCalled();
  }, 15_000);

  it('gives up quietly when no address is entered', async () => {
    const { connect, device } = setUp(mac);
    expect(await connect()).toBeNull();
    expect(device.gatt.connected).toBe(false);
  });

  it('stays connected when marking the cube as solved restarts its turn counter', async () => {
    macKnows(mac);
    const { device, events, connect } = setUp(mac);
    const cube = await connect();
    device.turn('R');
    for (let i = 0; i < 40; i++) device.turn('U');
    await cube!.markSolved();
    await new Promise((resolve) => setTimeout(resolve, 20));
    events.length = 0;
    for (let i = 0; i < 20; i++) device.turn('F');
    await tick();
    expect(turnsOf(events)).toEqual(Array(20).fill('F'));
    expect(device.gatt.connected).toBe(true);
  });

  it('brings back turns that got lost on the way', async () => {
    macKnows(mac);
    const { device, events, connect } = setUp(mac);
    await connect();
    device.turn('U');
    device.lose("R F'");
    device.turn('D');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(turnsOf(events)).toEqual(['U', 'R', "F'", 'D']);
  });

  it('waits for a lost turn through a slow moment, and gives up if it never comes', async () => {
    macKnows(mac);
    const { device, events, connect } = setUp(mac);
    await connect();
    const later = () => new Promise((resolve) => setTimeout(resolve, 60));
    const many = "R U R' U' ".repeat(16).trim().split(' ');
    device.lose('D');
    for (const turn of many) device.turn(turn);
    await later();
    expect(turnsOf(events)).toEqual(['D', ...many]);
    expect(device.gatt.connected).toBe(true);

    // A cube that never answers would stand still on the screen for good.
    const mute = setUp(mac);
    await mute.connect();
    mute.device.command.onWrite = undefined;
    mute.device.lose('D');
    for (const turn of many) mute.device.turn(turn);
    await later();
    expect(turnsOf(mute.events)).toEqual([]);
    expect(mute.device.gatt.connected).toBe(true);
    mute.device.turn('U');
    await later();
    expect(mute.device.gatt.connected).toBe(false);
    expect(mute.events.map(({ type }) => type)).toContain('disconnect');
  });

  it('never counts a lost turn twice that the cube has already reported with its position', async () => {
    macKnows(mac);
    const { device, events, connect } = setUp(mac);
    await connect();
    // The report arrives between the lost turn and the next one.
    device.lose('R');
    device.sendSolvedState();
    device.turn('U');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(events.map(({ type }) => type).filter((type) => type !== 'battery')).toEqual(['state', 'turn']);
    expect(turnsOf(events)).toEqual(['U']);

    // The report arrives while the lost turn is still being asked for.
    const other = setUp(mac);
    await other.connect();
    other.device.lose('R');
    other.device.turn('U');
    other.device.sendSolvedState();
    other.device.turn('L');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(turnsOf(other.events)).toEqual(['L']);
    other.device.turn('B');
    await tick();
    expect(turnsOf(other.events)).toEqual(['L', 'B']);
  });

  it('keeps the battery level up to date, but only while the cube is turned', async () => {
    macKnows(mac);
    let waited = 0;
    const now = performance.now.bind(performance);
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now() + waited);
    const { device, events, connect } = setUp(mac);
    const levels = () => events.flatMap((e) => (e.type === 'battery' ? [e.level] : []));
    const answer = () => new Promise((resolve) => setTimeout(resolve, 20));
    await connect();
    await answer();
    expect(levels()).toEqual([82]);

    device.battery = 81;
    waited += 4 * 60_000;
    device.turn('R');
    await answer();
    expect(device.batteryRequests).toBe(1);
    waited += 2 * 60_000;
    await answer();
    expect(device.batteryRequests).toBe(1);
    device.turn('R');
    device.turn('U');
    await answer();
    expect(device.batteryRequests).toBe(2);
    expect(levels()).toEqual([82, 81]);

    // Without an answer, it asks again a little later, but not with every turn.
    device.battery = null;
    waited += 6 * 60_000;
    for (let i = 0; i < 5; i++) device.turn('F');
    await answer();
    expect(device.batteryRequests).toBe(3);
    waited += 31_000;
    device.battery = 80;
    device.turn('F');
    await answer();
    expect(levels()).toEqual([82, 81, 80]);
    clock.mockRestore();
  });

  it('tells a closed picker from missing Bluetooth access', async () => {
    const { connect } = setUp(mac);
    const failWith = (message: string) =>
      vi.spyOn(navigator.bluetooth, 'requestDevice').mockRejectedValue(new DOMException(message, 'NotFoundError'));
    failWith('User cancelled the requestDevice() chooser.');
    expect(await connect()).toBeNull();
    failWith('Bluetooth adapter not available.');
    await expect(connect()).rejects.toThrow(/allow it for Chrome/);
  });

  it('reports a lost connection', async () => {
    macKnows(mac);
    const { device, events, connect } = setUp(mac);
    await connect();
    device.gatt.disconnect();
    await tick();
    expect(events.at(-1)).toEqual({ type: 'disconnect' });
  });
});
