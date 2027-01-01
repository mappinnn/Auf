import { ModeOfOperation } from 'aes-js';
import { now } from '../gan/utils';
import type { SmartCubeCommand, SmartCubeDriver, SmartCubeLink } from './types';

export const MOYU32_SERVICE = '0783b03e-7735-b5a0-1760-a305d2795cb0';
const CHRT_UUID_READ = '0783b03e-7735-b5a0-1760-a305d2795cb1';
const CHRT_UUID_WRITE = '0783b03e-7735-b5a0-1760-a305d2795cb2';

const OP_INFO = 161;
const OP_FACELETS = 163;
const OP_BATTERY = 164;
const OP_MOVE = 165;
const OP_GYRO = 171;

/** Opcode 172 + payload to enable gyro notifications (MoYu WCU). */
const ENABLE_GYRO_PAYLOAD = [172, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const BASE_KEY = [21, 119, 58, 92, 103, 14, 45, 31, 23, 103, 42, 19, 155, 103, 82, 87];
const BASE_IV = [17, 35, 38, 37, 134, 42, 44, 59, 85, 6, 127, 49, 126, 103, 33, 87];

/** Every message tells the latest turns once more, so that nothing is missing if one gets lost. */
const HISTORY = 5;
/** The cube can't tell a longer time between two turns, in milliseconds. */
const LONGEST = 0xffff;

const sum = (times: number[]) => times.reduce((a, b) => a + b, 0);

/** AES, keyed by the address of the cube. */
export class Moyu32Encrypter {
    private key: number[];
    private iv: number[];

    constructor(mac: string) {
        const macBytes = mac.split(/[:-\s]+/).map((c) => parseInt(c, 16));
        this.key = BASE_KEY.slice();
        this.iv = BASE_IV.slice();
        for (let i = 0; i < 6; i++) {
            this.key[i] = (this.key[i] + macBytes[5 - i]) % 255;
            this.iv[i] = (this.iv[i] + macBytes[5 - i]) % 255;
        }
    }

    decrypt(data: number[]): number[] {
        const ret = data.slice();
        const cipher = new ModeOfOperation.ecb(new Uint8Array(this.key));
        if (ret.length > 16) {
            const offset = ret.length - 16;
            const block = cipher.decrypt(new Uint8Array(ret.slice(offset)));
            for (let i = 0; i < 16; i++) {
                ret[i + offset] = block[i] ^ this.iv[i];
            }
        }
        const block = cipher.decrypt(new Uint8Array(ret.slice(0, 16)));
        for (let i = 0; i < 16; i++) {
            ret[i] = block[i] ^ this.iv[i];
        }
        return ret;
    }

    encrypt(data: number[]): number[] {
        const ret = data.slice();
        const cipher = new ModeOfOperation.ecb(new Uint8Array(this.key));
        for (let i = 0; i < 16; i++) {
            ret[i] ^= this.iv[i];
        }
        const block = cipher.encrypt(new Uint8Array(ret.slice(0, 16)));
        for (let i = 0; i < 16; i++) {
            ret[i] = block[i];
        }
        if (ret.length > 16) {
            const offset = ret.length - 16;
            for (let i = 0; i < 16; i++) {
                ret[i + offset] ^= this.iv[i];
            }
            const block2 = cipher.encrypt(new Uint8Array(ret.slice(offset, offset + 16)));
            for (let i = 0; i < 16; i++) {
                ret[i + offset] = block2[i];
            }
        }
        return ret;
    }
}

function parseFacelet(faceletBits: string): string {
    const state: string[] = [];
    const faces = [2, 5, 0, 3, 4, 1]; // parse in order URFDLB instead of FBUDLR
    for (let i = 0; i < 6; i++) {
        const face = faceletBits.slice(faces[i] * 24, 24 + faces[i] * 24);
        for (let j = 0; j < 8; j++) {
            state.push('FBUDLR'.charAt(parseInt(face.slice(j * 3, 3 + j * 3), 2)));
            if (j === 3) {
                state.push('FBUDLR'.charAt(faces[i]));
            }
        }
    }
    return state.join('');
}

/** MoYu cubes with a name like WCU_MY32_A388. */
export class Moyu32Driver implements SmartCubeDriver {
    private readonly encrypter: Moyu32Encrypter;
    private deviceTime = 0;
    /** The turn that `deviceTime` belongs to, and when it came in. */
    private timedMoveCnt = -1;
    private timedAt = 0;
    /** The latest turn that the app knows. It can be a newer one, because a position doesn't tell the time. */
    private prevMoveCnt = -1;

    constructor(
        private readonly link: SmartCubeLink,
        mac: string,
    ) {
        this.encrypter = new Moyu32Encrypter(mac);
    }

    async start(): Promise<void> {
        await this.link.listen(MOYU32_SERVICE, CHRT_UUID_READ, this.parseData);
        // Some MoYu32 variants require an extra request burst before
        // gyro enable + steady-state status updates begin.
        for (const opcode of [OP_INFO, OP_FACELETS, OP_BATTERY, OP_INFO, OP_FACELETS, OP_BATTERY]) {
            await this.sendSimpleRequest(opcode);
        }
        await this.sendRequest(ENABLE_GYRO_PAYLOAD);
        await this.sendSimpleRequest(OP_FACELETS); // Refresh cube status after enabling gyro notifications
    }

    async send(command: SmartCubeCommand): Promise<boolean> {
        if (command === 'REQUEST_RESET') return false;
        await this.sendSimpleRequest(command === 'REQUEST_FACELETS' ? OP_FACELETS : OP_BATTERY);
        return true;
    }

    private sendRequest(req: number[]): Promise<void> {
        return this.link.write(MOYU32_SERVICE, CHRT_UUID_WRITE, new Uint8Array(this.encrypter.encrypt(req)));
    }

    private sendSimpleRequest(opcode: number): Promise<void> {
        const req = new Array(20).fill(0);
        req[0] = opcode;
        return this.sendRequest(req);
    }

    private parseData = (value: DataView): void => {
        if (value.byteLength < 20) return;
        const raw = Array.from({ length: value.byteLength }, (_, i) => value.getUint8(i));
        const decoded = this.encrypter.decrypt(raw);
        const bits = decoded.map((b) => b.toString(2).padStart(8, '0')).join('');
        switch (decoded[0]) {
            case OP_GYRO:
                return this.parseGyroData(decoded);
            case OP_FACELETS:
                return this.parseState(bits);
            case OP_BATTERY:
                return this.link.emit({ type: 'BATTERY', batteryLevel: decoded[1] });
            case OP_MOVE:
                return this.parseMoves(bits);
        }
    };

    private parseState(bits: string): void {
        const seq = parseInt(bits.slice(152, 160), 2);
        // It is about a moment before turns that the app knows already.
        if (this.prevMoveCnt !== -1 && ((seq - this.prevMoveCnt) & 0xff) >= 128) return;
        this.prevMoveCnt = seq;
        this.link.emit({ type: 'FACELETS', facelets: parseFacelet(bits.slice(8, 152)) });
    }

    /** Five times how long after the one before, a counter, and five turns. The latest one comes first. */
    private parseMoves(bits: string): void {
        const timestamp = now();
        const moveCnt = parseInt(bits.slice(88, 96), 2);
        if (this.prevMoveCnt === -1 || moveCnt === this.prevMoveCnt) return;
        const moved = (moveCnt - this.prevMoveCnt) & 0xff;
        // An old message once more.
        if (moved > 0xff - HISTORY) return;

        const timeOffs = Array.from({ length: HISTORY }, (_, i) => parseInt(bits.slice(8 + i * 16, 24 + i * 16), 2));
        const codes = Array.from({ length: HISTORY }, (_, i) => parseInt(bits.slice(96 + i * 5, 101 + i * 5), 2));
        const moveDiff = Math.min(moved, HISTORY);
        if (codes.slice(0, moveDiff).some((m) => m >= 12)) return;
        this.prevMoveCnt = moveCnt;

        const passed = (moveCnt - this.timedMoveCnt) & 0xff;
        const waited = timestamp - this.timedAt;
        const isKnown = this.timedMoveCnt !== -1 && passed <= HISTORY && waited < LONGEST;
        this.deviceTime += isKnown ? sum(timeOffs.slice(0, passed)) : waited;
        this.timedMoveCnt = moveCnt;
        this.timedAt = timestamp;
        for (let i = moveDiff - 1; i >= 0; i--) {
            this.link.emit({
                type: 'MOVE',
                face: 'URFDLB'.indexOf('FBUDLR'.charAt(codes[i] >> 1)),
                direction: (codes[i] & 1) as 0 | 1,
                localTimestamp: i === 0 ? timestamp : null,
                cubeTimestamp: this.deviceTime - sum(timeOffs.slice(0, i)),
            });
        }
        // More turns are missing than the cube remembers, so only its position can tell.
        if (moved > HISTORY) this.sendSimpleRequest(OP_FACELETS).catch(() => {});
    }

    private parseGyroData(decoded: number[]): void {
        const dv = new DataView(Uint8Array.from(decoded).buffer);
        const [w, x, y, z] = [1, 5, 9, 13].map((offset) => dv.getInt32(offset, true));
        const len = Math.hypot(w, x, y, z);
        if (!len) return;
        this.link.emit({ type: 'GYRO', quaternion: { x: x / len, y: y / len, z: z / len, w: w / len }, knowsUp: true });
    }
}
