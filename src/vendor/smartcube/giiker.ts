import { now } from '../gan/utils';
import type { SmartCubeCommand, SmartCubeDriver, SmartCubeLink } from './types';

const UUID_SUFFIX = '-0000-1000-8000-00805f9b34fb';
export const GIIKER_DATA_SERVICE = '0000aadb' + UUID_SUFFIX;
const CHRCT_UUID_DATA = '0000aadc' + UUID_SUFFIX;
export const GIIKER_CTRL_SERVICE = '0000aaaa' + UUID_SUFFIX;
const CHRCT_UUID_READ = '0000aaab' + UUID_SUFFIX;
const CHRCT_UUID_WRITE = '0000aaac' + UUID_SUFFIX;

const WRITE_BATTERY = 0xb5;
const WRITE_RESET = 0xa1;

const GIIKER_CFACELET = [
    [26, 15, 29], [20, 8, 9], [18, 38, 6], [24, 27, 44],
    [51, 35, 17], [45, 11, 2], [47, 0, 36], [53, 42, 33]
];

const GIIKER_EFACELET = [
    [25, 28], [23, 12], [19, 7], [21, 41],
    [32, 16], [5, 10], [3, 37], [30, 43],
    [52, 34], [48, 14], [46, 1], [50, 39]
];

const DECRYPT_KEY = [176, 81, 104, 224, 86, 137, 237, 119, 38, 26, 193, 161, 210, 126, 150, 81, 93, 13, 236, 249, 89, 235, 88, 24, 113, 81, 214, 131, 130, 199, 2, 169, 39, 165, 171, 41];
const CO_MASK = [-1, 1, -1, 1, 1, -1, 1, -1];

function giikerHexPayload(value: DataView): number[] {
    const raw = Array.from({ length: 20 }, (_, i) => value.getUint8(i));
    if (raw[18] === 0xa7) {
        const k1 = (raw[19] >> 4) & 0xf;
        const k2 = raw[19] & 0xf;
        for (let i = 0; i < 18; i++) {
            raw[i] = (raw[i] + DECRYPT_KEY[i + k1] + DECRYPT_KEY[i + k2]) & 0xff;
        }
    }
    return raw.flatMap((byte) => [byte >> 4, byte & 0xf]);
}

/** Null if the message is damaged. */
function parseState(value: DataView): string | null {
    if (value.byteLength < 20) return null;
    const valhex = giikerHexPayload(value);
    const eo: number[] = [];
    for (let i = 0; i < 3; i++) {
        for (let mask = 8; mask !== 0; mask >>= 1) {
            eo.push(valhex[i + 28] & mask ? 1 : 0);
        }
    }

    const facelets = Array.from({ length: 54 }, (_, i) => 'URFDLB'.charAt(Math.floor(i / 9)));
    const solved = facelets.slice();
    for (let c = 0; c < 8; c++) {
        const piece = GIIKER_CFACELET[valhex[c] - 1];
        if (!piece) return null;
        const ori = (3 + valhex[c + 8] * CO_MASK[c]) % 3;
        for (let n = 0; n < 3; n++) {
            facelets[GIIKER_CFACELET[c][(n + ori) % 3]] = solved[piece[n]];
        }
    }
    for (let e = 0; e < 12; e++) {
        const piece = GIIKER_EFACELET[valhex[e + 16] - 1];
        if (!piece) return null;
        for (let n = 0; n < 2; n++) {
            facelets[GIIKER_EFACELET[e][(n + eo[e]) % 2]] = solved[piece[n]];
        }
    }
    return facelets.join('');
}

/** Giiker and Mi Smart Magic Cube. Every message is the whole position, and what was turned follows from that. */
export class GiikerDriver implements SmartCubeDriver {
    constructor(private readonly link: SmartCubeLink) {}

    async start(): Promise<void> {
        await this.link.listen(GIIKER_DATA_SERVICE, CHRCT_UUID_DATA, (value) => this.onState(value, now()));
        await this.link
            .listen(GIIKER_CTRL_SERVICE, CHRCT_UUID_READ, (value) => {
                if (value.byteLength > 1 && value.getUint8(0) === WRITE_BATTERY) this.link.emit({ type: 'BATTERY', batteryLevel: value.getUint8(1) });
            })
            .catch(() => {}); // Battery service may not be available
        await this.send('REQUEST_FACELETS');
    }

    async send(command: SmartCubeCommand): Promise<boolean> {
        if (command === 'REQUEST_FACELETS') {
            this.onState(await this.link.read(GIIKER_DATA_SERVICE, CHRCT_UUID_DATA));
        } else {
            const code = command === 'REQUEST_RESET' ? WRITE_RESET : WRITE_BATTERY;
            await this.link.write(GIIKER_CTRL_SERVICE, CHRCT_UUID_WRITE, new Uint8Array([code]));
        }
        return true;
    }

    private onState(value: DataView, localTimestamp?: number): void {
        const facelets = parseState(value);
        if (facelets) this.link.emit({ type: 'FACELETS', facelets, localTimestamp });
    }
}
