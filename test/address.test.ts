import { expect, it } from 'vitest';
import type { IncomingMessage } from 'node:http';
import { cubeAddress, CUBE_NAME, findAddress, queryOf } from '../server/cubeAddress';
import { BRANDS } from '../src/bluetooth/brands';
import { addressEnding, addressFromAdvertisement, normalizeAddress } from '../src/bluetooth/address';

it('accepts the usual ways to write an address', () => {
  for (const text of ['0C:3D:5E:BD:A2:6E', '0c-3d-5e-bd-a2-6e', ' 0c3d5ebda26e ']) {
    expect(normalizeAddress(text)).toBe('0C:3D:5E:BD:A2:6E');
  }
  for (const text of ['', '0C:3D:5E:BD:A2', '0G:3D:5E:BD:A2:6E', '0C:3D:5E:BD:A2:6E:11']) {
    expect(normalizeAddress(text)).toBeNull();
  }
});

it('reads the question from any address of a page without failing', () => {
  const ask = (url?: string) => queryOf({ url } as IncomingMessage).get('name');
  expect(ask('/?name=GANi4_A26E')).toBe('GANi4_A26E');
  expect([ask('//'), ask('/'), ask('/%'), ask('?name=%'), ask(undefined)]).toEqual([null, null, null, '%', null]);
});

it('tells the address to nobody but the app itself', async () => {
  const handlers: ((request: unknown, response: unknown) => Promise<void>)[] = [];
  (cubeAddress().configureServer as (server: unknown) => void)({ middlewares: { use: (_: string, handler: never) => handlers.push(handler) } });
  for (const [site, status] of [['cross-site', 403], ['same-site', 403], [undefined, 403], ['same-origin', 200]] as const) {
    const response = { statusCode: 200, setHeader() {}, end() {} };
    await handlers[0]({ url: '/?name=Headphones', headers: { 'sec-fetch-site': site } }, response);
    expect(response.statusCode).toBe(status);
  }
});

it('reads the end of the address from the name', () => {
  expect(addressEnding('GANi4_A26E')).toBe('A2:6E');
  expect(addressEnding('GAN cube')).toBeNull();
});

it('reads the address from advertising data', () => {
  const bytes = Uint8Array.from([1, 2, 3, 0x6e, 0xa2, 0xbd, 0x5e, 0x3d, 0x0c]);
  const data = new Map([[0x0501, new DataView(bytes.buffer)]]) as unknown as BluetoothManufacturerData;
  expect(addressFromAdvertisement(data)).toBe('0C:3D:5E:BD:A2:6E');
});

it('finds a cube in the macOS Bluetooth report', () => {
  const report = {
    SPBluetoothDataType: [
      {
        controller_properties: { controller_state: 'attrib_on' },
        device_connected: [
          { Headphones: { device_address: '00:00:00:00:00:01' } },
          { GANi4_A26E: { device_address: '0C:3D:5E:BD:A2:6E' } },
          { 'QY-QYSC-S-A0E6       ': { device_address: 'CC:A3:00:00:A0:E6' } },
        ],
      },
    ],
  };
  expect(findAddress(report, 'GANi4_A26E')).toBe('0C:3D:5E:BD:A2:6E');
  expect(findAddress(report, 'QY-QYSC-S-A0E6')).toBe('CC:A3:00:00:A0:E6');
  expect(findAddress(report, 'GANi4_FFFF')).toBeNull();
  expect(findAddress(null, 'GANi4_A26E')).toBeNull();
});

it('looks up the address of every cube that needs one, and of nothing else', () => {
  for (const { names, unclearNames = [], needsAddress = false } of BRANDS) {
    for (const name of [...names, ...unclearNames]) expect([name, CUBE_NAME.test(name)]).toEqual([name, needsAddress]);
  }
  expect(['GANi4_A26E', 'MG356', 'AiCube_1'].every((name) => CUBE_NAME.test(name))).toBe(true);
});
