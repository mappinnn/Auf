import { GAN_CIC_LIST } from '../vendor/gan/gan-cube-definitions';
import { QIYI_CIC } from '../vendor/smartcube/qiyi';

const STORAGE_KEY = 'cube-timer.addresses';

/** Accepts `AB:12:...`, `ab-12-...` or 12 plain hex digits. */
export function normalizeAddress(text: string): string | null {
  const digits = text.replace(/[\s:-]/g, '').toUpperCase();
  return /^[0-9A-F]{12}$/.test(digits) ? digits.match(/../g)!.join(':') : null;
}

/** Most cubes carry the end of their address in their name: GANi4_A26E ends in A2:6E. */
export function addressEnding(name: string): string | null {
  const match = /[_-]([0-9A-F]{2})([0-9A-F]{2})$/i.exec(name);
  return match ? `${match[1]}:${match[2]}`.toUpperCase() : null;
}

function readSaved(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export const savedAddress = (name: string): string | null => readSaved()[name] ?? null;

export function saveAddress(name: string, address: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readSaved(), [name]: address }));
  } catch {
    // Storage is blocked: the address has to be found again next time.
  }
}

/** Reads the address from the cube's advertising data: its last six bytes, in reverse. For QiYi, it is the first six. */
export function addressFromAdvertisement(data: BluetoothManufacturerData): string | null {
  const company = [...GAN_CIC_LIST, QIYI_CIC].find((id) => data.has(id));
  if (company === undefined) return null;
  const view = data.get(company)!;
  const bytes = new Uint8Array(view.buffer, view.byteOffset, Math.min(view.byteLength, company === QIYI_CIC ? 6 : 9));
  if (bytes.length < 6) return null;
  return [...bytes.slice(-6)]
    .reverse()
    .map((byte) => byte.toString(16).toUpperCase().padStart(2, '0'))
    .join(':');
}

/** Works only with Chrome's experimental web platform features on, and only before connecting. */
export function advertisedAddress(device: BluetoothDevice, timeout = 4000): Promise<string | null> {
  if (typeof device.watchAdvertisements !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    const abort = new AbortController();
    const finish = (address: string | null) => {
      clearTimeout(timer);
      device.removeEventListener('advertisementreceived', onAdvertisement);
      abort.abort();
      resolve(address);
    };
    const onAdvertisement = (event: Event) =>
      finish(addressFromAdvertisement((event as BluetoothAdvertisingEvent).manufacturerData));
    const timer = setTimeout(() => finish(null), timeout);
    device.addEventListener('advertisementreceived', onAdvertisement);
    device.watchAdvertisements({ signal: abort.signal }).catch(() => finish(null));
  });
}

/** Asks macOS through the local server. Needs an open connection, which takes a moment to show up. */
export async function systemAddress(name: string, attempts = 3): Promise<string | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 800));
    try {
      const response = await fetch(`/api/cube-address?name=${encodeURIComponent(name)}`);
      const { address } = await response.json();
      if (address) return normalizeAddress(address);
    } catch {
      return null;
    }
  }
  return null;
}
