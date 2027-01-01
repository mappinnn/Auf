import { ModeOfOperation } from 'aes-js';
import { now } from '../gan/utils';
import { SOLVED_FACELET, type SmartCubeCommand, type SmartCubeDriver, type SmartCubeLink } from './types';

export const QIYI_SERVICE = '0000fff0-0000-1000-8000-00805f9b34fb';
const CHRCT_UUID_CUBE = '0000fff6-0000-1000-8000-00805f9b34fb';

/** The company in the advertising data. The first six bytes are the address in reverse. */
export const QIYI_CIC = 0x0504;
const QIYI_KEY = [87, 177, 249, 171, 205, 90, 232, 167, 156, 185, 140, 231, 87, 140, 81, 8];

const OP_HELLO = 0x2;
const OP_STATE_CHANGE = 0x3;
const OP_STATE = 0x5;

export function crc16modbus(data: ArrayLike<number>): number {
    let crc = 0xffff;
    for (let i = 0; i < data.length; i++) {
        crc ^= data[i];
        for (let j = 0; j < 8; j++) {
            crc = (crc & 0x1) > 0 ? (crc >> 1) ^ 0xa001 : crc >> 1;
        }
    }
    return crc;
}

/** All cubes have the same key. */
export class QiYiEncrypter {
    private cipher = new ModeOfOperation.ecb(new Uint8Array(QIYI_KEY));

    encrypt(data: ArrayLike<number>): number[] {
        return this.inBlocks(data, (block) => this.cipher.encrypt(block));
    }

    decrypt(data: ArrayLike<number>): number[] {
        return this.inBlocks(data, (block) => this.cipher.decrypt(block));
    }

    private inBlocks(data: ArrayLike<number>, change: (block: Uint8Array) => Uint8Array): number[] {
        const all = Array.from(data);
        const result: number[] = [];
        for (let i = 0; i + 16 <= all.length; i += 16) {
            result.push(...change(new Uint8Array(all.slice(i, i + 16))));
        }
        return result;
    }
}

function parseFacelet(faceMsg: number[]): string {
    const ret: string[] = [];
    for (let i = 0; i < 54; i++) {
        ret.push('LRDUFB'.charAt((faceMsg[i >> 1] >> ((i % 2) << 2)) & 0xf));
    }
    return ret.join('');
}

/** Device timestamps in bytes 3–6 and history slots: big-endian uint32 */
function readQiYiTimestampBE(msg: number[], offset: number): number {
    return ((msg[offset] << 24) | (msg[offset + 1] << 16) | (msg[offset + 2] << 8) | msg[offset + 3]) >>> 0;
}

/** Collect primary + all 11 history slots (bytes 36..90) */
function collectQiYiStateChangeMoves(msg: number[], headerTs: number): [code: number, ts: number][] {
    const out: [number, number][] = [[msg[34], headerTs]];
    for (let i = 0; i < 11; i++) {
        const off = 36 + 5 * i;
        if (off + 5 > msg.length) break;
        if (msg.slice(off, off + 5).every((byte) => byte === 0xff)) continue;
        out.push([msg[off + 4], readQiYiTimestampBE(msg, off)]);
    }
    out.sort((a, b) => a[1] - b[1]);
    return out.filter(([code, t], i) => out.findIndex(([c, at]) => c === code && at === t) === i);
}

/** QiYi cubes (QY-QYSC) and the XMD Tornado V4. */
export class QiYiDriver implements SmartCubeDriver {
    private readonly encrypter = new QiYiEncrypter();
    private lastTs = 0;
    private isSolved = false;

    constructor(
        private readonly link: SmartCubeLink,
        private readonly mac: string,
    ) {}

    async start(): Promise<void> {
        await this.link.listen(QIYI_SERVICE, CHRCT_UUID_CUBE, this.onCubeEvent);
        await this.sendHello();
    }

    /** The battery level comes with every position. */
    async send(command: SmartCubeCommand): Promise<boolean> {
        if (command !== 'REQUEST_FACELETS') return false;
        // Its stickers could still be wrong, see below.
        if (!this.isSolved) await this.sendMessage([5, 5, 5, 5, 5]);
        return true;
    }

    private sendMessage(content: number[]): Promise<void> {
        const msg = [0xfe, 4 + content.length, ...content];
        const crc = crc16modbus(msg);
        msg.push(crc & 0xff, crc >> 8);
        while (msg.length % 16) msg.push(0);
        return this.link.write(QIYI_SERVICE, CHRCT_UUID_CUBE, new Uint8Array(this.encrypter.encrypt(msg)));
    }

    /** The cube only answers if it finds its own address in there. */
    private sendHello(): Promise<void> {
        const macBytes = this.mac.split(/[:-\s]+/).map((c) => parseInt(c, 16));
        return this.sendMessage([0x00, 0x6b, 0x01, 0x00, 0x00, 0x22, 0x06, 0x00, 0x02, 0x08, 0x00, ...macBytes.reverse()]);
    }

    private onCubeEvent = (value: DataView): void => {
        const msg = this.encrypter.decrypt(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
        if (msg[0] === 0xcc && msg[1] === 0x10) return this.handleQuaternionPacket(msg);
        const trimmed = msg.slice(0, msg[1]);
        if (trimmed.length < 38 || trimmed.length !== msg[1] || crc16modbus(trimmed) !== 0) return;
        this.parseCubeData(trimmed);
    };

    private handleQuaternionPacket(msg: number[]): void {
        if (msg.length < 16 || crc16modbus(msg.slice(0, 14)) !== (msg[14] | (msg[15] << 8))) return;
        const dv = new DataView(Uint8Array.from(msg).buffer);
        const [ax, ay, az, aw] = [6, 8, 10, 12].map((offset) => dv.getInt16(offset, false));
        const len = Math.hypot(ax, ay, az, aw);
        if (!len) return;
        this.link.emit({ type: 'GYRO', quaternion: { x: ax / len, y: -az / len, z: ay / len, w: aw / len }, knowsUp: false });
    }

    private parseCubeData(msg: number[]): void {
        if (msg[0] !== 0xfe) return;
        const timestamp = now();
        const opcode = msg[2];
        const ts = readQiYiTimestampBE(msg, 3);
        // After a fast slice, the stickers can be wrong although the cube says that it is solved.
        const isSolved = opcode === OP_STATE_CHANGE && msg[91] === 1;
        if (opcode === OP_HELLO || isSolved) this.acknowledge(msg);
        // An old message once more. Its position would be an old one, too. Both layers of a slice can have
        // the same time, though. Then the second one follows from the position.
        if (opcode !== OP_HELLO && ts < this.lastTs) return;
        if (opcode === OP_STATE_CHANGE) {
            const newMoves = collectQiYiStateChangeMoves(msg, ts).filter(
                ([code, moveTs]) => code >= 1 && code <= 12 && moveTs > this.lastTs && moveTs <= ts,
            );
            newMoves.forEach(([code, moveTs], k) =>
                this.link.emit({
                    type: 'MOVE',
                    face: [4, 1, 3, 0, 2, 5][(code - 1) >> 1],
                    direction: (code & 1) as 0 | 1,
                    localTimestamp: k === newMoves.length - 1 ? timestamp : null,
                    cubeTimestamp: Math.trunc(moveTs / 1.6),
                }),
            );
        } else if (opcode !== OP_HELLO && opcode !== OP_STATE) {
            return;
        }
        this.lastTs = ts;
        this.isSolved = isSolved;
        // The position after these turns.
        this.link.emit({ type: 'FACELETS', facelets: isSolved ? SOLVED_FACELET : parseFacelet(msg.slice(7, 34)) });
        this.link.emit({ type: 'BATTERY', batteryLevel: msg[35] });
    }

    private acknowledge(msg: number[]): void {
        this.sendMessage(msg.slice(2, 7)).catch(() => {});
    }
}
