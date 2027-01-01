/**
 * MoYu BLE API v1: fragmented request/response on 0x1001 / 0x1002 and cube-state payload parsing.
 */

const MOYU_V1_CMD_BATTERY = 3;
const MOYU_V1_CMD_CUBE_STATE = 10;

/** How long to wait for an answer, in milliseconds. */
const TIMEOUT = 3000;

/** Sticker id 0–5 → center color letter (MoYu face order D,L,B,R,F,U). */
const STICKER_ID_TO_COLOR = 'DLBRFU';

/** Map MoYu face index × cell (0–8) to URFDLB linear facelet index (U 0–8, R 9–17, …) */
const MOYU_CELL_TO_STD: readonly (readonly number[])[] = [
    [27, 28, 29, 30, 31, 32, 33, 34, 35],
    [44, 43, 42, 41, 40, 39, 38, 37, 36],
    [53, 52, 51, 50, 49, 48, 47, 46, 45],
    [17, 16, 15, 14, 13, 12, 11, 10, 9],
    [26, 25, 24, 23, 22, 21, 20, 19, 18],
    [0, 1, 2, 3, 4, 5, 6, 7, 8],
];

interface PacketPart {
    readonly index: number;
    readonly total: number;
    readonly payload: Uint8Array;
}

function parseIncomingPart(dv: DataView): PacketPart {
    const index = dv.getUint8(1) & 15;
    const total = dv.getUint8(1) >> 4;
    const payload = new Uint8Array(dv.buffer, dv.byteOffset + 2, dv.byteLength - 2);
    return { index, total, payload };
}

function mergeParts(parts: PacketPart[]): DataView {
    const sorted = [...parts].sort((a, b) => a.index - b.index);
    return new DataView(Uint8Array.from(sorted.flatMap((p) => Array.from(p.payload))).buffer);
}

interface Waiter {
    command: number;
    id: number;
    resolve: (payload: DataView) => void;
    reject: (error: Error) => void;
    timeout: ReturnType<typeof setTimeout>;
}

export interface MoyuV1CubeStatePayload {
    readonly stickers: number[][];
    readonly angles: number[];
}

/** Two values in every byte, the first one in the lower half. */
function nibble(t: DataView, index: number): number {
    return (t.getUint8(Math.floor(index / 2)) >> (index % 2 === 0 ? 0 : 4)) & 15;
}

function moyuV1ParseCubeStatePayload(t: DataView): MoyuV1CubeStatePayload {
    return {
        stickers: Array.from({ length: 6 }, (_, s) => Array.from({ length: 9 }, (_, a) => nibble(t, 9 * s + a))),
        angles: Array.from({ length: 6 }, (_, s) => nibble(t, 54 + s)),
    };
}

function moyuV1EncodeCubeStatePayload(stickers: number[][], angles: number[]): number[] {
    const e = new Array<number>(30).fill(0);
    [...stickers.flat(), ...angles].forEach((value, index) => {
        e[index >> 1] |= (15 & value) << (index % 2 === 0 ? 0 : 4);
    });
    return e;
}

/** Build 54-char URFDLB facelet string. */
export function moyuStickersToFaceletString(stickers: number[][]): string {
    const chars: string[] = new Array(54).fill('?');
    MOYU_CELL_TO_STD.forEach((row, face) =>
        row.forEach((position, p) => {
            chars[position] = STICKER_ID_TO_COLOR[stickers[face][p]] ?? '?';
        }),
    );
    return chars.join('');
}

export class MoyuV1Client {
    private lastId = 0;
    private lastCount = -1;
    private incomplete: PacketPart[] = [];
    private waiters: Waiter[] = [];

    constructor(private readonly write: (frame: Uint8Array<ArrayBuffer>) => Promise<void>) {}

    /** Call from 0x1002 notification handler. */
    onReadNotification(dv: DataView): void {
        if (dv.byteLength < 3) return;
        const part = parseIncomingPart(dv);
        // What is left of an answer whose end got lost.
        if (part.index === 0) this.incomplete = [];
        this.incomplete.push(part);
        if (part.total <= 0 || part.index !== part.total - 1) return;
        const parts = this.incomplete;
        this.incomplete = [];
        if (parts.length !== part.total) return;

        const merged = mergeParts(parts);
        const header = merged.getUint8(0);
        const command = header & 15;
        const success = ((header >> 4) & 1) === 1;
        const id = (header >> 5) & 7;
        const waiter = this.waiters.find((w) => w.command === command && w.id === id);
        if (!waiter) return;
        this.forget(waiter);
        if (success) waiter.resolve(new DataView(merged.buffer, 1));
        else waiter.reject(new Error(`MoYu v1 command ${command} failed`));
    }

    async getCubeState(): Promise<MoyuV1CubeStatePayload> {
        return moyuV1ParseCubeStatePayload(await this.send(MOYU_V1_CMD_CUBE_STATE));
    }

    async setSolved(): Promise<void> {
        const stickers = Array.from({ length: 6 }, (_, face) => new Array<number>(9).fill(face));
        await this.send(MOYU_V1_CMD_CUBE_STATE, moyuV1EncodeCubeStatePayload(stickers, [0, 0, 0, 0, 0, 0]));
    }

    /** In percent. */
    async getBattery(): Promise<number> {
        return (await this.send(MOYU_V1_CMD_BATTERY)).getUint16(2, true);
    }

    private forget(waiter: Waiter): void {
        clearTimeout(waiter.timeout);
        this.waiters = this.waiters.filter((w) => w !== waiter);
    }

    private async sendRawRequest(body: number[]): Promise<void> {
        const nParts = Math.ceil(body.length / 18);
        for (let i = 0; i < nParts; i++) {
            const frame = new Uint8Array(20);
            this.lastCount = (this.lastCount + 1) % 256;
            frame[0] = this.lastCount;
            frame[1] = i | (nParts << 4);
            frame.set(body.slice(18 * i, 18 * (i + 1)), 2);
            await this.write(frame);
        }
    }

    private send(command: number, payload?: number[]): Promise<DataView> {
        this.lastId = (this.lastId + 1) % 8;
        const id = this.lastId;
        return new Promise((resolve, reject) => {
            const waiter: Waiter = {
                command,
                id,
                resolve,
                reject,
                timeout: setTimeout(() => {
                    this.forget(waiter);
                    reject(new Error(`MoYu v1 command ${command} timeout`));
                }, TIMEOUT),
            };
            this.waiters.push(waiter);
            this.sendRawRequest([command | ((payload ? 1 : 0) << 4) | (id << 5), ...(payload ?? [])]).catch((error: Error) => {
                this.forget(waiter);
                reject(error);
            });
        });
    }
}
