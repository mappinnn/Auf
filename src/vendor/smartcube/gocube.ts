import { now } from '../gan/utils';
import type { SmartCubeCommand, SmartCubeDriver, SmartCubeLink } from './types';

const UUID_SUFFIX = '-b5a3-f393-e0a9-e50e24dcca9e';
export const GOCUBE_SERVICE = '6e400001' + UUID_SUFFIX;
const CHRCT_UUID_WRITE = '6e400002' + UUID_SUFFIX;
const CHRCT_UUID_READ = '6e400003' + UUID_SUFFIX;

const WRITE_BATTERY = 50;
const WRITE_STATE = 51;
const WRITE_RESET = 53;
/** Enable MsgOrientation (3D tracking). Rubik's Connected / GoCube X omit IMU; only classic GoCube uses this. */
const WRITE_ENABLE_ORIENTATION = 0x38;

/** True for classic GoCube (incl. `GoCube_*`); false for Rubik's Connected and GoCube X (same UART, no gyro). */
function goCubeDeviceSupportsGyro(deviceName: string): boolean {
    return deviceName.startsWith('GoCube') && !deviceName.startsWith('GoCubeX');
}

/** Sum of bytes 0..(checksum-1) mod 256 equals checksum byte (immediately before CRLF). */
function gocubeChecksumValid(value: DataView): boolean {
    let sum = 0;
    for (let i = 0; i <= value.byteLength - 4; i++) {
        sum += value.getUint8(i);
    }
    return (sum & 0xff) === value.getUint8(value.byteLength - 3);
}

/**
 * MsgOrientation payload: ASCII decimals `x#y#z#w` (see public GoCube UART docs). Normalize to a unit quaternion.
 * Integer components are scaled together so normalization yields the physical orientation.
 *
 * Wire `(rx,ry,rz,rw)` normalized to `(nx,ny,nz,nw)` then mapped to `(nx, -nz, -ny, nw)`.
 */
function parseGoCubeOrientationPayload(payload: string): { x: number; y: number; z: number; w: number } | null {
    const parts = payload.split('#').map((part) => Number.parseInt(part.trim(), 10));
    const len = Math.hypot(...parts);
    if (parts.length !== 4 || !Number.isFinite(len) || len === 0) {
        return null;
    }
    const [nx, ny, nz, nw] = parts.map((part) => part / len);
    return { x: nx, y: -nz, z: -ny, w: nw };
}

const AXIS_PERM = [5, 2, 0, 3, 1, 4];
const FACE_PERM = [0, 1, 2, 5, 8, 7, 6, 3];
const FACE_OFFSET = [0, 0, 6, 2, 0, 0];

/** Physical opposite faces in URFDLB axis order (U↔D, R↔L, F↔B). */
const OPPOSITE_AXIS = [3, 4, 5, 0, 1, 2];

/** GoCube and Rubik's Connected. */
export class GoCubeDriver implements SmartCubeDriver {
    /** Last decoded move (axis + direction bit) for short type-1 frames that omit a full pair of bytes. */
    private lastMoveMeta: { axis: number; dirBit: number } | null = null;

    constructor(
        private readonly link: SmartCubeLink,
        private readonly name: string,
    ) {}

    async start(): Promise<void> {
        await this.link.listen(GOCUBE_SERVICE, CHRCT_UUID_READ, this.parseData);
        if (goCubeDeviceSupportsGyro(this.name)) {
            await this.write(WRITE_ENABLE_ORIENTATION).catch(() => {});
        }
        await this.write(WRITE_STATE);
    }

    async send(command: SmartCubeCommand): Promise<boolean> {
        await this.write({ REQUEST_FACELETS: WRITE_STATE, REQUEST_BATTERY: WRITE_BATTERY, REQUEST_RESET: WRITE_RESET }[command]);
        return true;
    }

    private write(command: number): Promise<void> {
        return this.link.write(GOCUBE_SERVICE, CHRCT_UUID_WRITE, new Uint8Array([command]));
    }

    private emitMove(axis: number, dirBit: number): void {
        this.lastMoveMeta = { axis, dirBit };
        this.link.emit({ type: 'MOVE', face: axis, direction: dirBit as 0 | 1, localTimestamp: now(), cubeTimestamp: null });
    }

    private parseData = (value: DataView): void => {
        if (
            value.byteLength < 4 ||
            value.getUint8(0) !== 0x2a ||
            value.getUint8(value.byteLength - 2) !== 0x0d ||
            value.getUint8(value.byteLength - 1) !== 0x0a
        ) {
            return;
        }
        // Full frames include a checksum byte before CRLF; short type-1 move frames may be smaller.
        if (value.byteLength >= 7 && !gocubeChecksumValid(value)) {
            return;
        }

        const msgType = value.getUint8(2);
        const msgLen = value.byteLength - 6;

        if (msgType === 1) {
            // Firmware may send a truncated type-1 frame (< 8 bytes): treat as opposite-face turn,
            // mirroring the last full move.
            if (value.byteLength < 8) {
                if (this.lastMoveMeta) {
                    this.emitMove(OPPOSITE_AXIS[this.lastMoveMeta.axis], 1 - this.lastMoveMeta.dirBit);
                }
                return;
            }
            for (let i = 0; i < msgLen; i += 2) {
                const axis = AXIS_PERM[value.getUint8(3 + i) >> 1];
                if (axis !== undefined) this.emitMove(axis, value.getUint8(3 + i) & 1);
            }
        } else if (msgType === 2 && msgLen >= 54) {
            // Full-cube state is six 9-sticker faces in wire order; unpack with AXIS_PERM/FACE_PERM.
            const facelet: string[] = [];
            for (let a = 0; a < 6; a++) {
                const axis = AXIS_PERM[a] * 9;
                const aoff = FACE_OFFSET[a];
                facelet[axis + 4] = 'BFUDRL'.charAt(value.getUint8(3 + a * 9));
                for (let i = 0; i < 8; i++) {
                    facelet[axis + FACE_PERM[(i + aoff) % 8]] = 'BFUDRL'.charAt(value.getUint8(3 + a * 9 + i + 1));
                }
            }
            this.link.emit({ type: 'FACELETS', facelets: facelet.join(''), mayOvertake: true });
        } else if (msgType === 3) {
            // MsgOrientation: ASCII x#y#z#w between byte 3 and checksum.
            const payload = Array.from({ length: Math.max(0, msgLen) }, (_, i) => String.fromCharCode(value.getUint8(3 + i))).join('');
            const quaternion = parseGoCubeOrientationPayload(payload);
            if (quaternion) this.link.emit({ type: 'GYRO', quaternion, knowsUp: false });
        } else if (msgType === 5) {
            this.link.emit({ type: 'BATTERY', batteryLevel: value.getUint8(3) });
        }
    };
}
