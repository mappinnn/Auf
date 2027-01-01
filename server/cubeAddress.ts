import { execFile } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

/** The cubes whose messages can only be read with their address. */
export const CUBE_NAME = /^(GAN|MG|AiCube|WCU_|\^S|QY-QYSC|XMD-)/i;

/** Finds the Bluetooth address of a device in the output of `system_profiler SPBluetoothDataType -json`. */
export function findAddress(profile: unknown, name: string): string | null {
  const sections = (profile as { SPBluetoothDataType?: Record<string, unknown>[] })?.SPBluetoothDataType ?? [];
  for (const section of sections) {
    for (const devices of Object.values(section)) {
      if (!Array.isArray(devices)) continue;
      for (const device of devices) {
        // Some brands fill their names up with spaces.
        const found = Object.keys(device ?? {}).find((key) => key.trim() === name);
        const address = found && device[found]?.device_address;
        if (typeof address === 'string') return address.toUpperCase();
      }
    }
  }
  return null;
}

function readBluetoothProfile(): Promise<unknown> {
  return new Promise((resolve) => {
    execFile(
      '/usr/sbin/system_profiler',
      ['SPBluetoothDataType', '-json'],
      { timeout: 8000, maxBuffer: 4_000_000 },
      (error, output) => {
        try {
          resolve(error ? null : JSON.parse(output));
        } catch {
          resolve(null);
        }
      },
    );
  });
}

/** Parts of an address after the question mark. Unlike `new URL`, this never throws. */
export const queryOf = ({ url = '' }: IncomingMessage) => new URLSearchParams(url.split('?')[1] ?? '');

/** Whether a request comes from the app itself, and not from some other page that is open in the browser. */
export const isFromApp = ({ headers }: IncomingMessage): boolean => headers['sec-fetch-site'] === 'same-origin';

async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (!isFromApp(request)) {
    response.statusCode = 403;
    return void response.end();
  }
  const name = queryOf(request).get('name') ?? '';
  // Answers for smart cubes only, so the page can't be used to look up other devices.
  const address =
    process.platform === 'darwin' && CUBE_NAME.test(name) ? findAddress(await readBluetoothProfile(), name) : null;
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify({ address }));
}

/**
 * Lets the page ask for a connected cube's Bluetooth address. The cube's data is encrypted with it,
 * Chrome hides it from web pages, but macOS knows it.
 */
export function cubeAddress(): Plugin {
  return {
    name: 'cube-address',
    configureServer: (server) => void server.middlewares.use('/api/cube-address', handle),
    configurePreviewServer: (server) => void server.middlewares.use('/api/cube-address', handle),
  };
}
